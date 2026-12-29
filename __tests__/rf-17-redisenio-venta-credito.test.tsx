import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { crearVentaCreditoLocal } from '@/db/ventas.repository';
import { esHoyEnZona, formatearFechaCorta } from '@/shared/fechas';

jest.mock('@/db/clientes.repository', () => ({
  listarClientes: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([
    { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ana Pérez', telefono: '0991112222' },
  ]),
}));
jest.mock('@/db/ventas.repository', () => ({
  crearVentaCreditoLocal: jest.fn(),
}));
jest.mock('@/services/conexion.service', () => ({
  hayConexion: jest.fn<() => Promise<boolean>>().mockResolvedValue(false),
  observarConexion: jest.fn(() => () => undefined),
}));
jest.mock('@/services/sesion.service', () => ({
  obtenerPerfilSeguro: jest.fn<() => Promise<unknown>>().mockResolvedValue({
    zonaHoraria: 'America/Guayaquil',
  }),
}));
jest.mock('@/sync/coordinadorSync.service', () => ({
  sincronizarCuentaEnSegundoPlano: jest.fn(() => Promise.resolve()),
}));

const crearVentaMock = crearVentaCreditoLocal as jest.MockedFunction<typeof crearVentaCreditoLocal>;

describe('Regresión rediseño Venta a Crédito (Sección 7)', () => {
  afterEach(async () => {
    jest.clearAllMocks();
    await cleanup();
  });

  test('Caso 1 y 2: dos «colonia» con IDs distintos ($2,50 y $3,50), subir a 2 uds y volver a 1', async () => {
    const { result } = await renderHook(() =>
      useVentaCreditoViewModel('11111111-1111-4111-8111-111111111111'),
    );

    await act(() => {
      result.current.agregarItem({
        productoId: 'aaaa1111-1111-4111-8111-111111111111',
        concepto: 'Colonia',
        cantidad: 1,
        precioUnitario: 250,
      });
      result.current.agregarItem({
        productoId: 'bbbb2222-2222-4222-8222-222222222222',
        concepto: 'Colonia',
        cantidad: 1,
        precioUnitario: 350,
      });
    });

    expect(result.current.items).toHaveLength(2);
    expect(result.current.items[0].lineaId).not.toBe(result.current.items[1].lineaId);
    expect(result.current.total).toBe(600);

    await act(() => result.current.actualizarItem(0, { cantidad: 2 }));
    expect(result.current.total).toBe(850);

    await act(() => result.current.actualizarItem(0, { cantidad: 1 }));
    expect(result.current.total).toBe(600);
  });

  test('Caso 4: fechas legibles «28 ene 2027» sin desplazamientos y «Hoy» solo si corresponde', () => {
    expect(formatearFechaCorta('2027-01-28')).toBe('28 ene 2027');
    expect(esHoyEnZona('2027-01-28', 'America/Guayaquil', new Date('2026-12-28T15:00:00Z'))).toBe(false);
    expect(esHoyEnZona('2026-12-28', 'America/Guayaquil', new Date('2026-12-28T15:00:00Z'))).toBe(true);
  });

  test('Caso 5: $6,00 con inicial $1,00 y 3 cuotas -> saldo $5,00 y suma exacta de cuotas', async () => {
    const { result } = await renderHook(() =>
      useVentaCreditoViewModel('11111111-1111-4111-8111-111111111111'),
    );

    await act(() => {
      result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 600 }]);
      result.current.activarPagoInicial(true);
      result.current.setPagoInicial(100);
      result.current.setMetodoPago('efectivo');
      result.current.setNumeroCuotas(3);
      result.current.setFechaPrimeraCuota('2027-01-28');
    });

    expect(result.current.validacion.success).toBe(true);
    const sumaCuotas = result.current.cronograma.reduce((acc, c) => acc + c.monto, 0);
    expect(sumaCuotas).toBe(500);
    expect(result.current.cronograma.map((c) => c.monto)).toEqual([166, 166, 168]);
  });

  test('Caso 6: cambiar de transferencia a efectivo o desactivar pago inicial limpia datos ocultos', async () => {
    const { result } = await renderHook(() =>
      useVentaCreditoViewModel('11111111-1111-4111-8111-111111111111'),
    );

    await act(() => {
      result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 600 }]);
      result.current.activarPagoInicial(true);
      result.current.setPagoInicial(100);
      result.current.setMetodoPago('transferencia');
      result.current.setReferencia('REF-999');
      result.current.setComprobanteUri('file://comprobante.jpg');
    });

    await act(() => result.current.setMetodoPago('efectivo'));
    expect(result.current.referencia).toBe('');
    expect(result.current.comprobanteUri).toBeNull();

    await act(() => result.current.activarPagoInicial(false));
    expect(result.current.pagoInicial).toBe(0);
    expect(result.current.metodoPago).toBeUndefined();
    expect(result.current.validacion.success).toBe(true);
    if (result.current.validacion.success) {
      expect(result.current.validacion.data.pagoInicial).toBe(0);
      expect(result.current.validacion.data.metodoPago).toBeUndefined();
      expect(result.current.validacion.data.referencia).toBeUndefined();
    }
  });

  test('Caso 7: editar desde Revisión -> cancelar restaura; reducir total por debajo del pago inicial exige corregir', async () => {
    const { result } = await renderHook(() =>
      useVentaCreditoViewModel('11111111-1111-4111-8111-111111111111'),
    );

    await act(() => {
      result.current.setPaso(4);
      result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 600 }]);
      result.current.activarPagoInicial(true);
      result.current.setPagoInicial(400);
      result.current.setMetodoPago('efectivo');
    });

    await act(() => result.current.iniciarEdicionDesdeRevision(2));
    await act(() => result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 300 }]));
    await act(() => result.current.cancelarEdicionDesdeRevision());

    expect(result.current.total).toBe(600);
    expect(result.current.paso).toBe(4);

    await act(() => result.current.iniciarEdicionDesdeRevision(2));
    await act(() => result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 300 }]));
    let guardado = true;
    await act(() => {
      guardado = result.current.guardarEdicionDesdeRevision();
    });

    expect(guardado).toBe(false);
    expect(result.current.paso).toBe(3);
    expect(result.current.pagoInicial).toBe(400);
    expect(result.current.avisoRevision).toBeTruthy();
  });

  test('Caso 10: doble toque rápido en confirmar ejecuta crearVentaCreditoLocal una sola vez', async () => {
    let resolver!: (v: { id: string }) => void;
    crearVentaMock.mockImplementation(
      () =>
        new Promise((res) => {
          resolver = res as (v: { id: string }) => void;
        }) as ReturnType<typeof crearVentaCreditoLocal>,
    );

    const { result } = await renderHook(() =>
      useVentaCreditoViewModel('11111111-1111-4111-8111-111111111111'),
    );

    await act(() => {
      result.current.setItems([{ concepto: 'Colonia', cantidad: 1, precioUnitario: 600 }]);
      result.current.setFechaPrimeraCuota('2027-01-28');
    });

    await act(async () => {
      const p1 = result.current.confirmar();
      const p2 = result.current.confirmar();
      resolver({ id: 'venta-1' });
      await Promise.all([p1, p2]);
    });

    expect(crearVentaMock).toHaveBeenCalledTimes(1);
    expect(result.current.resultado).toBe('exito');
    expect(result.current.ventaRegistrada?.guardadaOffline).toBe(true);
  });
});
