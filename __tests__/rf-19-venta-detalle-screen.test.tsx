import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import type { VentaDetalle } from '@/db/ventas.repository';
import { VentaDetalleScreen } from '@/features/ventas/components/VentaDetalleScreen';
import { useVentaDetalleViewModel } from '@/features/ventas/hooks/useVentaDetalleViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/features/ventas/hooks/useVentaDetalleViewModel', () => ({
  useVentaDetalleViewModel: jest.fn(),
}));

const usarVm = useVentaDetalleViewModel as jest.MockedFunction<typeof useVentaDetalleViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;
const back = router.back as jest.MockedFunction<typeof router.back>;
const ID = '11111111-1111-4111-8111-111111111111';

const CONTADO: VentaDetalle = {
  id: ID,
  clienteId: '22222222-2222-4222-8222-222222222222',
  clienteNombre: 'Ana Cliente',
  modalidad: 'contado',
  fecha: '2026-12-04',
  total: 1000,
  estado: 'pagada',
  motivoAnulacion: null,
  revisar: false,
  codigoComprobante: '000123',
  codigoProvisional: null,
  estadoSync: 'sincronizado',
  numeroCuotas: null,
  frecuencia: null,
  items: [{ id: 'i1', concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  cuotas: [],
  pagos: [
    { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'efectivo', referencia: null, tipo: 'contado', estadoSync: 'sincronizado' },
  ],
  pagado: 1000,
  saldo: 0,
  motivoSync: null,
};

const CREDITO: VentaDetalle = {
  ...CONTADO,
  modalidad: 'credito',
  estado: 'abonada',
  codigoComprobante: null,
  codigoProvisional: 'P-000007',
  numeroCuotas: 2,
  frecuencia: 'mensual',
  total: 5000,
  items: [{ id: 'i1', concepto: 'Producto', cantidad: 1, precioUnitario: 5000 }],
  cuotas: [
    { id: 'q1', numero: 1, fechaVencimiento: '2026-12-10', monto: 2500, montoPagado: 2500, estado: 'pagada' },
    { id: 'q2', numero: 2, fechaVencimiento: '2027-01-10', monto: 2500, montoPagado: 0, estado: 'pendiente' },
  ],
  pagos: [
    { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'transferencia', referencia: 'REF-1', tipo: 'pago_inicial', estadoSync: 'pendiente' },
  ],
  pagado: 1000,
  saldo: 4000,
};

const vm = (cambios: Record<string, unknown> = {}) =>
  ({
    detalle: null,
    cargando: false,
    error: false,
    noEncontrado: false,
    online: true,
    cargar: jest.fn(),
    ...cambios,
  }) as unknown as ReturnType<typeof useVentaDetalleViewModel>;

describe('RF-19 CA3 — pantalla de detalle de venta (VTA-09)', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  test('RF-19 CA3: muestra la carga mientras no hay detalle', async () => {
    usarVm.mockReturnValue(vm({ cargando: true }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    expect(vista.getByText('Cargando detalle de venta')).toBeOnTheScreen();
  });

  test('RF-19 CA3: un error muestra reintentar y volver', async () => {
    const estado = vm({ error: true });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);

    expect(vista.getByText('No pudimos cargar el detalle.')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    });
    expect(estado.cargar).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver' }));
    });
    expect(back).toHaveBeenCalledTimes(1);
  });

  test('RF-19 CA3: una venta inexistente muestra su vacío', async () => {
    usarVm.mockReturnValue(vm({ noEncontrado: true, cargando: false }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    expect(vista.getByText('No encontramos esta venta')).toBeOnTheScreen();
    fireEvent.press(vista.getByText('Volver'));
    expect(back).toHaveBeenCalledTimes(1);
  });

  test('RF-16/RF-19: contado muestra datos, ítems, pago y saldo sin cuotas ni acciones de abono', async () => {
    usarVm.mockReturnValue(vm({ detalle: CONTADO }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);

    expect(vista.getByText('Detalle de venta')).toBeOnTheScreen();
    expect(vista.getByText('000123')).toBeOnTheScreen();
    expect(vista.getByText('Ana Cliente')).toBeOnTheScreen();
    expect(vista.getByText('Sincronizado')).toBeOnTheScreen();
    expect(vista.getAllByText('Al contado').length).toBeGreaterThan(0);
    expect(vista.getAllByText('Pagada').length).toBeGreaterThan(0);
    expect(vista.getAllByText('04/12/2026').length).toBeGreaterThan(0);

    await fireEvent.press(vista.getByRole('button', { name: 'Ítems' }));
    expect(vista.getByText('Producto')).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('button', { name: 'Pagos y saldo' }));
    expect(vista.getByText('Pago al contado')).toBeOnTheScreen();
    expect(vista.getByText(/Efectivo/)).toBeOnTheScreen();

    // Sin sección de cuotas ni acciones de abono en contado.
    expect(vista.queryByRole('button', { name: 'Cuotas' })).toBeNull();
    expect(vista.queryByRole('button', { name: 'Registrar abono' })).toBeNull();
    expect(vista.queryByRole('button', { name: 'Ver abonos' })).toBeNull();
  });

  test('RF-17/RF-19: crédito muestra cuotas, frecuencia, vencimientos y acciones de abono', async () => {
    usarVm.mockReturnValue(vm({ detalle: CREDITO }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);

    expect(vista.getAllByText('A crédito').length).toBeGreaterThan(0);
    await fireEvent.press(vista.getByRole('button', { name: 'Cuotas' }));
    expect(vista.getByText('Número de cuotas')).toBeOnTheScreen();
    expect(vista.getAllByText('2').length).toBeGreaterThan(0);
    expect(vista.getByText('Frecuencia')).toBeOnTheScreen();
    expect(vista.getByText('Mensual')).toBeOnTheScreen();
    expect(vista.getByText(/10\/12\/2026/)).toBeOnTheScreen();
    expect(vista.getByText(/10\/01\/2027/)).toBeOnTheScreen();
    expect(vista.getByText('Pagada')).toBeOnTheScreen();
    expect(vista.getByText('Pendiente')).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('button', { name: 'Pagos y saldo' }));
    expect(vista.getByText('Pago inicial')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Registrar abono' }));
    });
    expect(push).toHaveBeenCalledWith(`/abonos/${ID}/registrar`);
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Ver abonos' }));
    });
    expect(push).toHaveBeenCalledWith(`/abonos/${ID}`);
  });

  test.each([
    ['definitivo', '000123', null, '000123'],
    ['provisional', null, 'P-000007', 'P-000007'],
    ['sin código', null, null, 'Sin código'],
  ])('RF-53/RF-19: código %s se muestra correctamente', async (_caso, definitivo, provisional, esperado) => {
    usarVm.mockReturnValue(
      vm({ detalle: { ...CONTADO, codigoComprobante: definitivo, codigoProvisional: provisional } }),
    );
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    expect(vista.getByText(new RegExp(esperado))).toBeOnTheScreen();
    if (provisional) expect(vista.getByText(/provisional/)).toBeOnTheScreen();
    if (!provisional) expect(vista.queryByText(/provisional/)).toBeNull();
  });

  test('RF-50: sin conexión muestra el aviso de datos locales', async () => {
    usarVm.mockReturnValue(vm({ detalle: CONTADO, online: false }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    expect(vista.getByText('Sin conexión · datos guardados en el dispositivo')).toBeOnTheScreen();
  });

  test('RF-21/RF-50: muestra motivo de anulación y motivo de error de sync', async () => {
    usarVm.mockReturnValue(
      vm({
        detalle: {
          ...CONTADO,
          estado: 'anulada',
          motivoAnulacion: 'Error de captura',
          estadoSync: 'error',
          motivoSync: 'datos_invalidos',
        },
      }),
    );
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);

    expect(vista.getByText('Motivo de anulación')).toBeOnTheScreen();
    expect(vista.getByText('Error de captura')).toBeOnTheScreen();
    expect(vista.getByText('No se pudo sincronizar')).toBeOnTheScreen();
    expect(vista.getByText('datos_invalidos')).toBeOnTheScreen();
  });

  test('RF-19 CA3: volver usa el historial para conservar los filtros', async () => {
    usarVm.mockReturnValue(vm({ detalle: CONTADO }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver a ventas' }));
    });
    expect(back).toHaveBeenCalledTimes(1);
  });

  test('RF-20 CA1: «Ver comprobante» abre el comprobante de la venta', async () => {
    usarVm.mockReturnValue(vm({ detalle: CONTADO }));
    const vista = await render(<VentaDetalleScreen ventaId={ID} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Pagos y saldo' }));
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Ver comprobante' }));
    });
    expect(push).toHaveBeenCalledWith(`/ventas/${ID}/comprobante` as never);
  });
});
