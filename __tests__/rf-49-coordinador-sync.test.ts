import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { hayConexion } from '@/services/conexion.service';
import {
  sincronizarCuenta,
  sincronizarCuentaEnSegundoPlano,
} from '@/sync/coordinadorSync.service';
import { clasificarErrorSync } from '@/sync/erroresSync';
import { sincronizarClientes } from '@/sync/clientesSync.service';

jest.mock('@/db/baseDatos', () => ({
  obtenerUsuarioIdActivo: jest.fn(),
}));
jest.mock('@/services/conexion.service', () => ({
  hayConexion: jest.fn(),
  reportarEstadoTransporte: jest.fn(),
}));
jest.mock('@/sync/clientesSync.service', () => ({ sincronizarClientes: jest.fn() }));

const USUARIO = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const sincronizarMock = sincronizarClientes as jest.MockedFunction<typeof sincronizarClientes>;
const conexionMock = hayConexion as jest.MockedFunction<typeof hayConexion>;
const usuarioMock = obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>;

const OK = { envio: 'sinPendientes', descarga: 'completa' } as const;

// Error con la forma que Axios expone a `isAxiosError`, suficiente para clasificar.
const errorAxios = (
  status: number | null,
  data: unknown = null,
  headers: Record<string, unknown> = {},
  extras: Record<string, unknown> = {},
) =>
  ({
    isAxiosError: true,
    message: 'fallo de sync',
    ...extras,
    ...(status === null ? {} : { response: { status, data, headers } }),
  }) as unknown;

describe('RF-49 — coordinador de sincronización móvil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usuarioMock.mockResolvedValue(USUARIO);
    conexionMock.mockResolvedValue(true);
    sincronizarMock.mockResolvedValue(OK);
  });

  test('RF-49 CA1: sin conexión confirmada no dispara la red', async () => {
    conexionMock.mockResolvedValue(false);

    const resultado = await sincronizarCuenta();

    expect(resultado.estado).toBe('sinConexion');
    expect(sincronizarMock).not.toHaveBeenCalled();
  });

  test('RF-49 CA1: con conexión ejecuta el ciclo (clientes encadena ventas) una sola vez', async () => {
    const resultado = await sincronizarCuenta();

    expect(resultado).toEqual({ estado: 'ok', envio: 'sinPendientes', descarga: 'completa' });
    expect(sincronizarMock).toHaveBeenCalledTimes(1);
  });

  test('RF-49 CA2: dos pantallas concurrentes comparten la misma promesa (un solo ciclo)', async () => {
    sincronizarMock.mockImplementation(async () => {
      await new Promise((resolver) => setTimeout(resolver, 5));
      return OK;
    });

    const [primera, segunda] = await Promise.all([sincronizarCuenta(), sincronizarCuenta()]);

    expect(sincronizarMock).toHaveBeenCalledTimes(1);
    expect(segunda).toBe(primera);
  });

  test('RF-49 CA2: un fallo de red reintenta 2 veces y termina sinConexion', async () => {
    sincronizarMock.mockRejectedValue(errorAxios(null, null, {}, { code: 'ERR_NETWORK' }));

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(2);
    expect(resultado.estado).toBe('sinConexion');
  });

  test('RF-49 CA3: un timeout de transporte reintenta 2 veces y termina en error', async () => {
    sincronizarMock.mockRejectedValue(errorAxios(null, null, {}, { code: 'ECONNABORTED' }));

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(2);
    expect(resultado.estado).toBe('error');
  });

  test('RF-49 CA3: un Error con «timeout» se clasifica como timeout', () => {
    expect(clasificarErrorSync(new Error('request timeout'))).toEqual({ clase: 'timeout' });
    expect(clasificarErrorSync(errorAxios(200, null, {}, { code: 'ECONNABORTED' }))).toEqual({
      clase: 'timeout',
    });
  });

  test('RF-49 CA4: 429 con Retry-After largo devuelve limite sin reintentar', async () => {
    sincronizarMock.mockRejectedValue(
      errorAxios(429, { error: { codigo: 'demasiadas_solicitudes' } }, { 'retry-after': 10 }),
    );

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(1);
    expect(resultado.estado).toBe('limite');
    expect(resultado.reintentarEnSegundos).toBe(10);
  });

  test('RF-49 CA4: 429 con Retry-After corto reintenta una vez y puede terminar ok', async () => {
    sincronizarMock
      .mockRejectedValueOnce(errorAxios(429, null, { 'retry-after': 1 }))
      .mockResolvedValueOnce(OK);

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(2);
    expect(resultado.estado).toBe('ok');
  });

  test('RF-49 CA5: token vencido persistente devuelve sesion en un solo intento', async () => {
    sincronizarMock.mockRejectedValue(errorAxios(401, { error: { codigo: 'token_vencido' } }));

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(1);
    expect(resultado.estado).toBe('sesion');
  });

  test('RF-49 CA5: sesión revocada devuelve sesion sin reintentar', async () => {
    sincronizarMock.mockRejectedValue(errorAxios(401, { error: { codigo: 'sesion_revocada' } }));

    const resultado = await sincronizarCuenta();

    expect(sincronizarMock).toHaveBeenCalledTimes(1);
    expect(resultado.estado).toBe('sesion');
    expect(clasificarErrorSync(errorAxios(401, { error: { codigo: 'sesion_revocada' } }))).toEqual({
      clase: 'autenticacion',
      codigo: 'sesion_revocada',
    });
  });

  test('RF-49 CA1: una descarga fallida resultante se traduce a estado parcial', async () => {
    sincronizarMock.mockResolvedValue({ envio: 'procesado', descarga: 'fallida' });

    const resultado = await sincronizarCuenta();

    expect(resultado).toMatchObject({ estado: 'parcial', descarga: 'fallida' });
  });

  test('RF-49 CA1: el disparo en segundo plano no lanza aunque falle la red', async () => {
    sincronizarMock.mockRejectedValue(errorAxios(null, null, {}, { code: 'ERR_NETWORK' }));

    await expect(sincronizarCuentaEnSegundoPlano()).resolves.toBeUndefined();
    expect(sincronizarMock).toHaveBeenCalled();
  });
});
