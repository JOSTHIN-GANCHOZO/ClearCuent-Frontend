import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const UUID_GENERADO = '11111111-1111-4111-8111-111111111111';
const UUID_ALMACENADO = '22222222-2222-4222-8222-222222222222';
const UUID_OTRA_CUENTA = '33333333-3333-4333-8333-333333333333';

const mockAlmacen = new Map<string, string>();
const mockRandomUUID = jest.fn((): string => UUID_GENERADO);
const mockDigestString = jest.fn(async (_algoritmo: string, valor: string): Promise<string> =>
  valor === 'primera@example.test' ? 'hash-primera' : 'hash-segunda',
);
const mockGetItem = jest.fn(async (clave: string): Promise<string | null> =>
  mockAlmacen.get(clave) ?? null,
);
const mockSetItem = jest.fn(async (clave: string, valor: string): Promise<void> => {
  mockAlmacen.set(clave, valor);
});

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: (algoritmo: string, valor: string) => mockDigestString(algoritmo, valor),
  randomUUID: () => mockRandomUUID(),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: (clave: string) => mockGetItem(clave),
  setItemAsync: (clave: string, valor: string) => mockSetItem(clave, valor),
}));

type ServicioDispositivo = typeof import('@/services/dispositivo.service');

// El servicio memoriza la promesa a nivel de modulo: se recarga el modulo en cada caso.
// require() es necesario porque este Jest no habilita --experimental-vm-modules.
function cargarServicio(): ServicioDispositivo {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@/services/dispositivo.service') as ServicioDispositivo;
}

describe('dispositivo.service — identidad de la instalacion', () => {
  beforeEach(() => {
    mockAlmacen.clear();
    mockDigestString.mockClear();
    mockGetItem.mockClear();
    mockRandomUUID.mockClear();
    mockSetItem.mockClear();
    jest.resetModules();
  });

  test('RF-07 CA1: genera un UUID unico y lo reutiliza en llamadas posteriores', async () => {
    const { obtenerDispositivoId } = cargarServicio();

    const primero = await obtenerDispositivoId();
    const segundo = await obtenerDispositivoId();

    expect(primero).toBe(UUID_GENERADO);
    expect(segundo).toBe(UUID_GENERADO);
    expect(mockRandomUUID).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith('dispositivoId', UUID_GENERADO);
  });

  test('RF-07 CA1: solicitudes concurrentes comparten un solo UUID', async () => {
    const { obtenerDispositivoId } = cargarServicio();

    const ids = await Promise.all([
      obtenerDispositivoId(),
      obtenerDispositivoId(),
      obtenerDispositivoId(),
    ]);

    expect(ids).toEqual([UUID_GENERADO, UUID_GENERADO, UUID_GENERADO]);
    expect(mockRandomUUID).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  test('RF-07 CA1: reutiliza un UUID valido ya almacenado sin generar otro', async () => {
    mockAlmacen.set('dispositivoId', UUID_ALMACENADO);
    const { obtenerDispositivoId } = cargarServicio();

    const id = await obtenerDispositivoId();

    expect(id).toBe(UUID_ALMACENADO);
    expect(mockRandomUUID).not.toHaveBeenCalled();
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  test('RF-07 CA1: rechaza un identificador local corrupto sin inventar otro', async () => {
    mockAlmacen.set('dispositivoId', 'identificador-no-uuid');
    const { obtenerDispositivoId } = cargarServicio();

    await expect(obtenerDispositivoId()).rejects.toThrow('identificador_dispositivo_invalido');
    await expect(obtenerDispositivoId()).rejects.toThrow('identificador_dispositivo_invalido');

    expect(mockRandomUUID).not.toHaveBeenCalled();
    expect(mockGetItem).toHaveBeenCalledTimes(2);
  });

  test('RF-01 CA1: genera UUID distinto por cuenta y reutiliza cada vinculacion guardada', async () => {
    mockRandomUUID.mockReturnValueOnce(UUID_GENERADO).mockReturnValueOnce(UUID_OTRA_CUENTA);
    const { guardarDispositivoIdCuenta, obtenerDispositivoIdRegistro } = cargarServicio();

    const primera = await obtenerDispositivoIdRegistro(' Primera@Example.Test ');
    await guardarDispositivoIdCuenta('primera@example.test', primera);
    const primeraReutilizada = await obtenerDispositivoIdRegistro('PRIMERA@example.test');
    const segunda = await obtenerDispositivoIdRegistro('segunda@example.test');
    await guardarDispositivoIdCuenta('segunda@example.test', segunda);
    const segundaReutilizada = await obtenerDispositivoIdRegistro(' SEGUNDA@EXAMPLE.TEST ');

    expect(primera).toBe(UUID_GENERADO);
    expect(primeraReutilizada).toBe(UUID_GENERADO);
    expect(segunda).toBe(UUID_OTRA_CUENTA);
    expect(segundaReutilizada).toBe(UUID_OTRA_CUENTA);
    expect(primera).not.toBe(segunda);
    expect(mockAlmacen.get('dispositivoId.cuenta.hash-primera')).toBe(UUID_GENERADO);
    expect(mockAlmacen.get('dispositivoId.cuenta.hash-segunda')).toBe(UUID_OTRA_CUENTA);
  });

  test('RF-02 CA2: un login fallido no consume el legado y el siguiente correo cambia tras reclamarlo', async () => {
    mockAlmacen.set('dispositivoId', UUID_ALMACENADO);
    const { guardarDispositivoIdCuenta, obtenerDispositivoIdLogin } = cargarServicio();

    const intentoFallido = await obtenerDispositivoIdLogin('primera@example.test');
    expect(intentoFallido).toBe(UUID_ALMACENADO);
    expect(mockAlmacen.get('dispositivoId.legadoReclamado')).toBeUndefined();

    const legadoReintentado = await obtenerDispositivoIdLogin(' PRIMERA@EXAMPLE.TEST ');
    expect(legadoReintentado).toBe(UUID_ALMACENADO);
    expect(mockAlmacen.get('dispositivoId.legadoReclamado')).toBeUndefined();

    await guardarDispositivoIdCuenta('primera@example.test', legadoReintentado);
    expect(mockAlmacen.get('dispositivoId.legadoReclamado')).toBe('1');

    mockRandomUUID.mockReturnValueOnce(UUID_OTRA_CUENTA);
    const segundaCuenta = await obtenerDispositivoIdLogin('segunda@example.test');

    expect(segundaCuenta).toBe(UUID_OTRA_CUENTA);
    expect(segundaCuenta).not.toBe(UUID_ALMACENADO);
    expect(mockAlmacen.get('dispositivoId.cuenta.hash-primera')).toBe(UUID_ALMACENADO);
  });

  test('RF-02 CA4: migra un vínculo legado existente y reserva un UUID nuevo para otra cuenta', async () => {
    mockAlmacen.set('dispositivoId', UUID_ALMACENADO);
    mockAlmacen.set('dispositivoId.cuenta.hash-primera', UUID_ALMACENADO);
    mockRandomUUID.mockReturnValueOnce(UUID_OTRA_CUENTA);
    const { obtenerDispositivoIdLogin } = cargarServicio();

    const vinculada = await obtenerDispositivoIdLogin(' Primera@Example.Test ');
    const adicional = await obtenerDispositivoIdLogin('segunda@example.test');

    expect(vinculada).toBe(UUID_ALMACENADO);
    expect(mockAlmacen.get('dispositivoId.legadoReclamado')).toBe('1');
    expect(adicional).toBe(UUID_OTRA_CUENTA);
    expect(adicional).not.toBe(vinculada);
  });
});
