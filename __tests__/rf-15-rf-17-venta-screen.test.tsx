import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import { VentaCreditoScreen } from '@/features/ventas/components/VentaCreditoScreen';
import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@/features/ventas/hooks/useVentaCreditoViewModel', () => ({ useVentaCreditoViewModel: jest.fn() }));

const usarVm = useVentaCreditoViewModel as jest.MockedFunction<typeof useVentaCreditoViewModel>;
const vm = (paso: number, clienteId = '11111111-1111-4111-8111-111111111111') => ({
  paso, setPaso: jest.fn(), clientes: [{ id: clienteId, nombre: 'Cliente sintético', estadoSync: 'sincronizado' }],
  cargarClientes: jest.fn(), busqueda: '', buscar: jest.fn(), clienteId, setClienteId: jest.fn(),
  items: [{ concepto: 'Producto', cantidad: 1, precioUnitario: 1000 }], setItems: jest.fn(), actualizarItem: jest.fn(),
  pagoInicial: 0, setPagoInicial: jest.fn(), metodoPago: undefined, setMetodoPago: jest.fn(), referencia: '', setReferencia: jest.fn(),
  numeroCuotas: 1, setNumeroCuotas: jest.fn(), frecuencia: 'mensual' as const, setFrecuencia: jest.fn(),
  fechaPrimeraCuota: '2026-12-10', setFechaPrimeraCuota: jest.fn(), total: 1000,
  cronograma: [{ numero: 1, fechaVencimiento: '2026-12-10', monto: 1000 }],
  validacion: { success: true, data: {} }, online: false, guardando: false, resultado: null, confirmar: jest.fn(),
}) as unknown as ReturnType<typeof useVentaCreditoViewModel>;

describe('RF-15/RF-17 — asistente mínimo de cinco pasos', () => {
  afterEach(async () => cleanup());

  test('RF-17 CA1: cliente obligatorio deshabilita continuar', async () => {
    usarVm.mockReturnValue(vm(1, ''));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByText('Cliente · paso 1 de 5')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  test.each([
    [2, 'Ítems · paso 2 de 5', 'Descripción del ítem 1'],
    [3, 'Condiciones · paso 3 de 5', 'Número de cuotas'],
    [4, 'Vista previa · paso 4 de 5', 'Cuota 1'],
    [5, 'Confirmación · paso 5 de 5', 'Confirmar venta'],
  ] as const)('RF-17 CA3/CA6: paso %s muestra su contenido mínimo', async (paso, progreso, contenido) => {
    usarVm.mockReturnValue(vm(paso));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByText(progreso)).toBeOnTheScreen();
    expect(vista.queryByText(contenido) ?? vista.queryByLabelText(contenido) ?? vista.queryByRole('button', { name: contenido })).not.toBeNull();
  });

  test('RF-17 CA7: botón de confirmación delega un único guardado por pulsación', async () => {
    const estado = vm(5); usarVm.mockReturnValue(estado);
    const vista = await render(<VentaCreditoScreen />);
    fireEvent.press(vista.getByRole('button', { name: 'Confirmar venta' }));
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
  });

  test('VTA-05: tras la extracción, el paso 1 usa el SelectorClienteVenta compartido', async () => {
    usarVm.mockReturnValue(vm(1));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByLabelText('Buscar cliente')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Crear cliente' })).toBeOnTheScreen();
  });

  test('VTA-05: tras la extracción, el paso 2 usa el EditorItemsVenta compartido', async () => {
    usarVm.mockReturnValue(vm(2));
    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByLabelText('Descripción del ítem 1')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Agregar ítem' })).toBeOnTheScreen();
    expect(vista.getByText('Total de la venta')).toBeOnTheScreen();
  });

  test('RF-17: cancelar pide confirmación antes de salir y permite seguir editando', async () => {
    usarVm.mockReturnValue(vm(2));
    const vista = await render(<VentaCreditoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByText('Cancelar'));
    });
    expect(vista.getByText('¿Cancelar esta venta?')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByText('Seguir editando'));
    });
    expect(vista.queryByText('¿Cancelar esta venta?')).toBeNull();

    await act(async () => {
      fireEvent.press(vista.getByText('Cancelar'));
    });
    await act(async () => {
      fireEvent.press(vista.getByText('Sí, cancelar'));
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas');
  });
});
