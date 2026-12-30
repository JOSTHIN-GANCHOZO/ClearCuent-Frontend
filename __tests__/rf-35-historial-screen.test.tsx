import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import type { MovimientoHistorial } from '@/db/panel.repository';
import { HistorialScreen } from '@/features/panel/components/HistorialScreen';
import {
  useHistorialViewModel,
  type HistorialViewModel,
} from '@/features/panel/hooks/useHistorialViewModel';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));
jest.mock('@/features/panel/hooks/useHistorialViewModel', () => ({
  useHistorialViewModel: jest.fn(),
}));
jest.mock('@react-native-community/datetimepicker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: { onChange: (_evento: unknown, fecha: Date) => void }) =>
      React.createElement(
        Pressable,
        {
          accessibilityLabel: 'date-picker',
          accessibilityRole: 'button',
          onPress: () => props.onChange({}, new Date('2026-12-03T12:00:00')),
        },
        React.createElement(Text, null, 'date-picker'),
      ),
  };
});

const usarVm = useHistorialViewModel as jest.MockedFunction<typeof useHistorialViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;

const movimiento = (cambios: Partial<MovimientoHistorial> = {}): MovimientoHistorial => ({
  id: 'v-1',
  ventaId: 'v-1',
  clienteNombre: 'Ana Venta',
  fecha: '2026-12-05',
  creadoEn: '2026-12-05T10:00:00.000Z',
  importe: 10000,
  tipo: 'venta',
  estado: 'pendiente',
  esAnulado: false,
  codigoComprobante: null,
  codigoProvisional: 'P-000001',
  ...cambios,
});

const MOVIMIENTOS = [
  movimiento(),
  movimiento({
    id: 'v-2',
    ventaId: 'v-2',
    clienteNombre: 'Beto Anulado',
    fecha: '2026-12-04',
    importe: 5000,
    estado: 'anulada',
    esAnulado: true,
    codigoComprobante: '000123',
    codigoProvisional: null,
  }),
  movimiento({
    id: 'a-1',
    ventaId: 'v-1',
    clienteNombre: 'Ana Venta',
    fecha: '2026-12-06',
    importe: 1500,
    tipo: 'abono',
    estado: 'vigente',
    codigoProvisional: null,
  }),
  movimiento({
    id: 'a-2',
    ventaId: 'v-1',
    clienteNombre: 'Carla Abono',
    fecha: '2026-12-03',
    importe: 900,
    tipo: 'abono',
    estado: 'anulado',
    esAnulado: true,
    codigoProvisional: null,
  }),
];

const vm = (cambios: Partial<HistorialViewModel> = {}): HistorialViewModel => ({
  tipo: 'todos',
  cambiarTipo: jest.fn(),
  rango: { desde: '2026-12-01', hasta: '2026-12-09' },
  cambiarDesde: jest.fn(),
  cambiarHasta: jest.fn(),
  errorRango: false,
  movimientos: MOVIMIENTOS,
  cargando: false,
  error: false,
  cargar: jest.fn(async () => undefined),
  ...cambios,
});

async function montar(cambios: Partial<HistorialViewModel> = {}) {
  const modelo = vm(cambios);
  usarVm.mockReturnValue(modelo);
  return { vista: await render(<HistorialScreen />), modelo };
}

describe('RF-35 CA1-CA3 — pantalla de historial', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => cleanup());

  test('RF-35 CA1: lista ventas y abonos y marca los anulados', async () => {
    const { vista } = await montar();

    expect(vista.getByRole('header', { name: 'Historial' })).toBeOnTheScreen();
    expect(vista.getAllByText('Ana Venta').length).toBeGreaterThan(0);
    expect(vista.getByText('Beto Anulado')).toBeOnTheScreen();
    expect(vista.getByText('Carla Abono')).toBeOnTheScreen();
    expect(vista.getAllByText('Anulada').length).toBeGreaterThan(0);
    expect(vista.getAllByText('Anulado').length).toBeGreaterThan(0);
    expect(vista.getByText('P-000001')).toBeOnTheScreen();
    expect(vista.getByText('000123')).toBeOnTheScreen();
  });

  test('RF-35 CA2: los filtros de tipo llaman al ViewModel', async () => {
    const { vista, modelo } = await montar();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Filtrar Ventas' }));
      fireEvent.press(vista.getByRole('button', { name: 'Filtrar Abonos' }));
    });
    expect(modelo.cambiarTipo).toHaveBeenCalledWith('ventas');
    expect(modelo.cambiarTipo).toHaveBeenCalledWith('abonos');
  });

  test('RF-35 CA2: elegir fecha desde aplica el rango al ViewModel', async () => {
    const { vista, modelo } = await montar();

    fireEvent.press(vista.getByRole('button', { name: 'Elegir fecha desde' }));
    await waitFor(() =>
      expect(vista.getByRole('button', { name: 'date-picker' })).toBeOnTheScreen(),
    );
    fireEvent.press(vista.getByRole('button', { name: 'date-picker' }));
    expect(modelo.cambiarDesde).toHaveBeenCalledWith('2026-12-03');
  });

  test('RF-35 CA1: tocar una venta abre su detalle y un abono abre el crédito', async () => {
    const { vista } = await montar();

    await act(async () => {
      fireEvent.press(
        vista.getByRole('button', { name: /Venta de Ana Venta, 05\/12\/2026/ }),
      );
    });
    expect(push).toHaveBeenCalledWith('/ventas/v-1' as never);

    await act(async () => {
      fireEvent.press(
        vista.getByRole('button', { name: /Abono de Carla Abono, 03\/12\/2026/ }),
      );
    });
    expect(push).toHaveBeenCalledWith('/abonos/v-1' as never);
  });

  test('RF-35 CA3: las ventas ofrecen ver comprobante y los abonos no', async () => {
    const { vista } = await montar();

    const comprobantes = vista.getAllByRole('button', { name: /Ver comprobante de la venta/ });
    expect(comprobantes).toHaveLength(2);
    await act(async () => {
      fireEvent.press(comprobantes[0]!);
    });
    expect(push).toHaveBeenCalledWith('/ventas/v-1/comprobante' as never);
    expect(vista.queryByRole('button', { name: /Ver comprobante del abono/ })).toBeNull();
  });

  test('RF-35 CA2: estado de carga', async () => {
    const { vista } = await montar({ cargando: true, movimientos: MOVIMIENTOS });
    expect(vista.getByText('Cargando historial…')).toBeOnTheScreen();
  });

  test('RF-35 CA2: estado vacío', async () => {
    const { vista } = await montar({ movimientos: [] });
    expect(vista.getByText('No hay movimientos en este rango.')).toBeOnTheScreen();
  });

  test('RF-35 CA2: estado de error con reintento', async () => {
    const { vista, modelo } = await montar({ error: true, movimientos: [] });
    expect(vista.getByText('No pudimos cargar el historial.')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    });
    expect(modelo.cargar).toHaveBeenCalled();
  });

  test('RF-35 CA2: un rango inválido muestra el aviso', async () => {
    const { vista } = await montar({
      rango: { desde: '2026-12-10', hasta: '2026-12-01' },
      errorRango: true,
      movimientos: [],
    });
    expect(
      vista.getByText('La fecha inicial no puede ser posterior a la final.'),
    ).toBeOnTheScreen();
  });
});
