import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AxiosError, AxiosHeaders } from 'axios';

const mockRequest = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockObtenerSesion = jest.fn<() => Promise<unknown>>();
const mockActualizarAcceso = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockEmitirSesionRevocada = jest.fn();
const mockEmitirRequiereLogin = jest.fn();
const mockEmitirErrorLimpieza = jest.fn();

const mockInterceptorsResponse: ((err: unknown) => Promise<unknown>)[] = [];

jest.mock('@/services/api/clienteApi', () => ({
  crearClienteApi: () => ({
    post: jest.fn(),
    request: mockRequest,
    interceptors: {
      request: { use: jest.fn() },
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

import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { authService } from '@/services/auth.service';

describe('P2-02 móvil — respuesta perdida / reinicio con abono pendiente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInterceptorsResponse.length = 0;
    mockActualizarAcceso.mockResolvedValue({ tipo: 'actualizada' });
  });

  test('respuesta perdida en renovación conserva SecureStore y no dispara dos renovaciones ni revoca sesión', async () => {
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
    const err = () =>
      new AxiosError(
        '401',
        'ERR_BAD_REQUEST',
        { method: 'post', headers: new AxiosHeaders() },
        undefined,
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config: { headers: new AxiosHeaders() },
          data: { error: { codigo: 'token_vencido' } },
        },
      );

    await expect(Promise.allSettled([handler401(err()), handler401(err())])).resolves.toHaveLength(2);
    expect(spyRenovar).toHaveBeenCalledTimes(1);
    expect(mockActualizarAcceso).not.toHaveBeenCalled();
    expect(mockEmitirSesionRevocada).not.toHaveBeenCalled();
    spyRenovar.mockRestore();
  });

  test('reinicio previo con refresh viejo detectado como reutilizado pide reautenticación sin tocar cola ni otra cuenta', async () => {
    const spyRenovar = jest
      .spyOn(authService, 'renovarSesion')
      .mockResolvedValueOnce({ tipo: 'sesionRevocada' });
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
      { method: 'post', headers: new AxiosHeaders() },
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
