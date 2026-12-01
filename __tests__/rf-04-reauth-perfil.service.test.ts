import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { authService } from '@/services/auth.service';
import { crearClienteApi } from '@/services/api/clienteApi';
import {
  prepararRecuperacionPerfil,
  recuperarPerfilSesion,
} from '@/services/perfil-sesion.service';
import * as SesionService from '@/services/sesion.service';

jest.mock('@/services/auth.service', () => ({ authService: { renovarSesion: jest.fn() } }));
jest.mock('@/services/api/clienteApi', () => ({ crearClienteApi: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({
  actualizarAccesoSeguro: jest.fn(),
  guardarPerfilRecuperadoSeguro: jest.fn(),
  obtenerPerfilSeguro: jest.fn(),
  obtenerSesionSegura: jest.fn(),
}));

const post = jest.fn<
  (url: string, cuerpo: unknown, configuracion: unknown) => Promise<{ data: unknown }>
>();
const crearCliente = crearClienteApi as jest.MockedFunction<typeof crearClienteApi>;
const obtenerSesion = SesionService.obtenerSesionSegura as jest.MockedFunction<
  typeof SesionService.obtenerSesionSegura
>;
const guardarPerfil = SesionService.guardarPerfilRecuperadoSeguro as jest.MockedFunction<
  typeof SesionService.guardarPerfilRecuperadoSeguro
>;
const obtenerPerfil = SesionService.obtenerPerfilSeguro as jest.MockedFunction<
  typeof SesionService.obtenerPerfilSeguro
>;
const actualizarAcceso = SesionService.actualizarAccesoSeguro as jest.MockedFunction<
  typeof SesionService.actualizarAccesoSeguro
>;
const renovar = authService.renovarSesion as jest.MockedFunction<typeof authService.renovarSesion>;

const SESION = {
  tokenAcceso: 'access-sintetico',
  tokenRenovacion: 'refresh-sintetico',
  accesoExpiraEn: '2026-11-30T12:15:00.000Z',
  renovacionExpiraEn: '2026-12-30T12:00:00.000Z',
};
const PERFIL = {
  id: '44444444-4444-4444-8444-444444444444',
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'comerciante@example.test',
  rol: 'MERCHANT' as const,
  zonaHoraria: 'America/Guayaquil',
};

function respuesta(perfil: typeof PERFIL = PERFIL) {
  return { data: { datos: { usuario: perfil } } };
}

function errorAxios(status?: number, codigo?: string, retryAfter?: string) {
  return {
    isAxiosError: true,
    response:
      status === undefined
        ? undefined
        : { data: { error: { codigo } }, headers: { 'retry-after': retryAfter }, status },
  };
}

describe('Enmienda A3 — servicio de recuperación de perfil', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test';
    crearCliente.mockReturnValue({ post } as never);
    obtenerSesion.mockResolvedValue({ tipo: 'sesion', sesion: SESION });
    guardarPerfil.mockResolvedValue(undefined);
    obtenerPerfil.mockResolvedValue({ tipo: 'sinPerfil' });
    actualizarAcceso.mockResolvedValue({ tipo: 'actualizada' });
    post.mockResolvedValue(respuesta());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-04 CA1 (Enmienda A3): POST reauth envía solo contraseña y guarda el perfil estricto', async () => {
    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({ tipo: 'exito' });

    expect(post).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/auth/reauth-perfil',
      { contrasena: 'Clave-Sintetica-1' },
      { headers: { Authorization: 'Bearer access-sintetico' } },
    );
    expect(guardarPerfil).toHaveBeenCalledWith(PERFIL);
    expect(actualizarAcceso).not.toHaveBeenCalled();
    expect(renovar).not.toHaveBeenCalled();
  });

  test.each([
    [{ ...respuesta().data, tokenAcceso: 'token-no-permitido' }],
    [{ datos: { usuario: { ...PERFIL, campoExtra: 'no-permitido' } } }],
    [{ datos: { usuario: { ...PERFIL, rol: 'ADMIN' } } }],
  ])('RF-04 CA1 (Enmienda A3): rechaza una respuesta de perfil no estricta %#', async (data) => {
    post.mockResolvedValueOnce({ data });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'errorTecnico',
    });
    expect(guardarPerfil).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (Enmienda A3): access vencido renueva antes de llamar A3', async () => {
    obtenerSesion.mockResolvedValueOnce({
      tipo: 'sesion',
      sesion: { ...SESION, accesoExpiraEn: '2026-11-30T11:59:59.000Z' },
    });
    renovar.mockResolvedValueOnce({
      tipo: 'exito',
      tokenAcceso: 'access-renovado',
      accesoExpiraEn: '2026-11-30T12:15:00.000Z',
    });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({ tipo: 'exito' });

    expect(renovar).toHaveBeenCalledWith('refresh-sintetico');
    expect(actualizarAcceso).toHaveBeenCalledWith(
      'access-renovado',
      '2026-11-30T12:15:00.000Z',
    );
    expect(post).toHaveBeenCalledWith(
      expect.any(String),
      { contrasena: 'Clave-Sintetica-1' },
      { headers: { Authorization: 'Bearer access-renovado' } },
    );
  });

  test('RF-04 CA1 (Enmienda A3): fallo de refresh detiene A3 y no guarda perfil', async () => {
    obtenerSesion.mockResolvedValueOnce({
      tipo: 'sesion',
      sesion: { ...SESION, accesoExpiraEn: '2026-11-30T11:59:59.000Z' },
    });
    renovar.mockResolvedValueOnce({ tipo: 'sinConexion' });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'renovacionFallida',
    });
    expect(post).not.toHaveBeenCalled();
    expect(guardarPerfil).not.toHaveBeenCalled();
  });

  test.each([
    [errorAxios(401, 'credenciales_invalidas'), { tipo: 'credencialesIncorrectas' }],
    [errorAxios(429, 'acceso_bloqueado', '30'), { tipo: 'espera', reintentarEnSegundos: 30 }],
    [errorAxios(429, 'limite_solicitudes'), { tipo: 'espera', reintentarEnSegundos: undefined }],
    [errorAxios(), { tipo: 'sinConexion' }],
    [new Error('fallo sintetico'), { tipo: 'errorTecnico' }],
  ] as const)('RF-04 CA1 (Enmienda A3): clasifica el fallo recuperable %#', async (error, esperado) => {
    post.mockRejectedValueOnce(error);
    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual(esperado);
    expect(guardarPerfil).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (Enmienda A3): fallo al guardar conserva el flujo como reintentable', async () => {
    guardarPerfil.mockRejectedValueOnce(new Error('guardado sintetico'));
    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'errorGuardado',
    });
  });

  test.each([
    [{ tipo: 'perfil', perfil: PERFIL }, { tipo: 'perfilValido' }],
    [{ tipo: 'inconsistente' }, { tipo: 'noElegible' }],
    [{ tipo: 'errorLectura' }, { tipo: 'noElegible' }],
  ] as const)(
    'RF-04 CA1 (H-3): acceso directo A3 rechaza estado no elegible %#',
    async (lectura, esperado) => {
      obtenerPerfil.mockResolvedValueOnce(lectura);

      await expect(prepararRecuperacionPerfil()).resolves.toStrictEqual(esperado);
      expect(obtenerSesion).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    },
  );

  test('RF-04 CA1 (H-3): revalida elegibilidad antes del POST ante perfil concurrente', async () => {
    obtenerPerfil
      .mockResolvedValueOnce({ tipo: 'sinPerfil' })
      .mockResolvedValueOnce({ tipo: 'perfil', perfil: PERFIL });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'perfilValido',
    });
    expect(post).not.toHaveBeenCalled();
    expect(guardarPerfil).not.toHaveBeenCalled();
  });

  test.each([
    [{ tipo: 'perfil', perfil: PERFIL }, { tipo: 'perfilValido' }],
    [{ tipo: 'inconsistente' }, { tipo: 'noElegible' }],
  ] as const)(
    'RF-04 CA1 (H-3): revalida antes de guardar ante cambio concurrente %#',
    async (lecturaConcurrente, esperado) => {
      obtenerPerfil
        .mockResolvedValueOnce({ tipo: 'sinPerfil' })
        .mockResolvedValueOnce({ tipo: 'sinPerfil' })
        .mockResolvedValueOnce(lecturaConcurrente);

      await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual(esperado);
      expect(post).toHaveBeenCalledTimes(1);
      expect(guardarPerfil).not.toHaveBeenCalled();
    },
  );

  test('RF-04 CA1 (H-4): token_vencido del servidor renueva y reintenta exactamente una vez', async () => {
    post
      .mockRejectedValueOnce(errorAxios(401, 'token_vencido'))
      .mockResolvedValueOnce(respuesta());
    renovar.mockResolvedValueOnce({
      tipo: 'exito',
      tokenAcceso: 'access-renovado',
      accesoExpiraEn: '2026-11-30T12:15:00.000Z',
    });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({ tipo: 'exito' });
    expect(renovar).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      { contrasena: 'Clave-Sintetica-1' },
      { headers: { Authorization: 'Bearer access-renovado' } },
    );
    expect(guardarPerfil).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1 (H-4): fallo de renovación tras token_vencido no reintenta el POST', async () => {
    post.mockRejectedValueOnce(errorAxios(401, 'token_vencido'));
    renovar.mockResolvedValueOnce({ tipo: 'sinConexion' });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'renovacionFallida',
    });
    expect(renovar).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(guardarPerfil).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (H-4): segundo token_vencido no provoca otra renovación ni tercer POST', async () => {
    post
      .mockRejectedValueOnce(errorAxios(401, 'token_vencido'))
      .mockRejectedValueOnce(errorAxios(401, 'token_vencido'));
    renovar.mockResolvedValueOnce({
      tipo: 'exito',
      tokenAcceso: 'access-renovado',
      accesoExpiraEn: '2026-11-30T12:15:00.000Z',
    });

    await expect(recuperarPerfilSesion('Clave-Sintetica-1')).resolves.toStrictEqual({
      tipo: 'renovacionFallida',
    });
    expect(renovar).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(guardarPerfil).not.toHaveBeenCalled();
  });
});
