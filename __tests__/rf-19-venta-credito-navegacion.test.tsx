import { cleanup, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { VentaCreditoScreen } from '@/features/ventas/components/VentaCreditoScreen';
import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { router } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@/features/ventas/hooks/useVentaCreditoViewModel', () => ({
  useVentaCreditoViewModel: jest.fn(),
}));

const usarVm = useVentaCreditoViewModel as jest.MockedFunction<typeof useVentaCreditoViewModel>;
const replace = router.replace as jest.MockedFunction<typeof router.replace>;

const vm = (resultado: 'exito' | 'error' | null) =>
  ({
    paso: 5,
    setPaso: jest.fn(),
    clientes: [{ id: '11111111-1111-4111-8111-111111111111', nombre: 'Cliente sintético', estadoSync: 'sincronizado' }],
    cargarClientes: jest.fn(),
    busqueda: '',
    buscar: jest.fn(),
    clienteId: '11111111-1111-4111-8111-111111111111',
    setClienteId: jest.fn(),
    items: [{ concepto: 'Producto', cantidad: 1, precioUnitario: 1000 }],
    setItems: jest.fn(),
    actualizarItem: jest.fn(),
    pagoInicial: 0,
    setPagoInicial: jest.fn(),
    metodoPago: undefined,
    setMetodoPago: jest.fn(),
    referencia: '',
    setReferencia: jest.fn(),
    numeroCuotas: 1,
    setNumeroCuotas: jest.fn(),
    frecuencia: 'mensual' as const,
    setFrecuencia: jest.fn(),
    fechaPrimeraCuota: '2026-12-10',
    setFechaPrimeraCuota: jest.fn(),
    total: 1000,
    cronograma: [{ numero: 1, fechaVencimiento: '2026-12-10', monto: 1000 }],
    validacion: { success: true, data: {} },
    online: false,
    guardando: false,
    resultado,
    confirmar: jest.fn(),
  }) as unknown as ReturnType<typeof useVentaCreditoViewModel>;

describe('RF-19 CA1 — transición de la venta a crédito hacia la lista', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => cleanup());

  test('RF-19 CA1: confirmada con éxito, vuelve a /ventas', async () => {
    usarVm.mockReturnValue(vm('exito'));
    await render(<VentaCreditoScreen />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ventas'));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  test('RF-19 CA1: mientras no hay resultado no navega', async () => {
    usarVm.mockReturnValue(vm(null));
    await render(<VentaCreditoScreen />);

    expect(replace).not.toHaveBeenCalled();
  });

  test('RF-19 CA1: un error de confirmación no navega y conserva el aviso', async () => {
    usarVm.mockReturnValue(vm('error'));
    const vista = await render(<VentaCreditoScreen />);

    expect(replace).not.toHaveBeenCalled();
    expect(vista.getByText('No se confirmó la venta. Tus datos siguen aquí para reintentar.')).toBeOnTheScreen();
  });

  test('RF-19 CA1: la transición de sin resultado a éxito navega una sola vez', async () => {
    usarVm.mockReturnValue(vm(null));
    const vista = await render(<VentaCreditoScreen />);
    expect(replace).not.toHaveBeenCalled();

    usarVm.mockReturnValue(vm('exito'));
    await vista.rerender(<VentaCreditoScreen />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/ventas'));
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
