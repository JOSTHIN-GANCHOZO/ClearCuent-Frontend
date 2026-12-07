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
const ITEM = { concepto: 'Producto', cantidad: 1, precioUnitario: 500 };

const vm = (cambios: Record<string, unknown> = {}) =>
  ({
    clientes: [],
    busqueda: '',
    buscar: jest.fn(),
    clienteId: '',
    clienteNombre: '',
    seleccionarCliente: jest.fn(),
    quitarCliente: jest.fn(),
    cargandoClientes: false,
    errorClientes: false,
    recargarClientes: jest.fn(),
    items: [ITEM],
    actualizarItem: jest.fn(),
    agregarItem: jest.fn(),
    quitarItem: jest.fn(),
    metodoPago: 'efectivo' as const,
    setMetodoPago: jest.fn(),
    referencia: '',
    setReferencia: jest.fn(),
    total: 500,
    puedeRevisar: true,
    datos: {},
    mostrarResumen: false,
    irAResumen: jest.fn(),
    volverAEditar: jest.fn(),
    online: true,
    guardando: false,
    resultado: null,
    ventaId: null,
    confirmar: jest.fn(),
    ...cambios,
  }) as unknown as ReturnType<typeof useVentaContadoViewModel>;

describe('RF-16 — pantalla de venta al contado (VTA-06)', () => {
  afterEach(async () => cleanup());

  test('RF-16 CA1/CA5: muestra el formulario, ambos métodos y cliente opcional', async () => {
    usarVm.mockReturnValue(vm({ puedeRevisar: false }));
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByRole('header', { name: 'Nueva venta al contado' })).toBeOnTheScreen();
    expect(vista.getByText('Cliente (opcional)')).toBeOnTheScreen();
    expect(vista.getByText('Sin cliente')).toBeOnTheScreen();
    expect(vista.getByRole('radio', { name: 'Efectivo' })).toBeOnTheScreen();
    expect(vista.getByRole('radio', { name: 'Transferencia' })).toBeOnTheScreen();
    expect(vista.getByText('Agregar ítem')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Revisar venta' })).toBeDisabled();
  });

  test('RF-16 CA5: elegir un método de pago delega al ViewModel', async () => {
    const estado = vm();
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    fireEvent.press(vista.getByRole('radio', { name: 'Transferencia' }));
    expect(estado.setMetodoPago).toHaveBeenCalledWith('transferencia');
  });

  test('RF-16 CA1: sin método se muestra el aviso correspondiente', async () => {
    usarVm.mockReturnValue(vm({ metodoPago: undefined }));
    const vista = await render(<VentaContadoScreen />);
    expect(vista.getByText('Selecciona el método de pago.')).toBeOnTheScreen();
  });

  test('RF-16 CA3: en transferencia la referencia es opcional y editable', async () => {
    const estado = vm({ metodoPago: 'transferencia' });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    fireEvent.changeText(vista.getByLabelText('Referencia de transferencia'), 'REF-1');
    expect(estado.setReferencia).toHaveBeenCalledWith('REF-1');
  });

  test('RF-16: «Revisar venta» habilitado delega ir al resumen', async () => {
    const estado = vm({ puedeRevisar: true });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    fireEvent.press(vista.getByRole('button', { name: 'Revisar venta' }));
    expect(estado.irAResumen).toHaveBeenCalledTimes(1);
  });

  test('RF-46/RF-50: sin conexión muestra el aviso de guardado pendiente', async () => {
    usarVm.mockReturnValue(vm({ online: false }));
    const vista = await render(<VentaContadoScreen />);
    expect(vista.getByText('Sin conexión · se guardará como pendiente')).toBeOnTheScreen();
  });

  test('RF-16 CA2: el cliente seleccionado se muestra y se puede quitar', async () => {
    const estado = vm({ clienteId: 'cliente-1', clienteNombre: 'Ana Cliente' });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByText('Ana Cliente')).toBeOnTheScreen();
    fireEvent.press(vista.getByText('Quitar'));
    expect(estado.quitarCliente).toHaveBeenCalledTimes(1);
  });

  test('RF-16 CA2: sin cliente no aparece «Quitar»', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<VentaContadoScreen />);
    expect(vista.queryByText('Quitar')).toBeNull();
  });

  test('H-1: «Crear cliente» vuelve a contado conservando la modalidad', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<VentaContadoScreen />);
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Crear cliente' }));
    });
    expect(router.push).toHaveBeenCalledWith(
      '/clientes/nuevo?volverAVenta=1&ventaModalidad=contado' as never,
    );
  });

  test('RF-16 CA4: el resumen muestra cliente, ítems, total, método y aviso de pagada', async () => {
    usarVm.mockReturnValue(
      vm({
        mostrarResumen: true,
        metodoPago: 'transferencia',
        referencia: 'REF-7',
        total: 1000,
        items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
      }),
    );
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByText('Resumen')).toBeOnTheScreen();
    expect(vista.getByText('Sin cliente')).toBeOnTheScreen();
    expect(vista.getByText('Transferencia')).toBeOnTheScreen();
    expect(vista.getByText('REF-7')).toBeOnTheScreen();
    expect(vista.getByText('La venta quedará registrada como Pagada.')).toBeOnTheScreen();
    expect(vista.getAllByText('$10,00').length).toBeGreaterThan(0);
    expect(vista.getByRole('button', { name: 'Volver a editar' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Confirmar venta' })).toBeOnTheScreen();
  });

  test('B-5: el resumen muestra «—» cuando el subtotal no es seguro', async () => {
    usarVm.mockReturnValue(
      vm({
        mostrarResumen: true,
        total: 0,
        items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER }],
      }),
    );
    const vista = await render(<VentaContadoScreen />);
    expect(vista.getByText('—')).toBeOnTheScreen();
  });

  test('RF-16 CA4: confirmar en el resumen delega al ViewModel', async () => {
    const estado = vm({ mostrarResumen: true });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    fireEvent.press(vista.getByRole('button', { name: 'Confirmar venta' }));
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
  });

  test('RF-16 CA4: mientras guarda muestra el texto y deshabilita le botón', async () => {
    usarVm.mockReturnValue(vm({ mostrarResumen: true, guardando: true }));
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByText('Registrando venta…')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Registrando venta…' })).toBeDisabled();
  });

  test('RF-16: un error conserva los datos y ofrece reintentar sin salir', async () => {
    const estado = vm({ mostrarResumen: true, resultado: 'error' });
    usarVm.mockReturnValue(estado);
    const vista = await render(<VentaContadoScreen />);

    expect(
      vista.getByText('No pudimos registrar la venta. Tus datos siguen aquí para reintentar.'),
    ).toBeOnTheScreen();
    fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
  });

  test('M-1: el éxito ofrece detalle, comprobante y volver a Ventas', async () => {
    usarVm.mockReturnValue(vm({ resultado: 'exito', ventaId: 'venta-1' }));
    const vista = await render(<VentaContadoScreen />);

    expect(vista.getByText('Venta registrada')).toBeOnTheScreen();
    expect(vista.queryByText('¿Descartar esta venta?')).toBeNull();
    expect(vista.getByRole('button', { name: 'Ver detalle' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Ver comprobante' })).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Ver detalle' }));
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas/venta-1' as never);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Ver comprobante' }));
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas/venta-1/comprobante' as never);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver a Ventas' }));
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas');
  });

  test('B-6: volver con datos abre el modal y «Seguir editando» conserva', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<VentaContadoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver a ventas' }));
    });
    expect(vista.getByText('¿Descartar esta venta?')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Seguir editando' }));
    });
    expect(vista.queryByText('¿Descartar esta venta?')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    expect(vista.getByText('Agregar ítem')).toBeOnTheScreen();
  });

  test('B-6: «Sí, descartar» navega a Ventas', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<VentaContadoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver a ventas' }));
    });
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Sí, descartar' }));
    });
    expect(router.replace).toHaveBeenCalledWith('/ventas');
  });

  test('B-6: volver sin datos navega directo sin modal', async () => {
    usarVm.mockReturnValue(
      vm({
        clienteId: '',
        metodoPago: undefined,
        referencia: '',
        items: [{ concepto: '', cantidad: 1, precioUnitario: 0 }],
      }),
    );
    const vista = await render(<VentaContadoScreen />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver a ventas' }));
    });
    expect(vista.queryByText('¿Descartar esta venta?')).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/ventas');
  });

  test('RF-16 CA3: esta pantalla no ofrece fotos ni adjuntos de comprobante', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<VentaContadoScreen />);
    expect(vista.queryByText(/foto/i)).toBeNull();
    expect(vista.queryByLabelText(/foto/i)).toBeNull();
    expect(vista.queryByText(/imagen/i)).toBeNull();
  });
});
