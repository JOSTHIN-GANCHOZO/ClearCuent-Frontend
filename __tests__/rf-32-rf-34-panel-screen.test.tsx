import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import type { CuotaAtencion } from '@/db/panel.repository';
import { PanelScreen } from '@/features/panel/components/PanelScreen';
import {
  usePanelViewModel,
  type PanelViewModel,
} from '@/features/panel/hooks/usePanelViewModel';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/features/panel/hooks/usePanelViewModel', () => ({
  usePanelViewModel: jest.fn(),
}));
jest.mock('@/shared/components/BarraInferiorContext', () => ({
  useBarraInferior: () => ({ altura: 92, oculta: false, setOculta: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual<typeof import('react-native-safe-area-context')>(
    'react-native-safe-area-context',
  );
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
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

const usarVm = usePanelViewModel as jest.MockedFunction<typeof usePanelViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;

const cuota = (cambios: Partial<CuotaAtencion> = {}): CuotaAtencion => ({
  id: 'c-1',
  ventaId: 'v-1',
  clienteNombre: 'Ana Cliente',
  fechaVencimiento: '2026-12-07',
  numero: 1,
  monto: 2500,
  montoPagado: 0,
  saldo: 2500,
  ...cambios,
});

const vm = (cambios: Partial<PanelViewModel> = {}): PanelViewModel => ({
  periodo: 'hoy',
  cambiarPeriodo: jest.fn(),
  personalizado: { desde: '2026-12-09', hasta: '2026-12-09' },
  cambiarPersonalizado: jest.fn(),
  rango: { desde: '2026-12-09', hasta: '2026-12-09' },
  errorRango: false,
  hoy: '2026-12-09',
  indicadores: {
    ventas: 10000,
    cobrado: 3500,
    deuda: 6500,
    efectivo: 2000,
    transferencia: 1500,
  },
  cuotas: { hoy: [], proximas: [], vencidas: [] },
  cargando: false,
  error: false,
  sincronizando: false,
  errorSync: false,
  cargar: jest.fn(async () => undefined),
  sincronizar: jest.fn(async () => undefined),
  ...cambios,
});

async function montar(cambios: Partial<PanelViewModel> = {}) {
  const modelo = vm(cambios);
  usarVm.mockReturnValue(modelo);
  return { vista: await render(<PanelScreen />), modelo };
}

describe('RF-32/RF-33/RF-34/RF-35 — Panel funcional', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => cleanup());

  test('RF-32 CA1/CA4/CA6: muestra indicadores, deuda y desglose efectivo/transferencia', async () => {
    const { vista } = await montar();

    expect(vista.getByRole('header', { name: 'Panel' })).toBeOnTheScreen();
    expect(vista.getByText('Resumen de tu negocio')).toBeOnTheScreen();
    expect(vista.getByText('Ventas')).toBeOnTheScreen();
    expect(vista.getByText('Dinero cobrado')).toBeOnTheScreen();
    expect(vista.getByText('Por cobrar')).toBeOnTheScreen();
    expect(vista.getByText('Deuda pendiente total')).toBeOnTheScreen();
    expect(vista.getByText('Gastos')).toBeOnTheScreen();
    expect(vista.getByText('Inversiones')).toBeOnTheScreen();
    expect(vista.getAllByText('$0,00').length).toBeGreaterThanOrEqual(2);
    expect(vista.getByText('$100,00')).toBeOnTheScreen();
    expect(vista.getByText('$35,00')).toBeOnTheScreen();
    expect(vista.getByText('$65,00')).toBeOnTheScreen();
    expect(vista.getByText('Efectivo')).toBeOnTheScreen();
    expect(vista.getByText('$20,00')).toBeOnTheScreen();
    expect(vista.getByText('Transferencia')).toBeOnTheScreen();
    expect(vista.getByText('$15,00')).toBeOnTheScreen();
  });

  test('RF-33 CA1: el selector de periodo cambia Hoy/Semana/Mes/Personalizado', async () => {
    const { vista, modelo } = await montar();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Periodo Semana' }));
      fireEvent.press(vista.getByRole('button', { name: 'Periodo Mes' }));
      fireEvent.press(vista.getByRole('button', { name: 'Periodo Personalizado' }));
    });
    expect(modelo.cambiarPeriodo).toHaveBeenCalledWith('semana');
    expect(modelo.cambiarPeriodo).toHaveBeenCalledWith('mes');
    expect(modelo.cambiarPeriodo).toHaveBeenCalledWith('personalizado');
  });

  test('RF-33 CA2: Personalizado muestra fechas y avisa de un rango inválido', async () => {
    const { vista, modelo } = await montar({
      periodo: 'personalizado',
      personalizado: { desde: '2026-12-10', hasta: '2026-12-01' },
      errorRango: true,
    });

    expect(vista.getByText('La fecha inicial no puede ser posterior a la final.')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Elegir fecha inicial' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Elegir fecha final' })).toBeOnTheScreen();

    fireEvent.press(vista.getByRole('button', { name: 'Elegir fecha inicial' }));
    await waitFor(() =>
      expect(vista.getByRole('button', { name: 'date-picker' })).toBeOnTheScreen(),
    );
    fireEvent.press(vista.getByRole('button', { name: 'date-picker' }));
    expect(modelo.cambiarPersonalizado).toHaveBeenCalledWith({
      desde: '2026-12-03',
      hasta: '2026-12-01',
    });
  });

  test('RF-34 CA1/CA2: agrupa cuotas y al tocarlas navega a registrar abono', async () => {
    const { vista } = await montar({
      cuotas: {
        vencidas: [
          cuota({ id: 'c-vencida', ventaId: 'v-vencida', clienteNombre: 'Ana Vencida' }),
        ],
        hoy: [cuota({ id: 'c-hoy', ventaId: 'v-hoy', clienteNombre: 'Beto Hoy' })],
        proximas: [
          cuota({
            id: 'c-proxima',
            ventaId: 'v-proxima',
            clienteNombre: 'Carla Próxima',
            fechaVencimiento: '2026-12-10',
          }),
        ],
      },
    });

    // El resumen de cuotas actúa como selector: una sola lista debajo evita
    // repetir la misma información dos veces.
    expect(vista.getByRole('button', { name: 'Hoy: 1 cuota' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Próximas: 1 cuota' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Vencidas: 1 cuota' })).toBeOnTheScreen();

    // Por defecto se abre el grupo más urgente con cuotas (vencidas).
    expect(
      vista.getByRole('button', { name: 'Vencidas: 1 cuota', selected: true }),
    ).toBeOnTheScreen();
    expect(
      vista.getByRole('button', { name: 'Hoy: 1 cuota', selected: false }),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(
        vista.getByRole('button', { name: /Cuota 1 de Ana Vencida, vence/ }),
      );
    });
    expect(push).toHaveBeenCalledWith('/abonos/v-vencida/registrar' as never);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Hoy: 1 cuota' }));
    });
    expect(
      vista.getByRole('button', { name: 'Hoy: 1 cuota', selected: true }),
    ).toBeOnTheScreen();
    // Una sola lista: al cambiar de grupo desaparece la del grupo anterior.
    expect(vista.queryByRole('button', { name: /Cuota 1 de Ana Vencida, vence/ })).toBeNull();
    expect(vista.getByRole('button', { name: /Cuota 1 de Beto Hoy, vence/ })).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: /Cuota 1 de Beto Hoy, vence/ }));
    });
    expect(push).toHaveBeenCalledWith('/abonos/v-hoy/registrar' as never);
  });

  test('RF-35: el acceso a historial abre /panel/historial', async () => {
    const { vista } = await montar();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Ver todo el historial de movimientos' }));
    });
    expect(push).toHaveBeenCalledWith('/panel/historial' as never);
  });

  test('RF-32 CA5: estado de carga inicial', async () => {
    const { vista } = await montar({
      indicadores: { ventas: 0, cobrado: 0, deuda: 0, efectivo: 0, transferencia: 0 },
      cargando: true,
    });
    expect(vista.getByText('Preparando el panel')).toBeOnTheScreen();
  });

  test('RF-32 CA5: estado vacío sin movimientos', async () => {
    const { vista } = await montar({
      indicadores: { ventas: 0, cobrado: 0, deuda: 0, efectivo: 0, transferencia: 0 },
      cuotas: { hoy: [], proximas: [], vencidas: [] },
    });
    expect(vista.getByText('No hay cuotas que vencen hoy.')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Hoy: 0 cuotas' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Próximas: 0 cuotas' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Vencidas: 0 cuotas' })).toBeOnTheScreen();
    // Una sola lista: al cambiar de grupo se muestra su propio mensaje.
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Vencidas: 0 cuotas' }));
    });
    expect(vista.getByText('No hay cuotas vencidas.')).toBeOnTheScreen();
    expect(vista.queryByText('No hay cuotas que vencen hoy.')).toBeNull();
  });

  test('RF-32 CA5: estado de error con reintento', async () => {
    const { vista, modelo } = await montar({ error: true });
    expect(vista.getByText('No pudimos cargar el panel.')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    });
    expect(modelo.cargar).toHaveBeenCalled();
  });

  test('RF-49: indica sincronización y permite reintentar si falló', async () => {
    const { vista, modelo } = await montar({ sincronizando: true });
    expect(vista.getByText('Sincronizando datos…')).toBeOnTheScreen();
    await cleanup();

    const reintento = await montar({ errorSync: true });
    await act(async () => {
      fireEvent.press(reintento.vista.getByText('No pudimos sincronizar · Reintentar'));
    });
    expect(reintento.modelo.sincronizar).toHaveBeenCalled();
  });
});
