import { beforeEach, describe, expect, jest, test } from '@jest/globals';

type Estado = { isConnected?: boolean; isInternetReachable?: boolean; type: string };
const mockAddNetworkStateListener = jest.fn<(cb: (estado: Estado) => void) => { remove(): void }>();
const mockGetNetworkStateAsync = jest.fn<() => Promise<Estado>>();
jest.mock('expo-network', () => ({ NetworkStateType: { NONE: 'NONE', WIFI: 'WIFI' }, addNetworkStateListener: mockAddNetworkStateListener, getNetworkStateAsync: mockGetNetworkStateAsync }));

const { hayConexion, observarConexion } = require('@/services/conexion.service') as typeof import('@/services/conexion.service');

describe('RF-49/RF-50 — servicio único de conectividad', () => {
  beforeEach(() => { jest.clearAllMocks(); });
  test('RF-50 CA1: comparte un listener y publica conectado/desconectado/desconocido reactivamente', async () => {
    let nativa: (estado: Estado) => void = () => undefined;
    const remove = jest.fn(); mockAddNetworkStateListener.mockImplementation((cb) => { nativa = cb; return { remove }; });
    mockGetNetworkStateAsync.mockResolvedValue({ isConnected: undefined, type: 'WIFI' });
    const a = jest.fn(); const b = jest.fn();
    const quitarA = observarConexion(a); const quitarB = observarConexion(b); await Promise.resolve(); await Promise.resolve();
    expect(mockAddNetworkStateListener).toHaveBeenCalledTimes(1); expect(a).toHaveBeenCalledWith('desconocido');
    nativa({ isConnected: true, type: 'WIFI' }); nativa({ isConnected: false, type: 'NONE' });
    expect(b).toHaveBeenCalledWith('conectado'); expect(b).toHaveBeenCalledWith('desconectado');
    quitarA(); expect(remove).not.toHaveBeenCalled(); quitarB(); expect(remove).toHaveBeenCalledTimes(1);
  });
  test('RF-49: isInternetReachable false no bloquea el intento; el transporte decide', async () => {
    mockGetNetworkStateAsync.mockResolvedValue({
      isConnected: true,
      isInternetReachable: false,
      type: 'WIFI',
    });
    await expect(hayConexion()).resolves.toBe(true);
  });
  test('RF-49 CA1: UNKNOWN permite intento y el transporte conserva la decisión final', async () => {
    mockGetNetworkStateAsync.mockResolvedValue({ isConnected: undefined, type: 'WIFI' });
    await expect(hayConexion()).resolves.toBe(true);
    mockGetNetworkStateAsync.mockRejectedValueOnce(new Error('transporte'));
    await expect(hayConexion()).resolves.toBe(true);
  });
});
