import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerCredito } from '@/db/abonos.repository';
import { consumirAbonoRegistrado } from '@/features/abonos/estadoAbono';
import { useAbonoViewModel } from '@/features/abonos/hooks/useAbonosViewModel';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { useFocusEffect } from 'expo-router';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/abonos.repository', () => ({
  listarCreditos: jest.fn(),
  obtenerCredito: jest.fn(),
}));
jest.mock('@/features/abonos/estadoAbono', () => ({ consumirAbonoRegistrado: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({
  esErrorSinConexion: jest.fn(),
  observarConexion: jest.fn(),
}));
jest.mock('@/sync/coordinadorSync.service', () => ({ sincronizarCuenta: jest.fn() }));

const obtener = obtenerCredito as jest.MockedFunction<typeof obtenerCredito>;
const sincronizar = sincronizarCuenta as jest.MockedFunction<typeof sincronizarCuenta>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;
const sinConexion = esErrorSinConexion as jest.MockedFunction<typeof esErrorSinConexion>;
const consumir = consumirAbonoRegistrado as jest.MockedFunction<typeof consumirAbonoRegistrado>;
const focus = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;

const flush = async () => {
  for (let indice = 0; indice < 8; indice += 1) await Promise.resolve();
};

describe('RF-49 CA4 — sincronización del detalle del crédito', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtener.mockResolvedValue(null);
    observar.mockReturnValue(() => undefined);
    sinConexion.mockReturnValue(false);
    consumir.mockReturnValue(false);
    focus.mockImplementation(() => undefined);
    sincronizar.mockResolvedValue({ estado: 'ok', envio: 'sinPendientes', descarga: 'completa' });
  });

  afterEach(async () => {
    await cleanup();
  });

  test('RF-49 CA1: el detalle sincroniza con el coordinador único `sincronizarCuenta`', async () => {
    const vista = await renderHook(() => useAbonoViewModel('v1'));

    await act(async () => {
      await vista.result.current.sincronizar();
      await flush();
    });

    expect(sincronizar).toHaveBeenCalledTimes(1);
  });

  test('RF-50 CA1: un resultado sinConexion apaga `online`', async () => {
    sincronizar.mockResolvedValue({
      estado: 'sinConexion',
      envio: 'sinPendientes',
      descarga: 'fallida',
    });
    const vista = await renderHook(() => useAbonoViewModel('v1'));

    expect(vista.result.current.online).toBe(true);
    await act(async () => {
      await vista.result.current.sincronizar();
      await flush();
    });

    expect(vista.result.current.online).toBe(false);
  });

  test.each(['limite', 'error'] as const)(
    'RF-49 CA4: un resultado %s marca `errorSync`',
    async (estado) => {
      sincronizar.mockResolvedValue({
        estado,
        envio: 'sinPendientes',
        descarga: 'fallida',
      });
      const vista = await renderHook(() => useAbonoViewModel('v1'));

      await act(async () => {
        await vista.result.current.sincronizar();
        await flush();
      });

      expect(vista.result.current.errorSync).toBe(true);
    },
  );
});
