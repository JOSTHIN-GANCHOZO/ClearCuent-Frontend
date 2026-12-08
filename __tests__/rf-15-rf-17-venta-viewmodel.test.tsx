import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { siguienteFechaPago } from '@/features/ventas/utils/cronogramaCuotas';

jest.mock('@/db/clientes.repository', () => ({
  listarClientes: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([]),
}));
jest.mock('@/db/ventas.repository', () => ({ crearVentaCreditoLocal: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({
  hayConexion: jest.fn<() => Promise<boolean>>().mockResolvedValue(false),
  observarConexion: jest.fn(() => () => undefined),
}));
jest.mock('@/sync/coordinadorSync.service', () => ({
  sincronizarCuentaEnSegundoPlano: jest.fn(() => Promise.resolve()),
}));

describe('RF-15/RF-17 — entradas adversas en el ViewModel de venta', () => {
  afterEach(async () => cleanup());

  test.each([
    ['cantidad no segura', [{ concepto: 'Producto', cantidad: Number.MAX_SAFE_INTEGER + 1, precioUnitario: 1 }]],
    ['precio no seguro', [{ concepto: 'Producto', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER + 1 }]],
    ['desborde de multiplicación', [{ concepto: 'Producto', cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER }]],
    ['desborde de suma', [
      { concepto: 'Producto A', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER },
      { concepto: 'Producto B', cantidad: 1, precioUnitario: 1 },
    ]],
  ])('RF-15 CA1/CA3: %s no lanza y deja el formulario inválido', async (_caso, items) => {
    const vista = await renderHook(() => useVentaCreditoViewModel());
    await act(() => vista.result.current.setItems(items));
    expect(vista.result.current.total).toBe(0);
    expect(vista.result.current.validacion.success).toBe(false);
    expect(vista.result.current.cronograma).toEqual([]);
  });

  test('RF-17 CA3: una fecha calendario imposible no lanza y no calcula cronograma', async () => {
    const vista = await renderHook(() => useVentaCreditoViewModel());
    await act(() => vista.result.current.setFechaPrimeraCuota('2026-02-30'));
    expect(vista.result.current.validacion.success).toBe(false);
    expect(vista.result.current.cronograma).toEqual([]);
  });

  test('RF-17 CA3: elegir frecuencia recalcula la primera cuota desde hoy', async () => {
    const hoy = new Date();
    const vista = await renderHook(() => useVentaCreditoViewModel());

    expect(vista.result.current.fechaPrimeraCuota).toBe(siguienteFechaPago('mensual', hoy));

    await act(() => vista.result.current.setFrecuencia('semanal'));
    expect(vista.result.current.fechaPrimeraCuota).toBe(siguienteFechaPago('semanal', hoy));

    await act(() => vista.result.current.setFrecuencia('quincenal'));
    expect(vista.result.current.fechaPrimeraCuota).toBe(siguienteFechaPago('quincenal', hoy));

    await act(() => vista.result.current.setFrecuencia('mensual'));
    expect(vista.result.current.fechaPrimeraCuota).toBe(siguienteFechaPago('mensual', hoy));
  });
});
