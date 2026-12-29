import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import { VentaCreditoScreen } from '@/features/ventas/components/VentaCreditoScreen';
import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/features/ventas/hooks/useVentaCreditoViewModel', () => ({
  useVentaCreditoViewModel: jest.fn(),
}));

const usarVm = useVentaCreditoViewModel as jest.MockedFunction<typeof useVentaCreditoViewModel>;

const vm = (paso: number, clienteId = '11111111-1111-4111-8111-111111111111') =>
  ({
    paso,
    setPaso: jest.fn(),
    zonaHoraria: 'America/Guayaquil',
    hoyNegocio: '2026-12-28',
    clientes: [{ id: clienteId, nombre: 'Ana Pérez', telefono: '0991112222', estadoSync: 'sincronizado' }],
    cargandoClientes: false,
    errorClientes: false,
    cargarClientes: jest.fn(),
    busqueda: '',
    buscar: jest.fn(),
    clienteId,
    setClienteId: jest.fn(),
    items: [{ lineaId: 'l-1', concepto: 'Colonia', cantidad: 1, precioUnitario: 600 }],
    setItems: jest.fn(),
    actualizarItem: jest.fn(),
    agregarItem: jest.fn(),
    quitarItem: jest.fn(),
    eliminadoReciente: null,
    deshacerEliminacion: jest.fn(),
    limpiarEliminadoReciente: jest.fn(),
    conPagoInicial: false,
    activarPagoInicial: jest.fn(),
    pagoInicial: 0,
    setPagoInicial: jest.fn(),
    metodoPago: undefined,
    setMetodoPago: jest.fn(),
    referencia: '',
    setReferencia: jest.fn(),
    comprobanteUri: null,
    setComprobanteUri: jest.fn(),
    numeroCuotas: 1,
    setNumeroCuotas: jest.fn(),
    frecuencia: 'mensual' as const,
    setFrecuencia: jest.fn(),
    fechaPrimeraCuota: '2027-01-28',
    setFechaPrimeraCuota: jest.fn(),
    total: 600,
    cronograma: [{ numero: 1, fechaVencimiento: '2027-01-28', monto: 600 }],
    validacion: { success: true, data: {} },
    online: false,
    guardando: false,
    resultado: null,
    ventaRegistrada: null,
    confirmar: jest.fn(),
    editandoDesdeRevision: false,
    avisoRevision: null,
    iniciarEdicionDesdeRevision: jest.fn(),
    cancelarEdicionDesdeRevision: jest.fn(),
    guardarEdicionDesdeRevision: jest.fn(),
    tieneCambios: true,
  }) as unknown as ReturnType<typeof useVentaCreditoViewModel>;

describe('RF-15/RF-17 — flujo rediseñado en 4 pasos', () => {
  afterEach(async () => {
    jest.clearAllMocks();
    await cleanup();
  });

  test('RF-17 CA1: cliente obligatorio deshabilita continuar y explica qué falta', async () => {
    usarVm.mockReturnValue(vm(1, ''));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByLabelText('Paso 1 de 4')).toBeOnTheScreen();
    expect(vista.getByText('Selecciona un cliente para continuar.')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Continuar a productos' })).toBeDisabled();
  });

  test.each([
    [2, 'Paso 2 de 4', 'Colonia'],
    [3, 'Paso 3 de 4', 'Plan de cobro'],
    [4, 'Paso 4 de 4', 'Saldo por cobrar'],
  ] as const)('RF-17 CA3/CA6: paso %s muestra su contenido esperado', async (paso, progreso, contenido) => {
    usarVm.mockReturnValue(vm(paso));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByLabelText(progreso)).toBeOnTheScreen();
    expect(vista.getByText(contenido)).toBeOnTheScreen();
  });

  test('RF-17 CA7: diálogo de confirmación delega un único guardado al tocar Registrar venta', async () => {
    const estado = vm(4);
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaCreditoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Confirmar venta a crédito' }));
    });
    expect(vista.getByText('¿Registrar la venta a crédito de Ana Pérez?')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Registrar venta' }));
    });
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
  });

  test('VTA-05: el paso 1 usa SelectorClienteVenta compartido', async () => {
    usarVm.mockReturnValue(vm(1));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByLabelText('Buscar cliente')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Crear cliente' })).toBeOnTheScreen();
  });

  test('RF-17: descartar borrador pide confirmación si hay cambios y permite seguir editando', async () => {
    jest.useFakeTimers();
    usarVm.mockReturnValue(vm(2));
    const vista = await render(<VentaCreditoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Descartar borrador' }));
      jest.advanceTimersByTime(300);
    });
    expect(vista.getByText('¿Descartar esta venta?')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Seguir editando' }));
      jest.advanceTimersByTime(300);
    });
    expect(vista.queryByText('¿Descartar esta venta?')).toBeNull();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Descartar borrador' }));
      jest.advanceTimersByTime(300);
    });
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Sí, descartar' }));
      jest.advanceTimersByTime(300);
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas');
    jest.useRealTimers();
  });
});
