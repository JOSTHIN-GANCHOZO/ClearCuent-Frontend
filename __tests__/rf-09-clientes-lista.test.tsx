import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { ClientesScreen } from '@/features/clientes/components/ClientesScreen';
import { useClientesViewModel } from '@/features/clientes/hooks/useClientesViewModel';
import { router } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/features/clientes/hooks/useClientesViewModel', () => ({
  useClientesViewModel: jest.fn(),
}));
jest.mock('@/shared/components/BarraInferiorContext', () => ({
  useBarraInferior: () => ({ altura: 0 }),
}));

const usarClientes = useClientesViewModel as jest.MockedFunction<typeof useClientesViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;
const sincronizar = jest.fn(async () => undefined);
const cargar = jest.fn(async () => undefined);
const buscar = jest.fn(async () => undefined);

const CLIENTE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana Pérez',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-04T10:00:00.000Z',
  actualizadoEn: '2026-12-04T10:00:00.000Z',
  estadoSync: 'sincronizado' as 'sincronizado' | 'pendiente' | 'error',
  saldoPendiente: 0,
  ultimaActividad: null as string | null,
};

const CON_DEUDA = {
  ...CLIENTE,
  id: '22222222-2222-4222-8222-222222222222',
  nombre: 'Carlos Mendoza',
  telefono: '+593992345678',
  saldoPendiente: 12000,
  ultimaActividad: new Date().toISOString().slice(0, 10),
};

type Estado = ReturnType<typeof useClientesViewModel>['estado'];

const setFiltro = jest.fn();

async function montar(estado: Estado) {
  const clientes = estado.tipo === 'listo' ? estado.clientes : [];
  const resumen = {
    total: clientes.length,
    conDeuda: clientes.filter((cliente) => cliente.saldoPendiente > 0).length,
    porCobrar: clientes.reduce((suma, cliente) => suma + cliente.saldoPendiente, 0),
  };
  usarClientes.mockReturnValue({
    busqueda: '',
    buscar,
    cargar,
    sincronizar,
    estado,
    filtro: 'todos',
    setFiltro,
    visibles: clientes,
    resumen,
  });
  return render(<ClientesScreen />);
}

async function pulsar(vista: Awaited<ReturnType<typeof montar>>, nombre: string) {
  await act(async () => {
    fireEvent.press(vista.getByRole('button', { name: nombre }));
  });
}

describe('RF-09/RF-49 — lista de clientes y sincronización visible', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(async () => cleanup());

  test('RF-09 CA3: muestra los clientes guardados en el teléfono', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    expect(vista.getByText('Ana Pérez')).toBeOnTheScreen();
    expect(vista.getByText('+593991234567')).toBeOnTheScreen();
    expect(vista.getAllByText('Al día').length).toBeGreaterThan(0);
  });

  test('RF-09 CA3: muestra el resumen de clientes, deuda y filtros', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE, CON_DEUDA],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    expect(vista.getByText('Total clientes')).toBeOnTheScreen();
    expect(vista.getByText('Por cobrar')).toBeOnTheScreen();
    expect(vista.getAllByText('$120,00').length).toBeGreaterThan(0);
    expect(vista.getAllByText('Con deuda').length).toBeGreaterThan(1);
  });

  test('RF-09: los filtros de la lista delegan en el ViewModel', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE, CON_DEUDA],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    await pulsar(vista, 'Con deuda');
    expect(setFiltro).toHaveBeenCalledWith('con_deuda');
  });

  test('RF-49: un fallo de sincronización se muestra y se puede reintentar', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: false,
      errorSync: true,
    });

    expect(vista.getByText('No pudimos sincronizar')).toBeOnTheScreen();
    expect(vista.getByText(/siguen guardados en este teléfono/)).toBeOnTheScreen();
    await pulsar(vista, 'Reintentar sincronización');
    expect(sincronizar).toHaveBeenCalledTimes(1);
  });

  test('RF-49: con conexión ofrece «Sincronizar ahora»', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    await pulsar(vista, 'Sincronizar ahora');
    expect(sincronizar).toHaveBeenCalledTimes(1);
  });

  test('RF-49: mientras sincroniza avisa y oculta el botón', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [],
      online: true,
      sincronizando: true,
      errorSync: false,
    });

    expect(vista.getByText('Sincronizando cambios…')).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: 'Sincronizar ahora' })).not.toBeOnTheScreen();
  });

  test('RF-49 CA4: sincronizando prevalece sobre avisos incompletos o de error', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: true,
      errorSync: false,
      actualizacionIncompleta: true,
    });

    expect(vista.getByText('Sincronizando cambios…')).toBeOnTheScreen();
    expect(vista.queryByText('Cambios enviados')).not.toBeOnTheScreen();
    expect(vista.queryByText('No pudimos sincronizar')).not.toBeOnTheScreen();
    expect(vista.queryByText(/siguen guardados en este teléfono/)).not.toBeOnTheScreen();
  });

  test('RF-49 CA4: error e incompleta nunca presentan dos avisos contradictorios', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: false,
      errorSync: true,
      actualizacionIncompleta: true,
    });

    expect(vista.queryByText('No pudimos sincronizar')).not.toBeOnTheScreen();
    expect(vista.queryByText('Cambios enviados')).not.toBeOnTheScreen();
    expect(vista.queryByText('Cambios sincronizados')).not.toBeOnTheScreen();
  });

  test('RF-49 CA4: una actualización incompleta muestra solo que los cambios fueron enviados', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: false,
      errorSync: false,
      actualizacionIncompleta: true,
    });

    expect(vista.getByText('Cambios enviados')).toBeOnTheScreen();
    expect(vista.queryByText('Cambios sincronizados')).not.toBeOnTheScreen();
    expect(vista.queryByText(/siguen guardados en este teléfono/)).not.toBeOnTheScreen();
  });

  test('RF-10 CA2: al enfocar la búsqueda oculta encabezado y avisos, conserva resultados y los restaura al desenfocar', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: true,
      sincronizando: false,
      errorSync: false,
    });
    const buscador = vista.getByLabelText('Buscar clientes por nombre');

    await act(async () => fireEvent(buscador, 'focus'));
    expect(vista.queryByRole('header', { name: 'Clientes' })).not.toBeOnTheScreen();
    expect(vista.queryByText('Cambios sincronizados')).not.toBeOnTheScreen();
    expect(vista.getByText('Ana Pérez')).toBeOnTheScreen();

    await act(async () => fireEvent(buscador, 'blur'));
    expect(vista.getByRole('header', { name: 'Clientes' })).toBeOnTheScreen();
    expect(vista.getByText('Cambios sincronizados')).toBeOnTheScreen();
    expect(vista.getByText('Ana Pérez')).toBeOnTheScreen();
  });

  test('RF-09: sin conexión avisa que la edición requiere internet', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [CLIENTE],
      online: false,
      sincronizando: false,
      errorSync: false,
    });

    expect(vista.getByText('Sin conexión')).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: 'Sincronizar ahora' })).not.toBeOnTheScreen();
  });

  test('RF-11: un cliente con error de sincronización queda señalado en la lista', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [{ ...CLIENTE, estadoSync: 'error' }],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    expect(vista.getByText('Error de sincronización')).toBeOnTheScreen();
  });

  test('RF-09: «Nuevo cliente» abre el formulario', async () => {
    const vista = await montar({
      tipo: 'listo',
      clientes: [],
      online: true,
      sincronizando: false,
      errorSync: false,
    });

    await pulsar(vista, 'Nuevo cliente');
    expect(push).toHaveBeenCalledWith('/clientes/nuevo');
  });
});
