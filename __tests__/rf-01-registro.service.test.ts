import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { authService } from '@/services/auth.service';
import * as SesionService from '@/services/sesion.service';

const mockPost = jest.fn(async (..._args: unknown[]): Promise<unknown> => ({}));
const mockObtenerDispositivoIdRegistro = jest.fn<(correo: string) => Promise<string>>(async () =>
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
  obtenerDispositivoIdLogin: async () => '11111111-1111-4111-8111-111111111111',
  obtenerDispositivoIdRegistro: (correo: string) => mockObtenerDispositivoIdRegistro(correo),
}));

const DISPOSITIVO_ID = '11111111-1111-4111-8111-111111111111';
const OTRO_DISPOSITIVO_ID = '22222222-2222-4222-8222-222222222222';
const COMPROBANTE = 'c'.repeat(43);

const DATOS: RegistroForm = {
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'comerciante@example.test',
  contrasena: 'Clave-Sintetica-1',
  confirmarContrasena: 'Clave-Sintetica-1',
  aceptaPolitica: true,
  aceptaTerminos: true,
  declaraMayoriaEdad: true,
  comprobanteVerificacion: COMPROBANTE,
};

const RESPUESTA_VALIDA = {
  datos: {
    sesion: {
      accesoExpiraEn: '2026-11-29T15:15:00.000Z',
      dispositivoId: DISPOSITIVO_ID,
      renovacionExpiraEn: '2026-12-29T15:00:00.000Z',
      tokenAcceso: 'token-acceso-sintetico',
      tokenRenovacion: 'token-renovacion-sintetico',
    },
    usuario: {
      correo: DATOS.correo,
      id: '33333333-3333-4333-8333-333333333333',
      nombre: DATOS.nombre,
      negocio: DATOS.negocio,
      rol: 'MERCHANT' as const,
      zonaHoraria: 'America/Guayaquil',
    },
  },
};

function crearErrorAxios(
  status: number,
  codigo: string,
  headers: Record<string, string> = {},
  detalles?: unknown,
): AxiosError {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  const respuesta: AxiosResponse = {
    config,
    data: { error: { codigo, detalles, mensaje: 'mensaje sintetico del servidor' } },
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

describe('authService.registrar — RF-01 CA1 a CA6', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockObtenerDispositivoIdRegistro.mockClear();
    mockGuardarDispositivoIdCuenta.mockClear();
    guardarAutenticacion.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-01 CA1: un registro valido guarda la sesion y devuelve exito', async () => {
    mockPost.mockResolvedValueOnce({ data: RESPUESTA_VALIDA });

    const resultado = await authService.registrar(DATOS);

    expect(resultado).toStrictEqual({ tipo: 'exito' });
    expect(mockObtenerDispositivoIdRegistro).toHaveBeenCalledWith(DATOS.correo);
    expect(mockGuardarDispositivoIdCuenta).toHaveBeenCalledWith(DATOS.correo, DISPOSITIVO_ID);
    expect(guardarAutenticacion).toHaveBeenCalledTimes(1);
    expect(guardarAutenticacion).toHaveBeenCalledWith(
      RESPUESTA_VALIDA.datos.sesion,
      RESPUESTA_VALIDA.datos.usuario,
    );
  });

  test('RF-01 CA1/CA6: el payload incluye el comprobante, MERCHANT por omision y tokenExpo nulo', async () => {
    mockPost.mockResolvedValueOnce({ data: RESPUESTA_VALIDA });

    await authService.registrar(DATOS);

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('https://api.example.test/api/v1/auth/registro', {
      ...DATOS,
      dispositivoId: DISPOSITIVO_ID,
      tokenExpo: null,
      zonaHoraria: 'America/Guayaquil',
    });
    const cuerpo = mockPost.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(cuerpo).not.toHaveProperty('rol');
    expect(cuerpo.comprobanteVerificacion).toBe(COMPROBANTE);
    expect(cuerpo.tokenExpo).toBeNull();
  });

  test('RF-01 CA4: no se guarda una sesion emitida para otro dispositivo', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        datos: {
          ...RESPUESTA_VALIDA.datos,
          sesion: { ...RESPUESTA_VALIDA.datos.sesion, dispositivoId: OTRO_DISPOSITIVO_ID },
        },
      },
    });

    const resultado = await authService.registrar(DATOS);

    expect(resultado).toStrictEqual({ tipo: 'errorTecnico' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA4: una respuesta con rol ADMIN se rechaza sin guardar sesion', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        datos: {
          ...RESPUESTA_VALIDA.datos,
          usuario: { ...RESPUESTA_VALIDA.datos.usuario, rol: 'ADMIN' },
        },
      },
    });

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'errorTecnico' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA2: 409 correo_ya_registrado no devuelve datos de la otra cuenta', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(409, 'correo_ya_registrado', {}, {
        correo: 'otra-cuenta@example.test',
        negocio: 'Negocio ajeno',
      }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'correoYaRegistrado' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA2: 409 token_expo_en_uso se mapea sin revelar el dispositivo ajeno', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(409, 'token_expo_en_uso', {}, { dispositivoId: OTRO_DISPOSITIVO_ID }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'tokenExpoEnUso' });
  });

  test('RF-01 CA2: 409 dispositivo_en_uso se mapea sin filtrar datos de la otra cuenta', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(409, 'dispositivo_en_uso', {}, {
        correo: 'otra-cuenta@example.test',
        dispositivoId: OTRO_DISPOSITIVO_ID,
      }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'dispositivoEnUso' });
    expect(mockGuardarDispositivoIdCuenta).not.toHaveBeenCalled();
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA3: 400 datos_invalidos se mapea sin devolver detalles del servidor', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(400, 'datos_invalidos', {}, { contrasena: DATOS.contrasena }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'datosInvalidos' });
  });

  test('RF-01 CA6: 400 codigo_invalido_o_vencido se mapea a comprobante vencido', async () => {
    mockPost.mockRejectedValueOnce(crearErrorAxios(400, 'codigo_invalido_o_vencido'));

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'comprobanteVencido' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: 503 servicio_no_disponible no crea la cuenta', async () => {
    mockPost.mockRejectedValueOnce(crearErrorAxios(503, 'servicio_no_disponible'));

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'servicioNoDisponible' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: un comprobante invalido se marca como motivo de sistema', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(400, 'datos_invalidos', {}, [
        { campo: 'comprobanteVerificacion', codigo: 'too_small' },
      ]),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({
      tipo: 'datosInvalidos',
      motivoSistema: 'comprobante',
    });
  });

  test('RF-01 CA2: 429 acceso_bloqueado conserva el Retry-After en segundos', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'acceso_bloqueado', { 'retry-after': '900' }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({
      tipo: 'bloqueado',
      reintentarEnSegundos: 900,
    });
  });

  test('RF-01 CA2: 429 limite_solicitudes conserva el Retry-After en segundos', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'limite_solicitudes', { 'retry-after': '45' }),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: 45,
    });
  });

  test('RF-01 CA1: sin respuesta de red el registro se reporta sin conexion', async () => {
    const config = { headers: {} } as InternalAxiosRequestConfig;
    mockPost.mockRejectedValueOnce(new AxiosError('red caida sintetica', 'ERR_NETWORK', config));

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'sinConexion' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });

  test('RF-01 CA2: un cuerpo de error inesperado no revela el mensaje del servidor', async () => {
    // Una respuesta sin la forma { error: { codigo, mensaje } } se trata como fallo tecnico.
    mockPost.mockRejectedValueOnce(
      new AxiosError(
        'respuesta rechazada sintetica',
        'ERR_BAD_RESPONSE',
        { headers: {} } as InternalAxiosRequestConfig,
        undefined,
        {
          config: { headers: {} } as InternalAxiosRequestConfig,
          data: { mensaje: 'detalle interno del servidor' },
          headers: {},
          status: 500,
          statusText: '',
        } as AxiosResponse,
      ),
    );

    expect(await authService.registrar(DATOS)).toStrictEqual({ tipo: 'errorTecnico' });
    expect(guardarAutenticacion).not.toHaveBeenCalled();
  });
});

describe('authService.solicitarCodigoVerificacion — AM-48/RF-01 CA6', () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  test('envia solo el correo y reporta exito cuando la API acepta el envio', async () => {
    mockPost.mockResolvedValueOnce({ data: { datos: { mensaje: 'Código enviado' } } });

    const resultado = await authService.solicitarCodigoVerificacion(DATOS.correo);

    expect(resultado).toStrictEqual({ tipo: 'exito' });
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/registro/verificacion/solicitar',
      { correo: DATOS.correo },
    );
  });

  test('409 correo_ya_registrado no revela datos de la cuenta existente', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(409, 'correo_ya_registrado', {}, { nombre: 'Cuenta ajena' }),
    );

    expect(await authService.solicitarCodigoVerificacion(DATOS.correo)).toStrictEqual({
      tipo: 'correoYaRegistrado',
    });
  });

  test('503 servicio_no_disponible se informa sin presentar el envio como exitoso', async () => {
    mockPost.mockRejectedValueOnce(crearErrorAxios(503, 'servicio_no_disponible'));

    expect(await authService.solicitarCodigoVerificacion(DATOS.correo)).toStrictEqual({
      tipo: 'servicioNoDisponible',
    });
  });

  test('429 limite_solicitudes conserva el Retry-After en segundos', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(429, 'limite_solicitudes', { 'retry-after': '60' }),
    );

    expect(await authService.solicitarCodigoVerificacion(DATOS.correo)).toStrictEqual({
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: 60,
    });
  });

  test('sin respuesta de red se reporta sin conexion', async () => {
    mockPost.mockRejectedValueOnce(
      new AxiosError('red caida sintetica', 'ERR_NETWORK', {
        headers: {},
      } as InternalAxiosRequestConfig),
    );

    expect(await authService.solicitarCodigoVerificacion(DATOS.correo)).toStrictEqual({
      tipo: 'sinConexion',
    });
  });
});

describe('authService.confirmarCodigoVerificacion — AM-48/RF-01 CA6', () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  test('devuelve el comprobante opaco sin persistirlo', async () => {
    mockPost.mockResolvedValueOnce({
      data: { datos: { comprobanteVerificacion: COMPROBANTE } },
    });

    const resultado = await authService.confirmarCodigoVerificacion(DATOS.correo, '123456');

    expect(resultado).toStrictEqual({
      tipo: 'exito',
      comprobanteVerificacion: COMPROBANTE,
    });
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/registro/verificacion/confirmar',
      { correo: DATOS.correo, codigo: '123456' },
    );
  });

  test('400 codigo_invalido_o_vencido se mapea sin exponer el codigo', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(400, 'codigo_invalido_o_vencido', {}, { codigo: '123456' }),
    );

    expect(await authService.confirmarCodigoVerificacion(DATOS.correo, '123456')).toStrictEqual({
      tipo: 'codigoInvalidoOVencido',
    });
  });

  test('400 datos_invalidos no devuelve detalles del servidor', async () => {
    mockPost.mockRejectedValueOnce(
      crearErrorAxios(400, 'datos_invalidos', {}, { codigo: '123456' }),
    );

    expect(await authService.confirmarCodigoVerificacion(DATOS.correo, '123456')).toStrictEqual({
      tipo: 'datosInvalidos',
    });
  });

  test('una respuesta sin comprobante se rechaza como error tecnico', async () => {
    mockPost.mockResolvedValueOnce({ data: { datos: {} } });

    expect(await authService.confirmarCodigoVerificacion(DATOS.correo, '123456')).toStrictEqual({
      tipo: 'errorTecnico',
    });
  });
});
