import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import { ClientesScreen } from '@/features/clientes/components/ClientesScreen';
import { useClientesViewModel } from '@/features/clientes/hooks/useClientesViewModel';
import type { ClienteListado } from '@/features/clientes/hooks/useClientesViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/features/clientes/hooks/useClientesViewModel', () => ({
  useClientesViewModel: jest.fn(),
}));
jest.mock('@/shared/components/BarraInferiorContext', () => ({
  useBarraInferior: () => ({ altura: 0 }),
}));

const usarClientes = useClientesViewModel as jest.MockedFunction<typeof useClientesViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;
const buscar = jest.fn(async (_texto: string) => undefined);
const cargar = jest.fn(async () => undefined);
const sincronizar = jest.fn(async () => undefined);
const setFiltro = jest.fn();

const CLIENTE = {
  id: 'c1',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-11-01T10:00:00.000Z',
  actualizadoEn: '2026-11-01T10:00:00.000Z',
  estadoSync: 'sincronizado' as const,
  saldoPendiente: 12000,
  ultimaActividad: '2026-12-01',
};

const listado = (
  id: string,
  nombre: string,
  estado: 'en_mora' | 'por_vencer' | 'al_dia' | 'pendiente_configuracion',
  saldoPendiente = 12000,
): ClienteListado => ({
  ...CLIENTE,
  id,
  nombre,
  saldoPendiente,
  clasificacion: { estado, detalle: '' },
});

async function montar(clientes: ClienteListado[]) {
  usarClientes.mockReturnValue({
    busqueda: '',
    buscar,
    cargar,
    sincronizar,
    estado: {
      tipo: 'listo',
      clientes,
      online: true,
      sincronizando: false,
      errorSync: false,
    },
    filtro: 'todos',
    setFiltro,
    visibles: clientes,
    resumen: {
      total: clientes.length,
      conDeuda: clientes.filter((item) => item.saldoPendiente > 0).length,
      porCobrar: clientes.reduce((suma, item) => suma + item.saldoPendiente, 0),
    },
  });
  return await render(<ClientesScreen />);
}

const pulsar = async (vista: Awaited<ReturnType<typeof montar>>, nombre: string) => {
  await act(async () => {
    fireEvent.press(vista.getByRole('button', { name: nombre }));
  });
};

describe('RF-13 CA1 — insignia de estado en la lista de clientes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(async () => cleanup());

  test('RF-13 CA1: muestra En mora, Por vencer, Al día y Por confirmar por cliente', async () => {
    const vista = await montar([
      listado('c1', 'Ana', 'en_mora'),
      listado('c2', 'Beto', 'por_vencer'),
      listado('c3', 'Carla', 'al_dia', 0),
      listado('c4', 'Diego', 'pendiente_configuracion'),
    ]);

    // «En mora» y «Al día» también son chips de filtro, de ahí más de una coincidencia.
    expect(vista.getAllByText('En mora').length).toBeGreaterThanOrEqual(2);
    expect(vista.getAllByText('Al día').length).toBeGreaterThanOrEqual(2);
    expect(vista.getByText('Por vencer')).toBeOnTheScreen();
    expect(vista.getByText('Por confirmar')).toBeOnTheScreen();
  });

  test('RF-13 CA1: la fila expone una etiqueta accesible con el estado', async () => {
    const vista = await montar([listado('c1', 'Ana', 'en_mora')]);

    expect(
      vista.getByLabelText(/Cliente, Ana, .*en mora, debe \$120,00/),
    ).toBeOnTheScreen();
  });

  test('RF-13 CA1: el filtro «En mora» delega en el ViewModel', async () => {
    const vista = await montar([listado('c1', 'Ana', 'en_mora')]);

    await pulsar(vista, 'En mora');
    expect(setFiltro).toHaveBeenCalledWith('en_mora');
  });

  test('RF-13 CA1: la insignia no rompe búsqueda ni resumen', async () => {
    const vista = await montar([listado('c1', 'Ana', 'en_mora')]);

    expect(vista.getByText('Total clientes')).toBeOnTheScreen();
    expect(vista.getByText('Por cobrar')).toBeOnTheScreen();
    expect(vista.getAllByText('$120,00').length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.changeText(vista.getByLabelText('Buscar clientes por nombre'), 'An');
    });
    expect(buscar).toHaveBeenCalledWith('An');
    // La insignia sigue visible durante la búsqueda.
    expect(vista.getAllByText('En mora').length).toBeGreaterThanOrEqual(2);
  });

  test('RF-13 CA1: el fallback sin clasificación mantiene la fila usable', async () => {
    const sinClasificacion: ClienteListado = {
      ...CLIENTE,
      clasificacion: undefined,
    };
    const vista = await montar([sinClasificacion]);

    // Con deuda y sin clasificación cae en el estado informativo.
    expect(vista.getAllByText('Por confirmar').length).toBeGreaterThanOrEqual(1);
  });
});


