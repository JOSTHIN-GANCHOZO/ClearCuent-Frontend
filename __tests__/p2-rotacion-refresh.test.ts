import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AxiosError, AxiosHeaders } from 'axios';

const mockPost = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockRequest = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockObtenerSesion = jest.fn<() => Promise<unknown>>();
const mockActualizarAcceso = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockEmitirSesionRevocada = jest.fn();
const mockEmitirRequiereLogin = jest.fn();
const mockEmitirErrorLimpieza = jest.fn();

const mockInterceptorsRequest: Array<(cfg: { headers: AxiosHeaders }) => Promise<unknown>> = [];
const mockInterceptorsResponse: Array<(err: unknown) => Promise<unknown>> = [];

jest.mock('@/services/api/clienteApi', () => ({
  crearClienteApi: () => ({
    post: mockPost,
    request: mockRequest,
    interceptors: {
      request: {
        use: (fn: (cfg: { headers: AxiosHeaders }) => Promise<unknown>) => {
          mockInterceptorsRequest.push(fn);
        },
      },
      response: {
        use: (_ok: unknown, err: (e: unknown) => Promise<unknown>) => {
          mockInterceptorsResponse.push(err);
        },
      },
    },
  }),
}));
jest.mock('@/services/sesion.service', () => ({
  esFechaIsoUtcValida: (v: string) => !Number.isNaN(Date.parse(v)),
  guardarAutenticacionSegura: jest.fn(),
  limpiarSesionSeguraVerificada: jest.fn(),
  obtenerSesionSegura: () => mockObtenerSesion(),
  actualizarAccesoSeguro: (...args: unknown[]) => mockActualizarAcceso(...args),
}));
jest.mock('@/services/api/eventosSesion', () => ({
  emitirSesionRevocada: () => mockEmitirSesionRevocada(),
  emitirRequiereLogin: (...args: unknown[]) => mockEmitirRequiereLogin(...args),
  emitirErrorLimpieza: () => mockEmitirErrorLimpieza(),
}));
jest.mock('@/services/dispositivo.service', () => ({
  guardarDispositivoIdCuenta: jest.fn(),
  obtenerDispositivoIdLogin: jest.fn(),
  obtenerDispositivoIdRegistro: jest.fn(),
}));

import { authService } from '@/services/auth.service';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';

describe('P2-03 — rotación de refresh token y single-flight móvil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInterceptorsRequest.length = 0;
    mockInterceptorsResponse.length = 0;
    mockActualizarAcceso.mockResolvedValue({ tipo: 'actualizada' });
  });

  test('P2-03a: peticiones 401 concurrentes comparten una sola llamada a /auth/renovar y persisten el refresh rotado', async () => {
    const spyRenovar = jest.spyOn(authService, 'renovarSesion').mockResolvedValueOnce({
      tipo: 'exito',
      tokenAcceso: 'access-nuevo',
      accesoExpiraEn: '2099-01-01T00:15:00.000Z',
      tokenRenovacion: 'refresh-rotado',
      renovacionExpiraEn: '2099-01-31T00:00:00.000Z',
    });
    mockObtenerSesion.mockResolvedValue({
      tipo: 'sesion',
      sesion: {
        tokenAcceso: 'access-viejo',
        tokenRenovacion: 'refresh-viejo',
        accesoExpiraEn: '2099-01-01T00:00:00.000Z',
        renovacionExpiraEn: '2099-01-31T00:00:00.000Z',
      },
    });
    mockRequest.mockResolvedValue({ data: { ok: true } });

    crearClienteAutenticado();
    const handler401 = mockInterceptorsResponse[0]!;
    const crearErr = () =>
      new AxiosError(
        '401',
        'ERR_BAD_REQUEST',
        { method: 'get', headers: new AxiosHeaders() },
        undefined,
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config: { headers: new AxiosHeaders() },
          data: { error: { codigo: 'token_vencido' } },
        },
      );

    await Promise.all([handler401(crearErr()), handler401(crearErr())]);

    expect(spyRenovar).toHaveBeenCalledTimes(1);
    expect(spyRenovar).toHaveBeenCalledWith('refresh-viejo');
    expect(mockActualizarAcceso).toHaveBeenCalledWith(
      'access-nuevo',
      '2099-01-01T00:15:00.000Z',
      'refresh-rotado',
      '2099-01-31T00:00:00.000Z',
    );
    expect(mockRequest).toHaveBeenCalledTimes(2);
    spyRenovar.mockRestore();
  });

  test('P2-03b: error de red en renovación no emite sesionRevocada ni requiereLogin', async () => {
    const spyRenovar = jest
      .spyOn(authService, 'renovarSesion')
      .mockResolvedValueOnce({ tipo: 'sinConexion' });
    mockObtenerSesion.mockResolvedValue({
      tipo: 'sesion',
      sesion: {
        tokenAcceso: 'access-viejo',
        tokenRenovacion: 'refresh-viejo',
        accesoExpiraEn: '2099-01-01T00:00:00.000Z',
        renovacionExpiraEn: '2099-01-31T00:00:00.000Z',
      },
    });

    crearClienteAutenticado();
    const handler401 = mockInterceptorsResponse[0]!;
    const err = new AxiosError(
      '401',
      'ERR_BAD_REQUEST',
      { method: 'get', headers: new AxiosHeaders() },
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { codigo: 'token_vencido' } },
      },
    );

    await expect(handler401(err)).rejects.toBe(err);
    expect(mockEmitirSesionRevocada).not.toHaveBeenCalled();
    expect(mockEmitirRequiereLogin).not.toHaveBeenCalled();
    expect(mockActualizarAcceso).not.toHaveBeenCalled();
    spyRenovar.mockRestore();
  });

  test('P2-03c: 401 sesion_revocada por reutilización emite sesionRevocada', async () => {
    const spyRenovar = jest
      .spyOn(authService, 'renovarSesion')
      .mockResolvedValueOnce({ tipo: 'sesionRevocada' });
    mockObtenerSesion.mockResolvedValue({
      tipo: 'sesion',
      sesion: {
        tokenAcceso: 'access-viejo',
        tokenRenovacion: 'refresh-reutilizado',
        accesoExpiraEn: '2099-01-01T00:00:00.000Z',
        renovacionExpiraEn: '2099-01-31T00:00:00.000Z',
      },
    });

    crearClienteAutenticado();
    const handler401 = mockInterceptorsResponse[0]!;
    const err = new AxiosError(
      '401',
      'ERR_BAD_REQUEST',
      { method: 'get', headers: new AxiosHeaders() },
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { codigo: 'token_vencido' } },
      },
    );

    await expect(handler401(err)).rejects.toBe(err);
    expect(mockEmitirSesionRevocada).toHaveBeenCalledTimes(1);
    spyRenovar.mockRestore();
  });
});
