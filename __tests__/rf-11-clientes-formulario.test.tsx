import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { ClienteFormularioScreen } from '@/features/clientes/components/ClienteFormularioScreen';
import {
  buscarClientePorTelefono,
  crearClienteLocal,
  obtenerCliente,
} from '@/db/clientes.repository';
import { editarClienteOnline } from '@/services/clientes.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { router } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
}));
jest.mock('react-native-country-picker-modal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/db/clientes.repository', () => ({
  buscarClientePorTelefono: jest.fn(),
  crearClienteLocal: jest.fn(),
  obtenerCliente: jest.fn(),
}));
jest.mock('@/services/clientes.service', () => ({ editarClienteOnline: jest.fn() }));
// RF-49: el formulario reconcilia con el coordinador único, no con el sync aislado.
jest.mock('@/sync/coordinadorSync.service', () => ({ sincronizarCuenta: jest.fn() }));

const obtener = obtenerCliente as jest.MockedFunction<typeof obtenerCliente>;
const editar = editarClienteOnline as jest.MockedFunction<typeof editarClienteOnline>;
const sincronizar = sincronizarCuenta as jest.MockedFunction<typeof sincronizarCuenta>;
const buscar = buscarClientePorTelefono as jest.MockedFunction<typeof buscarClientePorTelefono>;
const crear = crearClienteLocal as jest.MockedFunction<typeof crearClienteLocal>;
const dismissTo = router.dismissTo as jest.MockedFunction<typeof router.dismissTo>;
const replace = router.replace as jest.MockedFunction<typeof router.replace>;

const CLIENTE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-04T10:00:00.000Z',
  actualizadoEn: '2026-12-04T10:00:00.000Z',
  estadoSync: 'sincronizado' as const,
};

describe('RF-11 — formulario de edición', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtener.mockResolvedValue(CLIENTE);
    editar.mockResolvedValue('exito');
    sincronizar.mockResolvedValue({ estado: 'ok', envio: 'sinPendientes', descarga: 'completa' });
    buscar.mockResolvedValue(null);
    crear.mockResolvedValue(CLIENTE);
  });

  afterEach(async () => cleanup());

  test('RF-09 CA1: el alta muestra marcadores de ejemplo en todos los campos', async () => {
    const vista = await render(<ClienteFormularioScreen modo="crear" />);

    expect(vista.getByPlaceholderText('Ej. María González')).toBeOnTheScreen();
    expect(vista.getByPlaceholderText('Ej. Av. Principal y Calle 10')).toBeOnTheScreen();
    expect(vista.getByPlaceholderText('Ej. Prefiere contacto por la tarde')).toBeOnTheScreen();
    expect(vista.getByLabelText('Número nacional')).toHaveProp(
      'placeholder',
      expect.not.stringMatching(/^$/),
    );
  });

  test('RF-09 CA2: la validación del nombre se actualiza mientras se escribe', async () => {
    const vista = await render(<ClienteFormularioScreen modo="crear" />);
    const nombre = vista.getByLabelText('Nombre');

    fireEvent.changeText(nombre, '   ');
    expect(await vista.findByText('Ingresa el nombre del cliente.')).toBeOnTheScreen();

    fireEvent.changeText(nombre, 'María González');
    await waitFor(() =>
      expect(vista.queryByText('Ingresa el nombre del cliente.')).toBeNull(),
    );
  });

  test('RF-09 CA2: el teléfono inválido se marca al escribir y se limpia al corregirlo', async () => {
    const vista = await render(<ClienteFormularioScreen modo="crear" />);
    const telefono = vista.getByLabelText('Número nacional');

    fireEvent.changeText(telefono, '123');
    expect(
      await vista.findByText('Ingresa un número válido para el país seleccionado.'),
    ).toBeOnTheScreen();

    fireEvent.changeText(telefono, '0991234567');
    await waitFor(() =>
      expect(
        vista.queryByText('Ingresa un número válido para el país seleccionado.'),
      ).toBeNull(),
    );
  });

  test('RF-11 CA1: sin cambios deshabilita Guardar cambios y explica el motivo', async () => {
    const vista = await render(<ClienteFormularioScreen modo="editar" clienteId={CLIENTE.id} />);
    const boton = await vista.findByRole('button', { name: 'Guardar cambios' });
    expect(boton).toBeDisabled();
    expect(vista.getByText('No hay cambios para guardar.')).toBeOnTheScreen();

    fireEvent.changeText(vista.getByLabelText('Nombre'), 'Ana editada');
    await waitFor(() => expect(boton).toBeEnabled());
  });

  test('RF-11 CA1: un teléfono modificado e inválido habilita validación y muestra el error', async () => {
    const vista = await render(<ClienteFormularioScreen modo="editar" clienteId={CLIENTE.id} />);
    const boton = await vista.findByRole('button', { name: 'Guardar cambios' });
    fireEvent.changeText(vista.getByLabelText('Número nacional'), '123');
    await waitFor(() => expect(boton).toBeEnabled());
    fireEvent.press(boton);
    expect(
      await vista.findByText('Ingresa un número válido para el país seleccionado.'),
    ).toBeOnTheScreen();
    expect(editar).not.toHaveBeenCalled();
  });

  test('RF-11 CA3: si ya estaba offline informa que necesita conexión sin reconciliar', async () => {
    editar.mockResolvedValue('sinConexionAntes');
    const vista = await render(<ClienteFormularioScreen modo="editar" clienteId={CLIENTE.id} />);
    const boton = await vista.findByRole('button', { name: 'Guardar cambios' });
    fireEvent.changeText(vista.getByLabelText('Nombre'), 'Ana editada');
    await waitFor(() => expect(boton).toBeEnabled());
    await act(async () => {
      fireEvent.press(boton);
      await Promise.resolve();
    });
    expect(await vista.findByText('Necesitas conexión')).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: 'Comprobar y reintentar' })).toBeNull();
    expect(sincronizar).not.toHaveBeenCalled();
  });

  test('RF-11 CA3: tras perder respuesta reconcilia antes de confirmar el cambio', async () => {
    editar.mockResolvedValue('sinConfirmacion');
    obtener
      .mockResolvedValueOnce(CLIENTE)
      .mockResolvedValueOnce({ ...CLIENTE, nombre: 'Ana editada' });
    const vista = await render(<ClienteFormularioScreen modo="editar" clienteId={CLIENTE.id} />);
    const guardar = await vista.findByRole('button', { name: 'Guardar cambios' });
    fireEvent.changeText(vista.getByLabelText('Nombre'), 'Ana editada');
    await waitFor(() => expect(guardar).toBeEnabled());
    await act(async () => {
      fireEvent.press(guardar);
      await Promise.resolve();
    });

    await waitFor(() => expect(editar).toHaveBeenCalledTimes(1));
    const comprobar = await vista.findByRole('button', { name: 'Comprobar y reintentar' });
    expect(vista.getByText('No pudimos confirmar los cambios')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(comprobar);
      await Promise.resolve();
    });

    await waitFor(() => expect(sincronizar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vista.getByText('Cliente editado correctamente')).toBeOnTheScreen());
    expect(obtener).toHaveBeenCalledTimes(2);
    await act(async () => {
      fireEvent.press(vista.getByText('Ir al panel de clientes'));
    });
    expect(dismissTo).toHaveBeenCalledWith('/clientes');
  });

  test('H-1: al crear un cliente desde contado vuelve a nueva-contado con el clienteId', async () => {
    const vista = await render(
      <ClienteFormularioScreen modo="crear" volverAVenta ventaModalidad="contado" />,
    );
    fireEvent.changeText(vista.getByLabelText('Nombre'), 'Ana');
    fireEvent.changeText(vista.getByLabelText('Número nacional'), '0991234567');

    const boton = await vista.findByRole('button', { name: 'Guardar cliente' });
    await act(async () => {
      fireEvent.press(boton);
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/ventas/nueva-contado?clienteId=${CLIENTE.id}`),
    );
    await act(async () => {
      await Promise.resolve();
    });
  });
});
