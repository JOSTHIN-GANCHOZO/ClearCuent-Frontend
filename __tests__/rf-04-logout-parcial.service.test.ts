import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as Network from 'expo-network';

import {
  iniciarLogoutTemporal,
  reanudarLogoutTemporal,
  solicitarRevocacionLogout,
} from '@/services/logout.service';
import * as ClienteApi from '@/services/api/clienteApi';
import * as EventosSesion from '@/services/api/eventosSesion';
import * as SesionService from '@/services/sesion.service';
import * as ClientesSync from '@/sync/clientesSync.service';
import * as VentasSync from '@/sync/ventasSync.service';
import * as PrecondicionesLogout from '@/sync/precondicionesLogout.service';

jest.mock('@/services/api/clienteApi');
jest.mock('expo-network', () => ({ getNetworkStateAsync: jest.fn() }));
jest.mock('@/services/api/eventosSesion', () => ({
  emitirCierreCancelado: jest.fn(),
  emitirCierreIniciado: jest.fn(),
  emitirCierreSinConfirmar: jest.fn(),
  emitirErrorLimpieza: jest.fn(),
  emitirRequiereLogin: jest.fn(),
}));
jest.mock('@/services/sesion.service', () => ({
  cancelarLogoutEnProgresoSeguro: jest.fn(),
  limpiarSesionSeguraVerificada: jest.fn(),
  marcarLimpiezaPendienteSeguro: jest.fn(),
  marcarLogoutEnProgresoSeguro: jest.fn(),
  obtenerEstadoPreparacionLogout: jest.fn(),
  obtenerSesionSegura: jest.fn(),
}));
jest.mock('@/sync/clientesSync.service', () => ({ sincronizarClientes: jest.fn() }));
jest.mock('@/sync/ventasSync.service', () => ({ sincronizarVentas: jest.fn() }));
jest.mock('@/sync/precondicionesLogout.service', () => ({ comprobarPendientesLogout: jest.fn() }));

const post = jest.fn<
  (url: string, cuerpo: unknown, configuracion: unknown) => Promise<{ status: number }>
>();
const crearCliente = ClienteApi.crearClienteApi as jest.MockedFunction<
  typeof ClienteApi.crearClienteApi
>;
const obtenerRed = Network.getNetworkStateAsync as jest.MockedFunction<
  typeof Network.getNetworkStateAsync
>;
const obtenerSesion = SesionService.obtenerSesionSegura as jest.MockedFunction<
  typeof SesionService.obtenerSesionSegura
>;
const obtenerPreparacion = SesionService.obtenerEstadoPreparacionLogout as jest.MockedFunction<
  typeof SesionService.obtenerEstadoPreparacionLogout
>;
const marcarLogout = SesionService.marcarLogoutEnProgresoSeguro as jest.MockedFunction<
  typeof SesionService.marcarLogoutEnProgresoSeguro
>;
const cancelarLogout = SesionService.cancelarLogoutEnProgresoSeguro as jest.MockedFunction<
  typeof SesionService.cancelarLogoutEnProgresoSeguro
>;
const marcarLimpieza = SesionService.marcarLimpiezaPendienteSeguro as jest.MockedFunction<
  typeof SesionService.marcarLimpiezaPendienteSeguro
>;
const limpiarSesion = SesionService.limpiarSesionSeguraVerificada as jest.MockedFunction<
  typeof SesionService.limpiarSesionSeguraVerificada
>;
const comprobarPendientes =
  PrecondicionesLogout.comprobarPendientesLogout as jest.MockedFunction<
    typeof PrecondicionesLogout.comprobarPendientesLogout
  >;
const sincronizarClientes = ClientesSync.sincronizarClientes as jest.MockedFunction<
  typeof ClientesSync.sincronizarClientes
>;
const sincronizarVentas = VentasSync.sincronizarVentas as jest.MockedFunction<
  typeof VentasSync.sincronizarVentas
>;
const emitirLogin = EventosSesion.emitirRequiereLogin as jest.MockedFunction<
  typeof EventosSesion.emitirRequiereLogin
>;
const emitirCierreIniciado = EventosSesion.emitirCierreIniciado as jest.MockedFunction<
  typeof EventosSesion.emitirCierreIniciado
>;
const emitirCierreCancelado = EventosSesion.emitirCierreCancelado as jest.MockedFunction<
  typeof EventosSesion.emitirCierreCancelado
>;
const emitirCierreSinConfirmar = EventosSesion.emitirCierreSinConfirmar as jest.MockedFunction<
  typeof EventosSesion.emitirCierreSinConfirmar
>;
const emitirErrorLimpieza = EventosSesion.emitirErrorLimpieza as jest.MockedFunction<
  typeof EventosSesion.emitirErrorLimpieza
>;

const SESION = {
  tokenAcceso: 'access-sintetico',
  tokenRenovacion: 'refresh-sintetico',
  accesoExpiraEn: '2026-12-01T12:15:00.000Z',
  renovacionExpiraEn: '2026-12-31T12:00:00.000Z',
};

const errorAxios = (status?: number, codigo?: string): AxiosError =>
  new AxiosError(
    'fallo sintetico',
    undefined,
    undefined,
    undefined,
    status
      ? ({
          status,
          data: { error: { codigo } },
          headers: {},
          config: {},
          statusText: 'Error',
        } as AxiosResponse)
      : undefined,
  );

describe('RF-04 parcial — cliente logout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test';
    crearCliente.mockReturnValue({ post } as never);
    comprobarPendientes.mockResolvedValue({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    sincronizarClientes.mockResolvedValue();
    sincronizarVentas.mockResolvedValue();
    obtenerRed.mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: 'WIFI',
    } as Awaited<ReturnType<typeof Network.getNetworkStateAsync>>);
    obtenerSesion.mockResolvedValue({ tipo: 'sesion', sesion: SESION });
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
    marcarLogout.mockResolvedValue();
    cancelarLogout.mockResolvedValue();
    marcarLimpieza.mockResolvedValue();
    limpiarSesion.mockResolvedValue({ tipo: 'limpiada' });
  });

  test('RF-04 CA1: envía POST sin cuerpo y conserva el access recibido', async () => {
    post.mockResolvedValue({ status: 204 });
    await expect(solicitarRevocacionLogout('access-sintetico')).resolves.toEqual({
      tipo: 'revocada',
    });
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/logout'),
      undefined,
      { headers: { Authorization: 'Bearer access-sintetico' }, timeout: 15_000 },
    );
  });

  test.each([
    [401, 'token_invalido', 'tokenInvalido'],
    [429, 'limite_solicitudes', 'limiteSolicitudes'],
  ] as const)('mapea %s/%s sin limpiar datos locales', async (status, codigo, tipo) => {
    post.mockRejectedValue(errorAxios(status, codigo));
    await expect(solicitarRevocacionLogout('access-sintetico')).resolves.toEqual({ tipo });
  });

  test.each([
    [401, 'token_invalido'],
    [429, 'limite_solicitudes'],
  ] as const)(
    'RF-04 CA3: %s antes de revocar cancela la marca y no bloquea la app',
    async (status, codigo) => {
      post.mockRejectedValue(errorAxios(status, codigo));

      await expect(iniciarLogoutTemporal()).resolves.toEqual({
        tipo: status === 401 ? 'sesionNoDisponible' : 'limiteSolicitudes',
      });
      expect(cancelarLogout).toHaveBeenCalledTimes(1);
      expect(emitirCierreCancelado).toHaveBeenCalledTimes(1);
      expect(limpiarSesion).not.toHaveBeenCalled();
      expect(emitirCierreSinConfirmar).not.toHaveBeenCalled();
    },
  );

  test('RF-04: sesion_revocada no sustituye el 204 idempotente del endpoint', async () => {
    post.mockRejectedValue(errorAxios(401, 'sesion_revocada'));
    await expect(solicitarRevocacionLogout('access-sintetico')).resolves.toEqual({
      tipo: 'errorTecnico',
    });
  });

  test('RF-04 CA2-CA4: un fallo de red no se interpreta como revocación', async () => {
    post.mockRejectedValue(errorAxios());
    await expect(solicitarRevocacionLogout('access-sintetico')).resolves.toEqual({
      tipo: 'sinConexion',
    });
  });

  test('RF-04 temporal: sin conexión no marca, revoca ni limpia la sesión', async () => {
    obtenerRed.mockResolvedValue({
      isConnected: false,
      isInternetReachable: false,
      type: 'NONE',
    } as Awaited<ReturnType<typeof Network.getNetworkStateAsync>>);

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(marcarLogout).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
  });

  test('RF-04 CA2-CA4: una comprobación de pendientes no disponible bloquea el logout', async () => {
    comprobarPendientes.mockResolvedValue({ tipo: 'comprobacionNoDisponible' });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'colaNoDisponible' });
    expect(obtenerRed).not.toHaveBeenCalled();
    expect(marcarLogout).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: si no se cancela la marca tras 429, bloquea en vez de liberar', async () => {
    post.mockRejectedValue(errorAxios(429, 'limite_solicitudes'));
    cancelarLogout.mockRejectedValueOnce(new Error('marca_logout_no_eliminada'));

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'errorTecnico' });
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: 204 marca, limpia de forma verificada y navega mediante evento global', async () => {
    post.mockResolvedValue({ status: 204 });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'exito' });
    expect(marcarLogout).toHaveBeenCalledTimes(1);
    expect(emitirCierreIniciado).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/logout'),
      undefined,
      { headers: { Authorization: `Bearer ${SESION.tokenAcceso}` }, timeout: 15_000 },
    );
    expect(marcarLimpieza).toHaveBeenCalledTimes(1);
    expect(limpiarSesion).toHaveBeenCalledTimes(1);
    expect(emitirLogin).toHaveBeenCalledWith(true, 'logout');
    expect(emitirCierreSinConfirmar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: respuesta perdida conserva la marca y reintenta con el mismo access', async () => {
    post.mockRejectedValueOnce(errorAxios()).mockResolvedValueOnce({ status: 204 });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(marcarLogout).toHaveBeenCalledTimes(1);
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);

    await expect(reanudarLogoutTemporal()).resolves.toEqual({ tipo: 'exito' });
    expect(marcarLogout).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0]?.[2]).toEqual({
      headers: { Authorization: `Bearer ${SESION.tokenAcceso}` },
      timeout: 15_000,
    });
    expect(post.mock.calls[1]?.[2]).toEqual({
      headers: { Authorization: `Bearer ${SESION.tokenAcceso}` },
      timeout: 15_000,
    });
  });

  test('RF-04 CA1: reanudar sin marca no envía un logout sin precondición', async () => {
    obtenerPreparacion.mockResolvedValue({ tipo: 'normal' });

    await expect(reanudarLogoutTemporal()).resolves.toEqual({ tipo: 'sesionNoDisponible' });
    expect(post).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
  });

  test('RF-49: reanudar con pendientes no revoca ni cancela la marca', async () => {
    comprobarPendientes.mockResolvedValue({ tipo: 'comprobacionNoDisponible' });

    await expect(reanudarLogoutTemporal()).resolves.toEqual({ tipo: 'colaNoDisponible' });
    expect(post).not.toHaveBeenCalled();
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
  });

  test('RF-49: con cambios pendientes sincroniza, reconsulta la cola y luego cierra', async () => {
    comprobarPendientes
      .mockResolvedValueOnce({ tipo: 'pendientes', pendientes: 1, errores: 0 })
      .mockResolvedValueOnce({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    post.mockResolvedValue({ status: 204 });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'exito' });
    expect(sincronizarClientes).toHaveBeenCalledTimes(1);
    expect(comprobarPendientes).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenCalledTimes(1);
    expect(limpiarSesion).toHaveBeenCalledTimes(1);
  });

  test('RF-49: un fallo de sincronización conserva la sesión y el bloqueo local', async () => {
    comprobarPendientes.mockResolvedValue({ tipo: 'pendientes', pendientes: 1, errores: 0 });
    sincronizarClientes.mockRejectedValueOnce(new Error('red'));

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sincronizacionFallida' });
    expect(marcarLogout).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreIniciado).not.toHaveBeenCalled();
  });

  test('RF-49: sin conexión durante la sincronización no marca ni revoca', async () => {
    comprobarPendientes.mockResolvedValue({ tipo: 'pendientes', pendientes: 1, errores: 0 });
    sincronizarClientes.mockRejectedValueOnce(new Error('red'));
    obtenerRed.mockResolvedValue({
      isConnected: false,
      isInternetReachable: false,
      type: 'NONE',
    } as Awaited<ReturnType<typeof Network.getNetworkStateAsync>>);

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(marcarLogout).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  test('RF-49: un rechazo del servidor bloquea el cierre con el número de cambios', async () => {
    comprobarPendientes
      .mockResolvedValueOnce({ tipo: 'pendientes', pendientes: 1, errores: 0 })
      .mockResolvedValueOnce({ tipo: 'pendientes', pendientes: 0, errores: 1 });
    post.mockResolvedValue({ status: 204 });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({
      tipo: 'pendientes',
      pendientes: 1,
    });
    expect(sincronizarClientes).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
  });

  test('RF-49: reanudar sincroniza los cambios nuevos antes de revocar', async () => {
    comprobarPendientes
      .mockResolvedValueOnce({ tipo: 'pendientes', pendientes: 2, errores: 0 })
      .mockResolvedValueOnce({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    post.mockResolvedValue({ status: 204 });

    await expect(reanudarLogoutTemporal()).resolves.toEqual({ tipo: 'exito' });
    expect(sincronizarClientes).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: un timeout se trata como respuesta perdida y bloquea', async () => {
    post.mockRejectedValue(new AxiosError('timeout', 'ECONNABORTED'));

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: bloquea globalmente antes de iniciar el primer POST', async () => {
    post.mockImplementationOnce(async () => {
      expect(emitirCierreIniciado).toHaveBeenCalledTimes(1);
      expect(marcarLogout).toHaveBeenCalledTimes(1);
      throw errorAxios();
    });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(emitirCierreCancelado).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: un 5xx conserva la marca, bloquea la app y no limpia', async () => {
    post.mockRejectedValue(errorAxios(500, 'error_interno'));

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'errorTecnico' });
    expect(marcarLogout).toHaveBeenCalledTimes(1);
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: sin sesión legible tras marcar conserva la marca y bloquea', async () => {
    obtenerSesion
      .mockResolvedValueOnce({ tipo: 'sesion', sesion: SESION })
      .mockResolvedValueOnce({ tipo: 'sinSesion' });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'sesionNoDisponible' });
    expect(marcarLogout).toHaveBeenCalledTimes(1);
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(limpiarSesion).not.toHaveBeenCalled();
    expect(emitirCierreSinConfirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: fallo de limpieza tras 204 bloquea navegación y emite error', async () => {
    post.mockResolvedValue({ status: 204 });
    limpiarSesion.mockResolvedValue({ tipo: 'errorLimpieza' });

    await expect(iniciarLogoutTemporal()).resolves.toEqual({ tipo: 'errorLimpieza' });
    expect(emitirErrorLimpieza).toHaveBeenCalledWith('logout');
    expect(emitirLogin).not.toHaveBeenCalled();
  });
});
