import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const USUARIO_ID = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const CLAVE_HEX = 'ab'.repeat(32);

const mockExecAsync = jest.fn<(sql: string) => Promise<void>>();
const mockGetFirstAsync = jest.fn<(sql: string) => Promise<unknown>>();
const mockGetAllAsync = jest.fn<(sql: string) => Promise<unknown[]>>(async () => []);
const mockRunAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>();
const mockWithTransactionAsync = jest.fn(async (tarea: () => Promise<void>) => tarea());
const mockCloseAsync = jest.fn<() => Promise<void>>();
const mockOpenDatabaseAsync = jest.fn(async (_nombre: string) => ({
  execAsync: mockExecAsync,
  getFirstAsync: mockGetFirstAsync,
  getAllAsync: mockGetAllAsync,
  runAsync: mockRunAsync,
  withTransactionAsync: mockWithTransactionAsync,
  closeAsync: mockCloseAsync,
}));
const mockGetItemAsync = jest.fn<(clave: string) => Promise<string | null>>();
const mockSetItemAsync = jest.fn<(clave: string, valor: string) => Promise<void>>();
const mockGetRandomBytesAsync = jest.fn(async (_bytes: number) => new Uint8Array(32).fill(7));
const mockObtenerPerfilSeguro = jest.fn(async () => ({
  tipo: 'perfil' as const,
  perfil: { id: USUARIO_ID, correo: 'cuenta@example.test' },
}));
const mockObtenerDispositivoIdLogin = jest.fn(async (_correo: string) => 'dispositivo-sintetico');

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: mockOpenDatabaseAsync }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: mockGetItemAsync,
  setItemAsync: mockSetItemAsync,
}));
jest.mock('expo-crypto', () => ({ getRandomBytesAsync: mockGetRandomBytesAsync }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: mockObtenerPerfilSeguro }));
jest.mock('@/services/dispositivo.service', () => ({
  obtenerDispositivoIdLogin: mockObtenerDispositivoIdLogin,
}));

type ModuloBaseDatos = typeof import('@/db/baseDatos');

// La conexion se memoriza a nivel de modulo; cada caso recarga el modulo.
function cargarModulo(): ModuloBaseDatos {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@/db/baseDatos') as ModuloBaseDatos;
}

describe('RF-09 CA4/RNF-06 — base local cifrada', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    mockGetItemAsync.mockResolvedValue(CLAVE_HEX);
    mockGetFirstAsync.mockResolvedValue({ cipher_version: '4.6.1 community' });
  });

  test('RNF-06: aplica PRAGMA key antes de leer el esquema', async () => {
    const { obtenerBaseDatosLocal } = cargarModulo();

    await obtenerBaseDatosLocal();

    expect(mockOpenDatabaseAsync).toHaveBeenCalledWith(`clearcuent-${USUARIO_ID}.db`);
    expect(mockExecAsync.mock.calls[0]?.[0]).toContain(`PRAGMA key = "x'${CLAVE_HEX}'"`);
    expect(mockGetFirstAsync).toHaveBeenCalledWith('PRAGMA cipher_version');
    expect(mockExecAsync.mock.calls[1]?.[0]).toContain('CREATE TABLE IF NOT EXISTS clientes');
    expect(mockGetRandomBytesAsync).not.toHaveBeenCalled();
  });

  test('RNF-06: genera y guarda una clave nueva cuando la cuenta no tiene una', async () => {
    mockGetItemAsync.mockResolvedValue(null);
    const { obtenerBaseDatosLocal } = cargarModulo();

    await obtenerBaseDatosLocal();

    expect(mockSetItemAsync).toHaveBeenCalledWith(`db.clave.${USUARIO_ID}`, '07070707'.repeat(8));
    expect(mockExecAsync.mock.calls[0]?.[0]).toContain('PRAGMA key');
  });

  test('RNF-06: un build sin SQLCipher falla con un código reconocible y cierra la conexión', async () => {
    mockGetFirstAsync.mockResolvedValue(null);
    const { obtenerBaseDatosLocal } = cargarModulo();

    await expect(obtenerBaseDatosLocal()).rejects.toThrow('sqlcipher_no_disponible');
    expect(mockCloseAsync).toHaveBeenCalledTimes(1);
    expect(mockExecAsync).toHaveBeenCalledTimes(1);
  });

  test('RNF-06: el fallo no queda cacheado y el siguiente intento reabre la base', async () => {
    mockGetFirstAsync.mockResolvedValueOnce(null);
    const { obtenerBaseDatosLocal } = cargarModulo();

    await expect(obtenerBaseDatosLocal()).rejects.toThrow('sqlcipher_no_disponible');
    await obtenerBaseDatosLocal();

    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(2);
  });

  test('D-12: una base plana o con otra clave se informa sin borrarla', async () => {
    mockExecAsync
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('file is not a database'));
    const { obtenerBaseDatosLocal } = cargarModulo();

    await expect(obtenerBaseDatosLocal()).rejects.toThrow('base_local_incompatible');
    expect(mockCloseAsync).toHaveBeenCalledTimes(1);
  });

  test('RNF-06: serializa transacciones concurrentes y libera el turno tras un fallo', async () => {
    const { conTransaccionLocal } = cargarModulo();
    const orden: string[] = [];
    let activas = 0;
    let maximo = 0;
    let liberarPrimera!: () => void;
    const bloqueo = new Promise<void>((resolver) => {
      liberarPrimera = resolver;
    });

    const primera = conTransaccionLocal(async () => {
      activas += 1;
      maximo = Math.max(maximo, activas);
      orden.push('primera');
      await bloqueo;
      activas -= 1;
    });
    const segunda = conTransaccionLocal(async () => {
      activas += 1;
      maximo = Math.max(maximo, activas);
      orden.push('segunda');
      activas -= 1;
    });
    await new Promise((resolver) => setTimeout(resolver, 0));

    expect(orden).toEqual(['primera']);
    liberarPrimera();
    await Promise.all([primera, segunda]);
    expect(orden).toEqual(['primera', 'segunda']);
    expect(maximo).toBe(1);

    await expect(
      conTransaccionLocal(async () => {
        throw new Error('fallo_sintetico');
      }),
    ).rejects.toThrow('fallo_sintetico');
    await expect(conTransaccionLocal(async () => 'siguiente')).resolves.toBe('siguiente');
  });
});
