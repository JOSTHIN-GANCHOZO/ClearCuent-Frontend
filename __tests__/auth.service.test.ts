import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

import type { LoginForm } from '@/features/cuenta/schemas/login.schema';
import { authService } from '@/services/auth.service';
import { type EventoSesion, suscribirEventosSesion } from '@/services/api/eventosSesion';
import * as SesionService from '@/services/sesion.service';

const mockPost = jest.fn(async (..._args: unknown[]): Promise<unknown> => ({}));
const mockObtenerDispositivoIdLogin = jest.fn<(correo: string) => Promise<string>>(async () =>
  '11111111-1111-4111-8111-111111111111',
);
const mockGuardarDispositivoIdCuenta = jest.fn<
  (correo: string, dispositivoId: string) => Promise<void>
>(async () => undefined);

jest.mock('@/services/api/clienteApi', () => ({ crearClienteApi: () => ({ post: mockPost }) }));
jest.mock('@/services/api/configuracionApi', () => ({
  obtenerUrlEndpoint: (ruta: string) => `https://api.example.test${ruta}`,
}));
jest.mock('@/services/dispositivo.service', () => ({
  guardarDispositivoIdCuenta: (correo: string, dispositivoId: string) =>
    mockGuardarDispositivoIdCuenta(correo, dispositivoId),
  obtenerDispositivoIdLogin: (correo: string) => mockObtenerDispositivoIdLogin(correo),
  obtenerDispositivoIdRegistro: async () => '11111111-1111-4111-8111-111111111111',
}));

const CREDENCIALES: LoginForm = {
  correo: 'comerciante@example.test',
  contrasena: 'Clave-Sintetica-1',
};

const RESPUESTA_VALIDA = {
  datos: {
    sesion: {
      accesoExpiraEn: '2026-11-21T15:15:00.000Z',
      dispositivoId: '11111111-1111-4111-8111-111111111111',
      renovacionExpiraEn: '2026-12-21T15:00:00.000Z',
      tokenAcceso: 'token-acceso-sintetico',
      tokenRenovacion: 'token-renovacion-sintetico',
    },
    usuario: {
      correo: CREDENCIALES.correo,
      id: '33333333-3333-4333-8333-333333333333',
      nombre: 'Comerciante sintetico',
      negocio: 'Negocio sintetico',
      rol: 'MERCHANT' as const,
      zonaHoraria: 'America/Guayaquil',
    },
  },
};

function crearErrorAxios(
  status: number,
  codigo: string,
  headers: Record<string, string> = {},
): AxiosError {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  const respuesta: AxiosResponse = {
    config,
    data: { error: { codigo, mensaje: 'mensaje sintetico' } },
    headers,
    status,
    statusText: '',
  };
  return new AxiosError(
    'respuesta rechazada sintetica',
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    respuesta,
  );
}

const guardarAutenticacion = jest
  .spyOn(SesionService, 'guardarAutenticacionSegura')
  .mockResolvedValue(undefined);
const limpiarSesion = jest
  .spyOn(SesionService, 'limpiarSesionSeguraVerificada')
  .mockResolvedValue({ tipo: 'limpiada' });

describe('auth.service — mapeo de respuestas de autenticacion', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockObtenerDispositivoIdLogin.mockClear();
    mockGuardarDispositivoIdCuenta.mockClear();
    guardarAutenticacion.mockClear();
    limpiarSesion.mockClear();
    authService.cancelarCambioDispositivo();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-02 CA3: convierte 429 acceso_bloqueado y Retry-After en bloqueado con espera', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'acceso_bloqueado', { 'retry-after': '900' }),
    );

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'bloqueado', reintentarEnSegundos: 900 });
  });

  test('RF-02 CA3: deja sin espera explicita el bloqueo cuando no hay Retry-After', async () => {
    mockPost.mockRejectedValueOnce(crearErrorAxios(429, 'acceso_bloqueado'));

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    // El viewmodel aplica el valor por defecto de 15 minutos (RF-02 CA3).
    expect(resultado).toStrictEqual({ tipo: 'bloqueado', reintentarEnSegundos: undefined });
  });

  test('RF-02 CA3: interpreta Retry-After en fecha HTTP válida como segundos restantes', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-21T15:00:00.000Z'));
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'acceso_bloqueado', {
        'retry-after': 'Sat, 21 Nov 2026 15:05:00 GMT',
      }),
    );

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'bloqueado', reintentarEnSegundos: 300 });
  });

  test('RF-02 CA3: convierte 429 limite_solicitudes en limiteSolicitudes', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'limite_solicitudes', { 'retry-after': '30' }),
    );

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'limiteSolicitudes', reintentarEnSegundos: 30 });
  });

  test('RF-02 CA2: conserva credenciales incorrectas ante 401 credenciales_invalidas', async () => {
    mockPost.mockRejectedValueOnce(crearErrorAxios(401, 'credenciales_invalidas'));

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'credencialesIncorrectas' });
    expect(mockGuardarDispositivoIdCuenta).not.toHaveBeenCalled();
  });

  test('RF-07 CA5: el codigo 401 sesion_revocada produce el estado de sesion revocada', async () => {
    // Contrato segun DERCAS 5.3/5.6.6: 401 sesion_revocada (RF-07 CA5).
    // Caso dependiente del mapper que A4 ajusta en paralelo.
    mockPost.mockRejectedValueOnce(crearErrorAxios(401, 'sesion_revocada'));

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'sesionRevocada' });
  });

  test('RF-02 CA4: un login valido persiste juntos la sesion y el perfil minimo', async () => {
    mockPost.mockResolvedValueOnce({ data: RESPUESTA_VALIDA });

    const resultado = await authService.iniciarSesion(CREDENCIALES);

    expect(resultado).toStrictEqual({ tipo: 'exito' });
    expect(mockObtenerDispositivoIdLogin).toHaveBeenCalledWith(CREDENCIALES.correo);
    expect(mockGuardarDispositivoIdCuenta).toHaveBeenCalledWith(
      CREDENCIALES.correo,
      RESPUESTA_VALIDA.datos.sesion.dispositivoId,
    );
    expect(guardarAutenticacion).toHaveBeenCalledTimes(1);
    expect(guardarAutenticacion).toHaveBeenCalledWith(
      RESPUESTA_VALIDA.datos.sesion,
      RESPUESTA_VALIDA.datos.usuario,
    );
  });

  test('RF-03 CA1: acepta únicamente el 202 opaco del contrato', async () => {
    mockPost.mockResolvedValueOnce({
      status: 202,
      data: { datos: { mensaje: 'Si el correo está registrado, recibirás un código.' } },
    });

    const resultado = await authService.solicitarRecuperacion(CREDENCIALES.correo);

    expect(resultado).toStrictEqual({ tipo: 'exito' });
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/recuperacion/solicitar',
      { correo: CREDENCIALES.correo },
    );
  });

  test('RF-03 CA2/CA3: un 204 limpia las credenciales residuales sin guardar otra sesión', async () => {
    mockPost.mockResolvedValueOnce({ status: 204, data: undefined });

    const resultado = await authService.restablecerContrasena(
      'comprobante-sintetico',
      'ClaveNuevaSegura2!',
      'ClaveNuevaSegura2!',
    );

    expect(resultado).toStrictEqual({ tipo: 'exito' });
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/recuperacion/restablecer',
      {
        comprobanteRecuperacion: 'comprobante-sintetico',
        nuevaContrasena: 'ClaveNuevaSegura2!',
        confirmarContrasena: 'ClaveNuevaSegura2!',
      },
    );
    expect(limpiarSesion).toHaveBeenCalledTimes(1);
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-03 CA3: el 204 no dispara la navegación global del proveedor de sesión', async () => {
    mockPost.mockResolvedValueOnce({ status: 204, data: undefined });
    const eventos: EventoSesion[] = [];
    const desuscribir = suscribirEventosSesion((evento) => eventos.push(evento));

    try {
      await expect(
        authService.restablecerContrasena(
          'comprobante-sintetico',
          'ClaveNuevaSegura2!',
          'ClaveNuevaSegura2!',
        ),
      ).resolves.toStrictEqual({ tipo: 'exito' });
    } finally {
      desuscribir();
    }

    expect(eventos).toStrictEqual([]);
  });

  test('RF-03 CA3: una limpieza parcial bloquea el acceso sin navegar por el flujo', async () => {
    mockPost.mockResolvedValueOnce({ status: 204, data: undefined });
    limpiarSesion.mockResolvedValueOnce({ tipo: 'errorLimpieza' });
    const eventos: EventoSesion[] = [];
    const desuscribir = suscribirEventosSesion((evento) => eventos.push(evento));

    try {
      await expect(
        authService.restablecerContrasena(
          'comprobante-sintetico',
          'ClaveNuevaSegura2!',
          'ClaveNuevaSegura2!',
        ),
      ).resolves.toStrictEqual({ tipo: 'exito' });
    } finally {
      desuscribir();
    }

    expect(eventos).toContainEqual({ tipo: 'errorLimpieza' });
    expect(eventos.some((evento) => evento.tipo === 'requiereLogin')).toBe(false);
  });

  test('RF-03 CA2: confirmar entrega el comprobante temporal de un solo uso', async () => {
    const comprobante = 'comprobante-sintetico-de-un-solo-uso-1234567890';
    mockPost.mockResolvedValueOnce({
      status: 200,
      data: {
        datos: {
          comprobanteRecuperacion: comprobante,
          expiraEn: '2026-12-04T15:10:00.000Z',
        },
      },
    });

    const resultado = await authService.confirmarCodigoRecuperacion(CREDENCIALES.correo, '123456');

    expect(resultado).toStrictEqual({
      tipo: 'exito',
      comprobanteRecuperacion: comprobante,
      expiraEn: '2026-12-04T15:10:00.000Z',
    });
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/recuperacion/confirmar',
      { correo: CREDENCIALES.correo, codigo: '123456' },
    );
  });

  test('RF-03 CA4: mapea el error opaco y el Retry-After sin distinguir la causa', async () => {
    mockPost
      .mockRejectedValueOnce(crearErrorAxios(400, 'codigo_invalido_o_vencido'))
      .mockRejectedValueOnce(crearErrorAxios(400, 'comprobante_invalido_o_vencido'))
      .mockRejectedValueOnce(
        crearErrorAxios(429, 'limite_solicitudes', { 'retry-after': '60' }),
      );

    await expect(
      authService.confirmarCodigoRecuperacion(CREDENCIALES.correo, '000000'),
    ).resolves.toStrictEqual({ tipo: 'codigoInvalidoOVencido' });
    await expect(
      authService.restablecerContrasena(
        'comprobante-vencido',
        'ClaveNuevaSegura2!',
        'ClaveNuevaSegura2!',
      ),
    ).resolves.toStrictEqual({ tipo: 'comprobanteInvalidoOVencido' });
    await expect(authService.solicitarRecuperacion(CREDENCIALES.correo)).resolves.toStrictEqual({
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: 60,
    });
  });
});
