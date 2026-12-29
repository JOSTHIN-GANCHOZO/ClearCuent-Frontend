import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import { VentaContadoScreen } from '@/features/ventas/components/VentaContadoScreen';
import { useVentaContadoViewModel } from '@/features/ventas/hooks/useVentaContadoViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/features/ventas/hooks/useVentaContadoViewModel', () => ({
  useVentaContadoViewModel: jest.fn(),
}));

const usarVm = useVentaContadoViewModel as jest.MockedFunction<typeof useVentaContadoViewModel>;

const baseVm = (paso: 1 | 2 | 3 = 1, clienteId = '11111111-1111-4111-8111-111111111111') =>
  ({
    paso,
    setPaso: jest.fn(),
    clientes: [{ id: clienteId, nombre: 'Ana Pérez', telefono: '0991112222', estadoSync: 'sincronizado' }],
    busqueda: '',
    buscar: jest.fn(),
    cargarClientes: jest.fn(),
    cargandoClientes: false,
    errorClientes: false,
    clienteId,
    seleccionarCliente: jest.fn(),
    items: [{ lineaId: 'c-1', concepto: 'Colonia', cantidad: 1, precioUnitario: 250 }],
    setItems: jest.fn(),
    actualizarItem: jest.fn(),
    agregarItem: jest.fn(),
    quitarItem: jest.fn(),
    eliminadoReciente: null,
    deshacerEliminacion: jest.fn(),
    limpiarEliminadoReciente: jest.fn(),
    metodoPago: 'efectivo' as const,
    setMetodoPago: jest.fn(),
    dineroRecibido: 500,
    usoExacto: false,
    cambiarDineroRecibido: jest.fn(),
    aplicarMontoExacto: jest.fn(),
    cambioEfectivo: 250,
    faltanteEfectivo: 0,
    efectivoListo: true,
    referencia: '',
    setReferencia: jest.fn(),
    comprobanteUri: null,
    setComprobanteUri: jest.fn(),
    total: 250,
    validacion: { success: true, data: {} },
    puedeConfirmar: true,
    online: false,
    guardando: false,
    resultado: null,
    ventaRegistrada: null,
    confirmar: jest.fn(),
    editandoDesdeRevision: false,
    iniciarEdicionDesdeRevision: jest.fn(),
    cancelarEdicionDesdeRevision: jest.fn(),
    guardarEdicionDesdeRevision: jest.fn(),
    reiniciarNuevaVenta: jest.fn(),
    tieneCambios: true,
  }) as unknown as ReturnType<typeof useVentaContadoViewModel>;

describe('RF-16 — pantalla de venta al contado en 3 pasos', () => {
  afterEach(async () => {
    jest.clearAllMocks();
    await cleanup();
  });

  test('Caso 01: paso 1 sin selección deshabilita continuar y no muestra opciones genéricas', async () => {
    usarVm.mockReturnValue(baseVm(1, ''));
    const vista = await render(<VentaContadoScreen />);
    expect(vista.getByLabelText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.getByText('¿A quién le vendes?')).toBeOnTheScreen();
    expect(vista.getByText('Elige o crea un cliente para continuar.')).toBeOnTheScreen();
    expect(vista.queryByText('Sin cliente')).toBeNull();
    expect(vista.queryByText('Consumidor final')).toBeNull();
    expect(vista.getByRole('button', { name: 'Continuar a productos' })).toBeDisabled();
  });

  test('Caso 10 y 11: paso 3 muestra Total a cobrar, calculadora de cambio y diálogo único', async () => {
    const estado = baseVm(3);
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByLabelText('Paso 3 de 3')).toBeOnTheScreen();
    expect(vista.getByText('Total a cobrar')).toBeOnTheScreen();
    expect(vista.getByText('Entregar $2,50 de cambio')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Revisar cobro' }));
    });
    expect(vista.getByText('¿Registrar esta venta al contado?')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Registrar venta' }));
    });
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
  });

  test('Transferencia: exige confirmar recepción explícita en el botón del diálogo', async () => {
    usarVm.mockReturnValue({
      ...baseVm(3),
      metodoPago: 'transferencia',
      referencia: 'TRF-88',
    } as unknown as ReturnType<typeof useVentaContadoViewModel>);

    const vista = await render(<VentaContadoScreen />);
    expect(
      vista.getByText('Verifica que recibiste la transferencia antes de registrar la venta.'),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Revisar cobro' }));
    });
    expect(vista.getByRole('button', { name: 'Recibí $2,50 · Registrar venta' })).toBeOnTheScreen();
  });

  test('Resultado de éxito: muestra Venta registrada, Ver comprobante, Nueva venta y Finalizar', async () => {
    const estado = {
      ...baseVm(3),
      resultado: 'exito',
      ventaRegistrada: {
        id: 'v-77',
        clienteNombre: 'Ana Pérez',
        total: 250,
        metodoPago: 'efectivo',
        cambio: 250,
        guardadaOffline: true,
      },
    } as unknown as ReturnType<typeof useVentaContadoViewModel>;
    usarVm.mockReturnValue(estado);

    const vista = await render(<VentaContadoScreen />);
    expect(vista.getByText('Venta registrada')).toBeOnTheScreen();
    expect(vista.getByText('Cambio entregado')).toBeOnTheScreen();

    fireEvent.press(vista.getByRole('button', { name: 'Ver comprobante' }));
    expect(router.replace).toHaveBeenCalledWith('/ventas/v-77/comprobante');
  });
});
