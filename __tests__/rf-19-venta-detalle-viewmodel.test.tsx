import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { VentaDetalle } from '@/db/ventas.repository';
import { obtenerVenta } from '@/db/ventas.repository';
import { useVentaDetalleViewModel } from '@/features/ventas/hooks/useVentaDetalleViewModel';
import { observarConexion } from '@/services/conexion.service';
import { useFocusEffect } from 'expo-router';

jest.mock('@/db/ventas.repository', () => ({ obtenerVenta: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({ observarConexion: jest.fn() }));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const obtener = obtenerVenta as jest.MockedFunction<typeof obtenerVenta>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;
const focus = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;

const detalle = (cambios: Partial<VentaDetalle> = {}): VentaDetalle => ({
  id: ID,
  clienteId: null,
  clienteNombre: 'Ana Cliente',
  modalidad: 'contado',
  fecha: '2026-12-04',
  total: 1000,
  estado: 'pagada',
  motivoAnulacion: null,
  revisar: false,
  codigoComprobante: null,
  codigoProvisional: 'P-000001',
  estadoSync: 'sincronizado',
  numeroCuotas: null,
  frecuencia: null,
  items: [],
  cuotas: [],
  pagos: [],
  pagado: 1000,
  saldo: 0,
  motivoSync: null,
  ...cambios,
});

async function montar() {
  const vista = await renderHook(() => useVentaDetalleViewModel(ID));
  await act(async () => {
    await vista.result.current.cargar();
  });
  return vista;
}

async function dispararFoco() {
  const callback = (focus.mock.calls.at(-1) as unknown[])[0] as () => void;
  await act(async () => {
    callback();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('RF-19 CA3/RF-49 — ViewModel de detalle de venta (VTA-09)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    observar.mockReturnValue(() => undefined);
  });

  afterEach(async () => cleanup());

  test('RF-19 CA3: carga el detalle local y apaga la carga', async () => {
    obtener.mockResolvedValue(detalle());
    const vista = await montar();

    expect(obtener).toHaveBeenCalledWith(ID);
    expect(vista.result.current.detalle).toEqual(detalle());
    expect(vista.result.current.cargando).toBe(false);
    expect(vista.result.current.noEncontrado).toBe(false);
    expect(vista.result.current.error).toBe(false);
  });

  test('RF-19 CA3: una venta inexistente marca noEncontrado', async () => {
    obtener.mockResolvedValue(null);
    const vista = await montar();

    expect(vista.result.current.detalle).toBeNull();
    expect(vista.result.current.noEncontrado).toBe(true);
    expect(vista.result.current.error).toBe(false);
  });

  test('RF-19 CA3: un fallo de lectura marca error y apaga la carga', async () => {
    obtener.mockRejectedValueOnce(new Error('sqlite'));
    const vista = await montar();

    expect(vista.result.current.error).toBe(true);
    expect(vista.result.current.detalle).toBeNull();
    expect(vista.result.current.cargando).toBe(false);
  });

  test('RF-19/RF-49: recarga al recuperar el foco para reflejar abonos o sync', async () => {
    obtener
      .mockResolvedValueOnce(detalle({ estado: 'pendiente', pagado: 0, saldo: 1000 }))
      .mockResolvedValue(detalle({ estado: 'pagada', pagado: 1000, saldo: 0 }));
    const vista = await montar();
    expect(vista.result.current.detalle!.saldo).toBe(1000);

    await dispararFoco();

    expect(focus).toHaveBeenCalled();
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(vista.result.current.detalle!.estado).toBe('pagada');
    expect(vista.result.current.detalle!.saldo).toBe(0);
  });

  test('RF-49/RF-50: refleja los cambios de conectividad en online', async () => {
    obtener.mockResolvedValue(detalle());
    const vista = await montar();
    const aviso = observar.mock.calls[0]![0] as (estado: string) => void;

    expect(vista.result.current.online).toBe(true);
    await act(() => aviso('desconectado'));
    expect(vista.result.current.online).toBe(false);
    await act(() => aviso('conectado'));
    expect(vista.result.current.online).toBe(true);
  });

  test('RF-19 CA3: cargar de nuevo limpia un error previo', async () => {
    obtener.mockRejectedValueOnce(new Error('sqlite')).mockResolvedValue(detalle());
    const vista = await montar();
    expect(vista.result.current.error).toBe(true);

    await act(async () => {
      await vista.result.current.cargar();
    });
    expect(vista.result.current.error).toBe(false);
    expect(vista.result.current.detalle).toEqual(detalle());
  });
});
