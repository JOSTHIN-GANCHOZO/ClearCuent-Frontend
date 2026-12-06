import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { ConfirmacionCliente } from '@/features/clientes/components/ConfirmacionCliente';

describe('RF-09/RF-11 — confirmación al guardar cliente', () => {
  afterEach(async () => cleanup());

  test('RF-09 CA1: confirma la creación y ofrece volver al panel', async () => {
    const continuar = jest.fn();
    const vista = await render(<ConfirmacionCliente onContinuar={continuar} tipo="creado" />);

    expect(vista.getByText('Cliente creado exitosamente')).toBeOnTheScreen();
    expect(vista.getByText('Ya puedes verlo en tu panel de clientes.')).toBeOnTheScreen();
    fireEvent.press(vista.getByText('Ir al panel de clientes'));
    expect(continuar).toHaveBeenCalledTimes(1);
  });

  test('RF-11 CA1: confirma la edición y ofrece volver al panel', async () => {
    const continuar = jest.fn();
    const vista = await render(<ConfirmacionCliente onContinuar={continuar} tipo="editado" />);

    expect(vista.getByText('Cliente editado correctamente')).toBeOnTheScreen();
    expect(vista.getByText('Sus datos ya están actualizados en tu panel de clientes.')).toBeOnTheScreen();
    fireEvent.press(vista.getByText('Ir al panel de clientes'));
    expect(continuar).toHaveBeenCalledTimes(1);
  });
});
