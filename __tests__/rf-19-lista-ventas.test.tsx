import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { VentaLista } from '@/db/ventas.repository';
import { ListaVentasScreen } from '@/features/ventas/components/ListaVentasScreen';
import {
  coincideFiltro,
  FILTROS_VENTAS,
  type FiltroVentas,
  useListaVentasViewModel,
} from '@/features/ventas/hooks/useListaVentasViewModel';
import { router } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock('@/features/ventas/hooks/useListaVentasViewModel', () => {
  const actual = jest.requireActual<typeof import('@/features/ventas/hooks/useListaVentasViewModel')>(
    '@/features/ventas/hooks/useListaVentasViewModel',
  );
  return { ...actual, useListaVentasViewModel: jest.fn() };
});

const usarVm = useListaVentasViewModel as jest.MockedFunction<typeof useListaVentasViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;

// Fixtures sintéticos: montos en centavos, fechas sin hora en la zona de la cuenta (RES-08).
const venta = (cambios: Partial<VentaLista>): VentaLista => ({
  id: '11111111-1111-4111-8111-111111111111',
  clienteId: '99999999-9999-4999-8999-999999999999',
  clienteNombre: 'Cliente sintético',
  modalidad: 'credito',
  fecha: '2026-12-05',
  total: 2500,
  saldo: 2500,
  pagado: 0,
  estado: 'pendiente',
  estadoSync: 'sincronizado',
  ...cambios,
});

const CREDITO_ABONADA = venta({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  clienteNombre: 'Ana Abonada',
  estado: 'abonada',
  pagado: 1000,
  saldo: 1500,
});
const CONTADO_PAGADA = venta({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  clienteNombre: 'Beto Contado',
  modalidad: 'contado',
  estado: 'pagada',
  pagado: 2500,
  saldo: 0,
});

type Vm = ReturnType<typeof useListaVentasViewModel>;

async function montar(cambios: Partial<Vm> = {}) {
  const vm: Vm = {
    ventas: [],
    visibles: [],
    filtro: 'todas',
    setFiltro: jest.fn(),
    busqueda: '',
    setBusqueda: jest.fn(),
    cargando: false,
    error: false,
    cargar: jest.fn(async () => undefined),
    ...cambios,
  };
  usarVm.mockReturnValue(vm);
  return { vista: await render(<ListaVentasScreen />), vm };
}

describe('RF-19 CA2 — clasificación de filtros rápidos de ventas', () => {
  const casos: { filtro: FiltroVentas; venta: VentaLista; esperado: boolean }[] = [
    { filtro: 'todas', venta: CREDITO_ABONADA, esperado: true },
    { filtro: 'credito', venta: CREDITO_ABONADA, esperado: true },
    { filtro: 'credito', venta: CONTADO_PAGADA, esperado: false },
    // Abonadas: crédito con pagos y saldo (decisión del 05/12/2026), vencida incluida.
    { filtro: 'abonadas', venta: CREDITO_ABONADA, esperado: true },
    {
      filtro: 'abonadas',
      venta: venta({ estado: 'vencida', pagado: 1000, saldo: 1500 }),
      esperado: true,
    },
    {
      filtro: 'abonadas',
      venta: venta({ estado: 'pagada', pagado: 2500, saldo: 0 }),
      esperado: false,
    },
    // Sin abono: crédito sin ningún pago.
    { filtro: 'sin_abono', venta: venta({ estado: 'pendiente', pagado: 0 }), esperado: true },
    { filtro: 'sin_abono', venta: CREDITO_ABONADA, esperado: false },
    { filtro: 'contado', venta: CONTADO_PAGADA, esperado: true },
    { filtro: 'contado', venta: CREDITO_ABONADA, esperado: false },
    // Una venta anulada no se lista como Abonada ni como Sin abono (RN 5.1.5).
    {
      filtro: 'abonadas',
      venta: venta({ estado: 'anulada', pagado: 1000, saldo: 0 }),
      esperado: false,
    },
    {
      filtro: 'sin_abono',
      venta: venta({ estado: 'anulada', pagado: 0, saldo: 0 }),
      esperado: false,
    },
  ];

  test.each(casos)(
    'RF-19 CA2: filtro $filtro con venta $venta.estado devuelve $esperado',
    ({ filtro, venta: muestra, esperado }) => {
      expect(coincideFiltro(muestra, filtro)).toBe(esperado);
    },
  );

  test('RF-19 CA2: existen los cinco filtros con sus etiquetas', () => {
    expect(FILTROS_VENTAS.map(({ etiqueta }) => etiqueta)).toStrictEqual([
      'Todas',
      'A crédito',
      'Abonadas',
      'Sin abono',
      'Al contado',
    ]);
  });
});

describe('RF-19 CA1/CA2/CA3 — lista de ventas, etiquetas y detalle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => cleanup());

  test('RF-19 CA1: cada venta muestra su modalidad y su estado', async () => {
    const { vista } = await montar({
      ventas: [CREDITO_ABONADA, CONTADO_PAGADA],
      visibles: [CREDITO_ABONADA, CONTADO_PAGADA],
    });

    expect(vista.getByText('Ana Abonada')).toBeOnTheScreen();
    const tarjetaCredito = within(vista.getByRole('button', { name: /Ana Abonada/ }));
    expect(tarjetaCredito.getByText('A crédito')).toBeOnTheScreen();
    expect(tarjetaCredito.getByText('Abonada')).toBeOnTheScreen();
    expect(tarjetaCredito.getByText('Saldo $15,00')).toBeOnTheScreen();

    expect(vista.getByText('Beto Contado')).toBeOnTheScreen();
    const tarjetaContado = within(vista.getByRole('button', { name: /Beto Contado/ }));
    expect(tarjetaContado.getByText('Al contado')).toBeOnTheScreen();
    expect(tarjetaContado.getByText('Pagada')).toBeOnTheScreen();
  });

  test('RF-19 CA1: una venta a crédito anulada no muestra saldo exigible', async () => {
    const anulada = venta({
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      clienteNombre: 'Carla Anulada',
      estado: 'anulada',
      pagado: 1000,
      saldo: 0,
    });
    const { vista } = await montar({ ventas: [anulada], visibles: [anulada] });

    expect(vista.getByText('Anulada')).toBeOnTheScreen();
    expect(vista.queryByText(/^Saldo /)).not.toBeOnTheScreen();
  });

  test.each([
    ['vencida', 'Vencida'],
    ['pendiente', 'Pendiente'],
  ] as const)('RF-19 CA1: estado %s se presenta como «%s»', async (estado, etiqueta) => {
    const muestra = venta({ estado, pagado: 1000, saldo: 1500 });
    const { vista } = await montar({ ventas: [muestra], visibles: [muestra] });

    expect(vista.getByText(etiqueta)).toBeOnTheScreen();
  });

  test('RF-19 CA2: al pulsar un filtro se actualiza el filtro activo', async () => {
    const { vista, vm } = await montar({
      ventas: [CREDITO_ABONADA, CONTADO_PAGADA],
      visibles: [CREDITO_ABONADA, CONTADO_PAGADA],
    });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Filtrar Al contado' }));
    });

    expect(vm.setFiltro).toHaveBeenCalledWith('contado');
  });

  test('RF-19 CA2: el filtro Al contado sin resultados muestra su propio vacío', async () => {
    const { vista } = await montar({
      ventas: [CREDITO_ABONADA],
      visibles: [],
      filtro: 'contado',
    });

    expect(vista.getByText('Aún no hay ventas al contado.')).toBeOnTheScreen();
  });

  test('RF-19 CA2: otro filtro sin resultados muestra el vacío genérico', async () => {
    const { vista } = await montar({
      ventas: [CONTADO_PAGADA],
      visibles: [],
      filtro: 'abonadas',
    });

    expect(vista.getByText('No hay ventas con este filtro.')).toBeOnTheScreen();
  });

  test('RF-19 CA1: sin ventas guardadas muestra el vacío inicial', async () => {
    const { vista } = await montar({ ventas: [], visibles: [], filtro: 'todas' });

    expect(vista.getByText('Todavía no hay ventas.')).toBeOnTheScreen();
  });

  test('RF-19 CA3/VTA-09: abrir una venta a crédito navega al detalle común', async () => {
    const { vista } = await montar({ ventas: [CREDITO_ABONADA], visibles: [CREDITO_ABONADA] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: /Ana Abonada/ }));
    });

    expect(push).toHaveBeenCalledWith(`/ventas/${CREDITO_ABONADA.id}` as never);
  });

  test('RF-19 CA3/VTA-09: abrir una venta al contado también navega al detalle común', async () => {
    const { vista } = await montar({ ventas: [CONTADO_PAGADA], visibles: [CONTADO_PAGADA] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: /Beto Contado/ }));
    });

    expect(push).toHaveBeenCalledWith(`/ventas/${CONTADO_PAGADA.id}` as never);
  });

  test('O-3/RF-19 CA3: el chevron aparece tanto en crédito como en contado', async () => {
    const { vista } = await montar({
      ventas: [CREDITO_ABONADA, CONTADO_PAGADA],
      visibles: [CREDITO_ABONADA, CONTADO_PAGADA],
    });

    const tarjetaCredito = vista.getByRole('button', { name: /Ana Abonada/ });
    const tarjetaContado = vista.getByRole('button', { name: /Beto Contado/ });
    expect(tarjetaCredito.queryAll((n) => n.type === 'RNSVGSvgView').length).toBeGreaterThan(0);
    expect(tarjetaContado.queryAll((n) => n.type === 'RNSVGSvgView').length).toBeGreaterThan(0);
  });

  test('VTA-05: «Nueva venta» ofrece A crédito y Al contado, y navega a cada formulario', async () => {
    const { vista } = await montar();

    expect(vista.queryByLabelText('Registrar venta a crédito')).not.toBeOnTheScreen();
    expect(vista.queryByLabelText('Registrar venta al contado')).not.toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Nueva venta' }));
    });

    // Ambas opciones se ofrecen a la vez.
    expect(vista.getByRole('button', { name: 'Registrar venta a crédito' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Registrar venta al contado' })).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Registrar venta al contado' }));
    });
    expect(push).toHaveBeenCalledWith('/ventas/nueva-contado');

    // Al elegir una opción el menú se cierra; se reabre para verificar la otra ruta.
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Nueva venta' }));
    });
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Registrar venta a crédito' }));
    });
    expect(push).toHaveBeenCalledWith('/ventas/nueva');
  });

  test('RF-19 CA2/VTA-08: el resumen de filtros activos se muestra y se puede quitar', async () => {
    const { vista, vm } = await montar({
      ventas: [CONTADO_PAGADA],
      visibles: [CONTADO_PAGADA],
      filtrosActivos: true,
      resumenFiltros: 'Al contado · Pagada',
      limpiarFiltrosDetallados: jest.fn(),
    });

    expect(vista.getByText('Al contado · Pagada')).toBeOnTheScreen();
    fireEvent.press(vista.getByRole('button', { name: 'Quitar filtros' }));
    expect(vm.limpiarFiltrosDetallados).toHaveBeenCalledTimes(1);
  });

  test('RF-19 CA2/VTA-08: sin resultados con filtros detallados muestra el vacío filtrado', async () => {
    const { vista } = await montar({
      ventas: [CONTADO_PAGADA],
      visibles: [],
      filtro: 'todas',
      busqueda: '',
      filtrosActivos: true,
      resumenFiltros: 'A crédito · Vencida',
    });

    expect(vista.getByText('No hay ventas con este filtro.')).toBeOnTheScreen();
  });

  test('RF-19 CA2/VTA-08: sin filtros activos no se muestra el resumen', async () => {
    const { vista } = await montar({ ventas: [CREDITO_ABONADA], visibles: [CREDITO_ABONADA] });

    expect(vista.queryByRole('button', { name: 'Quitar filtros' })).toBeNull();
  });
});
