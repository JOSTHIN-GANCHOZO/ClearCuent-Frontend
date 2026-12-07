import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { EditorItemsVenta } from '@/features/ventas/components/EditorItemsVenta';

const item = (cambios: Partial<{ concepto: string; cantidad: number; precioUnitario: number }> = {}) => ({
  concepto: 'Camiseta',
  cantidad: 2,
  precioUnitario: 500,
  ...cambios,
});

async function montar(
  items = [item()],
  total = items.reduce((suma, i) => suma + i.cantidad * i.precioUnitario, 0),
) {
  const onActualizar = jest.fn();
  const onQuitar = jest.fn();
  const onAgregar = jest.fn();
  return {
    onActualizar,
    onQuitar,
    onAgregar,
    vista: await render(
      <EditorItemsVenta
        items={items}
        total={total}
        onActualizar={onActualizar}
        onQuitar={onQuitar}
        onAgregar={onAgregar}
      />,
    ),
  };
}

describe('RF-15 CA1-CA3 — editor de ítems compartido (VTA-05)', () => {
  afterEach(() => cleanup());

  test('RF-15 CA1: muestra el índice, descripción, subtotal por ítem y total de la venta', async () => {
    const { vista } = await montar();
    expect(vista.getByText('Ítem 1')).toBeOnTheScreen();
    expect(vista.getByLabelText('Descripción del ítem 1').props.value).toBe('Camiseta');
    expect(vista.getByText('Subtotal $10,00')).toBeOnTheScreen();
    expect(vista.getByText('Total de la venta')).toBeOnTheScreen();
    expect(vista.getByText('$10,00')).toBeOnTheScreen();
  });

  test('RF-15 CA2: editar la descripción delega el índice y el cambio', async () => {
    const { vista, onActualizar } = await montar();
    fireEvent.changeText(vista.getByLabelText('Descripción del ítem 1'), 'Pantalón');
    expect(onActualizar).toHaveBeenCalledWith(0, { concepto: 'Pantalón' });
  });

  test('RF-15 CA2: editar la cantidad convierte el texto a número', async () => {
    const { vista, onActualizar } = await montar();
    fireEvent.changeText(vista.getByLabelText('Cantidad del ítem 1'), '3');
    expect(onActualizar).toHaveBeenCalledWith(0, { cantidad: 3 });
  });

  test('RF-15 CA2: editar el precio convierte el texto a centavos', async () => {
    const { vista, onActualizar } = await montar();
    fireEvent.changeText(vista.getByLabelText('Precio del item 1 en dolares'), '12,50');
    expect(onActualizar).toHaveBeenCalledWith(0, { precioUnitario: 1250 });
  });

  test('RF-15 CA1: «Agregar ítem» delega onAgregar', async () => {
    const { vista, onAgregar } = await montar();
    fireEvent.press(vista.getByRole('button', { name: 'Agregar ítem' }));
    expect(onAgregar).toHaveBeenCalledTimes(1);
  });

  test('RF-15 CA1: con un solo ítem no se ofrece «Quitar»', async () => {
    const { vista } = await montar();
    expect(vista.queryByText('Quitar')).toBeNull();
  });

  test('RF-15 CA1: con varios ítems «Quitar» delega el índice correcto', async () => {
    const { vista, onQuitar } = await montar([item(), item({ concepto: 'Gorra' })]);
    expect(vista.getByText('Ítem 2')).toBeOnTheScreen();
    fireEvent.press(vista.getAllByText('Quitar')[1]!);
    expect(onQuitar).toHaveBeenCalledWith(1);
  });

  test('RF-15 CA2: cantidad no positiva muestra su error y oculta el subtotal', async () => {
    const { vista } = await montar([item({ cantidad: 0 })], 0);
    expect(vista.getByText('Debe ser mayor que cero.')).toBeOnTheScreen();
    expect(vista.queryByText(/^Subtotal /)).toBeNull();
  });

  test('RF-15 CA2: precio no positivo muestra su error y oculta el subtotal', async () => {
    const { vista } = await montar([item({ precioUnitario: 0 })], 0);
    expect(vista.getByText('Ingresa un precio válido.')).toBeOnTheScreen();
    expect(vista.queryByText(/^Subtotal /)).toBeNull();
  });

  test('RF-15 CA3: el total mostrado refleja la prop total (centavos formateados)', async () => {
    const { vista } = await montar([item({ cantidad: 3, precioUnitario: 333 })], 999);
    expect(vista.getByText('$9,99')).toBeOnTheScreen();
  });

  test('B-5: un subtotal no seguro se muestra como «—»', async () => {
    const { vista } = await montar(
      [item({ cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER })],
      0,
    );
    expect(vista.getByText('Subtotal —')).toBeOnTheScreen();
  });
});
