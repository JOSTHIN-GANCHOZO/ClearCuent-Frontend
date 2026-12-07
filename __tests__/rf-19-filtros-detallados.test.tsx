import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { listarVentas, type VentaLista } from '@/db/ventas.repository';
import {
  coincideFiltrosDetallados,
  FILTROS_DETALLADOS_INICIALES,
  hayFiltrosDetallados,
  useListaVentasViewModel,
  type FiltrosDetallados,
} from '@/features/ventas/hooks/useListaVentasViewModel';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/ventas.repository', () => ({ listarVentas: jest.fn() }));

const listar = listarVentas as jest.MockedFunction<typeof listarVentas>;

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const venta = (cambios: Partial<VentaLista> = {}): VentaLista => ({
  id: '11111111-1111-4111-8111-111111111111',
  clienteId: A,
  clienteNombre: 'Ana Abonada',
  modalidad: 'contado',
  fecha: '2026-12-05',
  total: 1000,
  saldo: 0,
  pagado: 1000,
  estado: 'pagada',
  estadoSync: 'sincronizado',
  ...cambios,
});

const filtros = (cambios: Partial<FiltrosDetallados> = {}): FiltrosDetallados => ({
  ...FILTROS_DETALLADOS_INICIALES,
  ...cambios,
});

describe('RF-19 CA2 — filtros detallados combinados (VTA-08)', () => {
  test('RF-19 CA2: modalidad, estado, cliente y rango se combinan con AND', () => {
    const muestra = venta();
    const todas = filtros({
      modalidad: 'contado',
      estado: 'pagada',
      clienteId: A,
      desde: '2026-12-01',
      hasta: '2026-12-10',
    });
    expect(coincideFiltrosDetallados(muestra, todas)).toBe(true);

    expect(coincideFiltrosDetallados(muestra, { ...todas, modalidad: 'credito' })).toBe(false);
    expect(coincideFiltrosDetallados(muestra, { ...todas, estado: 'pendiente' })).toBe(false);
    expect(coincideFiltrosDetallados(muestra, { ...todas, clienteId: B })).toBe(false);
    expect(coincideFiltrosDetallados(muestra, { ...todas, desde: '2026-12-06' })).toBe(false);
    expect(coincideFiltrosDetallados(muestra, { ...todas, hasta: '2026-12-04' })).toBe(false);
  });

  test('RF-19 CA2: el cliente se filtra por clienteId real, no por texto', () => {
    // Mismo nombre, distinto id: no coincide.
    const otra = venta({ clienteId: B, clienteNombre: 'Ana Abonada' });
    expect(coincideFiltrosDetallados(otra, filtros({ clienteId: A, clienteNombre: 'Otro nombre' }))).toBe(false);
    // Mismo id, nombre mostrado distinto: coincide (el nombre no filtra).
    const misma = venta({ clienteId: A, clienteNombre: 'Otro nombre' });
    expect(coincideFiltrosDetallados(misma, filtros({ clienteId: A, clienteNombre: 'Ana Abonada' }))).toBe(true);
  });

  test.each([
    ['desde igual a la fecha', { desde: '2026-12-05' }, true],
    ['hasta igual a la fecha', { hasta: '2026-12-05' }, true],
    ['desde el día siguiente', { desde: '2026-12-06' }, false],
    ['hasta el día anterior', { hasta: '2026-12-04' }, false],
  ])('RF-19 CA2: rango inclusivo en los extremos (%s)', (_caso, cambio, esperado) => {
    expect(coincideFiltrosDetallados(venta(), filtros(cambio))).toBe(esperado);
  });

  test.each([
    ['todas', 'credito', true],
    ['todas', 'contado', true],
    ['contado', 'contado', true],
    ['contado', 'credito', false],
    ['credito', 'credito', true],
    ['credito', 'contado', false],
  ] as const)('RF-19 CA2: modalidad %s con venta %s → %s', (filtro, modalidad, esperado) => {
    expect(coincideFiltrosDetallados(venta({ modalidad }), filtros({ modalidad: filtro }))).toBe(esperado);
  });

  test('RF-19 CA2: hayFiltrosDetallados detecta cada criterio', () => {
    expect(hayFiltrosDetallados(FILTROS_DETALLADOS_INICIALES)).toBe(false);
    expect(hayFiltrosDetallados(filtros({ modalidad: 'contado' }))).toBe(true);
    expect(hayFiltrosDetallados(filtros({ estado: 'pagada' }))).toBe(true);
    expect(hayFiltrosDetallados(filtros({ clienteId: A }))).toBe(true);
    expect(hayFiltrosDetallados(filtros({ desde: '2026-12-01' }))).toBe(true);
    expect(hayFiltrosDetallados(filtros({ hasta: '2026-12-05' }))).toBe(true);
  });
});

describe('RF-19 CA2 — ViewModel de filtros detallados (VTA-08)', () => {
  afterEach(async () => cleanup());

  beforeEach(() => {
    jest.clearAllMocks();
    listar.mockResolvedValue([]);
  });

  const montar = async () => {
    const vista = await renderHook(() => useListaVentasViewModel());
    await act(async () => {
      await vista.result.current.cargar();
    });
    return vista;
  };

  test('RF-19 CA2: el resumen de filtros activos refleja cada criterio', async () => {
    const vista = await montar();
    expect(vista.result.current.filtrosActivos).toBe(false);
    expect(vista.result.current.resumenFiltros).toBe('');

    await act(() =>
      vista.result.current.aplicarFiltrosDetallados!(
        filtros({
          modalidad: 'contado',
          estado: 'pagada',
          clienteId: A,
          clienteNombre: 'Ana Abonada',
          desde: '2026-12-01',
          hasta: '2026-12-05',
        }),
      ),
    );
    expect(vista.result.current.filtrosActivos).toBe(true);
    expect(vista.result.current.resumenFiltros).toBe(
      'Al contado · Pagada · Ana Abonada · 2026-12-01–2026-12-05',
    );
  });

  test.each([
    [{ desde: '2026-12-01' }, '2026-12-01–Hoy'],
    [{ hasta: '2026-12-05' }, 'Inicio–2026-12-05'],
  ])('RF-19 CA2: resumen con un solo extremo de fecha', async (cambio, esperado) => {
    const vista = await montar();
    await act(() => vista.result.current.aplicarFiltrosDetallados!(filtros(cambio)));
    expect(vista.result.current.resumenFiltros).toBe(esperado);
  });

  test('RF-19 CA2: aplicar modalidad sincroniza el chip rápido sin duplicar', async () => {
    const vista = await montar();

    await act(() => vista.result.current.aplicarFiltrosDetallados!(filtros({ modalidad: 'contado' })));
    expect(vista.result.current.filtro).toBe('contado');

    await act(() => vista.result.current.aplicarFiltrosDetallados!(filtros({ modalidad: 'credito' })));
    expect(vista.result.current.filtro).toBe('credito');

    await act(() => vista.result.current.aplicarFiltrosDetallados!(filtros({ modalidad: 'todas' })));
    expect(vista.result.current.filtro).toBe('todas');
  });

  test('RF-19 CA2: modalidad «todas» no pisa un chip rápido que no es de modalidad', async () => {
    const vista = await montar();
    await act(() => vista.result.current.setFiltro('abonadas'));

    await act(() => vista.result.current.aplicarFiltrosDetallados!(filtros({ modalidad: 'todas' })));
    expect(vista.result.current.filtro).toBe('abonadas');
  });

  test('RF-19 CA2: limpiar filtros conserva búsqueda y chip rápido', async () => {
    const vista = await montar();
    await act(() => vista.result.current.setBusqueda('ana'));
    await act(() => vista.result.current.setFiltro('abonadas'));
    await act(() =>
      vista.result.current.aplicarFiltrosDetallados!(filtros({ estado: 'vencida', clienteId: A })),
    );

    await act(() => vista.result.current.limpiarFiltrosDetallados!());

    expect(vista.result.current.filtrosActivos).toBe(false);
    expect(vista.result.current.filtrosDetallados).toEqual(FILTROS_DETALLADOS_INICIALES);
    expect(vista.result.current.busqueda).toBe('ana');
    expect(vista.result.current.filtro).toBe('abonadas');
  });

  test('RF-19 CA2: limpiar un chip de modalidad lo devuelve a «todas»', async () => {
    const vista = await montar();
    await act(() => vista.result.current.setFiltro('contado'));
    await act(() => vista.result.current.limpiarFiltrosDetallados!());
    expect(vista.result.current.filtro).toBe('todas');
  });

  test('RF-19 CA2: los visibles aplican AND de chip rápido, filtros detallados y búsqueda', async () => {
    listar.mockResolvedValue([
      venta({ id: 'v1', clienteId: A, clienteNombre: 'Ana Abonada' }),
      venta({ id: 'v2', clienteId: B, clienteNombre: 'Beto Crédito', modalidad: 'credito', estado: 'abonada', pagado: 500, saldo: 500 }),
      venta({ id: 'v3', clienteId: A, clienteNombre: 'Ana Pendiente', estado: 'pendiente', pagado: 0, saldo: 1000 }),
    ]);
    const vista = await montar();

    await act(() => vista.result.current.setFiltro('contado'));
    await act(() =>
      vista.result.current.aplicarFiltrosDetallados!(
        filtros({
          modalidad: 'contado',
          estado: 'pagada',
          clienteId: A,
          desde: '2026-12-01',
          hasta: '2026-12-31',
        }),
      ),
    );
    await act(() => vista.result.current.setBusqueda('ana'));

    expect(vista.result.current.visibles.map((v) => v.id)).toEqual(['v1']);
  });
});
