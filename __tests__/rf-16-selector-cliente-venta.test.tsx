import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import type { ClienteLocal } from '@/db/clientes.repository';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';

const cliente = (cambios: Partial<ClienteLocal>): ClienteLocal => ({
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana Cliente',
  telefono: '+593999999999',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-01T00:00:00.000Z',
  actualizadoEn: '2026-12-01T00:00:00.000Z',
  estadoSync: 'sincronizado',
  ...cambios,
});

const ANA = cliente({});
const BETO = cliente({
  id: '22222222-2222-4222-8222-222222222222',
  nombre: 'Beto Cliente',
  telefono: '+593988888888',
});

async function montar(props: Partial<Parameters<typeof SelectorClienteVenta>[0]> = {}) {
  const onBuscar = jest.fn();
  const onSeleccionar = jest.fn();
  const onCrear = jest.fn();
  const onReintentar = jest.fn();
  return {
    onBuscar,
    onSeleccionar,
    onCrear,
    onReintentar,
    vista: await render(
      <SelectorClienteVenta
        busqueda=""
        clienteId=""
        clientes={[ANA, BETO]}
        onBuscar={onBuscar}
        onCrear={onCrear}
        onReintentar={onReintentar}
        onSeleccionar={onSeleccionar}
        {...props}
      />,
    ),
  };
}

describe('RF-16 CA2 — selector de cliente (VTA-05)', () => {
  afterEach(() => cleanup());

  test('RF-16 CA2: la búsqueda delega el texto escrito', async () => {
    const { vista, onBuscar } = await montar();
    fireEvent.changeText(vista.getByLabelText('Buscar cliente'), 'Ana');
    expect(onBuscar).toHaveBeenCalledWith('Ana');
  });

  test('RF-16 CA2: listar clientes y seleccionar uno delega su id', async () => {
    const { vista, onSeleccionar } = await montar();
    expect(vista.getByText('Ana Cliente')).toBeOnTheScreen();
    expect(vista.getByText('Beto Cliente')).toBeOnTheScreen();
    fireEvent.press(vista.getByRole('radio', { name: /Beto Cliente/ }));
    expect(onSeleccionar).toHaveBeenCalledWith(BETO.id);
  });

  test('RF-16 CA2: el cliente seleccionado se marca como activo', async () => {
    const { vista } = await montar({ clienteId: ANA.id });
    expect(vista.getByRole('radio', { name: /Ana Cliente/ })).toBeChecked();
    expect(vista.getByRole('radio', { name: /Beto Cliente/ })).not.toBeChecked();
  });

  test('RF-16 CA2: sin selección ningún cliente queda marcado (cliente opcional)', async () => {
    const { vista } = await montar({ clienteId: '' });
    expect(vista.getByRole('radio', { name: /Ana Cliente/ })).not.toBeChecked();
  });

  test('RF-16 CA2: «Crear cliente» delega onCrear', async () => {
    const { vista, onCrear } = await montar();
    fireEvent.press(vista.getByRole('button', { name: 'Crear cliente' }));
    expect(onCrear).toHaveBeenCalledTimes(1);
  });

  test('RF-16 CA2: lista vacía muestra su estado y no clientes', async () => {
    const { vista } = await montar({ clientes: [] });
    expect(vista.getByText('No encontramos clientes')).toBeOnTheScreen();
    expect(vista.queryByRole('radio')).toBeNull();
  });

  test('RF-16 CA2: estado de carga muestra el aviso y oculta el vacío', async () => {
    const { vista } = await montar({ clientes: [], cargando: true });
    expect(vista.getByText('Cargando clientes…')).toBeOnTheScreen();
    expect(vista.queryByText('No encontramos clientes')).toBeNull();
  });

  test('RF-16 CA2: error muestra el aviso y permite reintentar', async () => {
    const { vista, onReintentar } = await montar({ error: true });
    expect(vista.getByText('No pudimos cargar los clientes.')).toBeOnTheScreen();
    fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });

  test('RF-16 CA2: error sin onReintentar no muestra botón de reintento', async () => {
    const { vista } = await montar({ error: true, onReintentar: undefined });
    expect(vista.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });
});
