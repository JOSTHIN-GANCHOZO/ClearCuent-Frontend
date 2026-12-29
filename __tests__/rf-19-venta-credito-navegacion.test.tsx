import { cleanup, fireEvent, render } from '@testing-library/react-native';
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

const baseVm = {
  paso: 4,
  setPaso: jest.fn(),
  zonaHoraria: 'America/Guayaquil',
  hoyNegocio: '2026-12-28',
  clientes: [{ id: '11111111-1111-4111-8111-111111111111', nombre: 'Ana Pérez', telefono: '0991112222' }],
  cargandoClientes: false,
  errorClientes: false,
  cargarClientes: jest.fn(),
  busqueda: '',
  buscar: jest.fn(),
  clienteId: '11111111-1111-4111-8111-111111111111',
  setClienteId: jest.fn(),
  items: [{ lineaId: 'l-1', concepto: 'Producto', cantidad: 1, precioUnitario: 1000 }],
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
  total: 1000,
  cronograma: [{ numero: 1, fechaVencimiento: '2027-01-28', monto: 1000 }],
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
};

describe('RF-19 CA1 — transición de la venta a crédito hacia resultado y lista', () => {
  afterEach(async () => {
    jest.clearAllMocks();
    await cleanup();
  });

  test('RF-19 CA1: al registrar con éxito muestra Venta registrada con Ver comprobante y Finalizar', async () => {
    usarVm.mockReturnValue({
      ...baseVm,
      resultado: 'exito',
      ventaRegistrada: {
        id: 'v-123',
        clienteNombre: 'Ana Pérez',
        total: 1000,
        recibidoHoy: 0,
        saldoPendiente: 1000,
        guardadaOffline: true,
      },
    } as unknown as ReturnType<typeof useVentaCreditoViewModel>);

    const vista = await render(<VentaCreditoScreen />);
    expect(vista.getByText('Venta registrada')).toBeOnTheScreen();
    expect(
      vista.getByText('Guardada en este dispositivo. Se sincronizará cuando vuelva la conexión.'),
    ).toBeOnTheScreen();

    fireEvent.press(vista.getByRole('button', { name: 'Ver comprobante' }));
    expect(router.replace).toHaveBeenCalledWith('/ventas/v-123/comprobante');
  });

  test('RF-19 CA1: un error de confirmación no navega y conserva el aviso', async () => {
    usarVm.mockReturnValue({
      ...baseVm,
      resultado: 'error',
    } as unknown as ReturnType<typeof useVentaCreditoViewModel>);

    const vista = await render(<VentaCreditoScreen />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(
      vista.getByText('No pudimos registrar la venta localmente. Tus datos siguen aquí para reintentar.'),
    ).toBeOnTheScreen();
  });
});
