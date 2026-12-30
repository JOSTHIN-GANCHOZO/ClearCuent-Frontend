import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { ClienteDetalleScreen } from '@/features/clientes/components/ClienteDetalleScreen';
import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock('@/features/clientes/hooks/useClienteViewModel', () => ({
  useClienteViewModel: jest.fn(),
}));

const usarCliente = useClienteViewModel as jest.MockedFunction<typeof useClienteViewModel>;
const cambiarRecordatorios = jest.fn(async (_activos: boolean) => undefined);
const cargar = jest.fn(async () => undefined);

const CLIENTE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana Pérez',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-05T10:00:00.000Z',
  actualizadoEn: '2026-12-05T10:00:00.000Z',
  estadoSync: 'sincronizado' as const,
};

const RESUMEN = { saldoPendiente: 12000, ultimaActividad: '2026-12-05T10:00:00.000Z', creditos: 1 };

function configurar(
  cambios: Partial<Extract<ReturnType<typeof useClienteViewModel>['estado'], { tipo: 'listo' }>> = {},
) {
  usarCliente.mockReturnValue({
    cargar,
    cambiarRecordatorios,
    estado: {
      tipo: 'listo',
      cliente: CLIENTE,
      resumen: RESUMEN,
      online: true,
      guardandoRecordatorios: false,
      errorRecordatorios: null,
      ...cambios,
    },
  });
}

describe('RF-14 — recordatorios en el perfil del cliente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    configurar();
  });

  afterEach(async () => cleanup());

  test('CA1: muestra el estado activo y permite solicitar la pausa', async () => {
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Recordatorios' }));
    const interruptor = vista.getByRole('switch', { name: 'Recordatorios de cobro' });

    expect(vista.getByText('Activos')).toBeOnTheScreen();
    expect(vista.getByText('Recibirás avisos para las cuotas de este cliente.')).toBeOnTheScreen();
    expect(interruptor).toHaveProp('value', true);
    fireEvent(interruptor, 'valueChange', false);
    expect(cambiarRecordatorios).toHaveBeenCalledWith(false);
  });

  test('CA2: presenta el estado pausado confirmado', async () => {
    configurar({ cliente: { ...CLIENTE, recordatoriosActivos: false } });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Recordatorios' }));

    expect(vista.getByText('Pausados')).toBeOnTheScreen();
    expect(vista.getByText('No se generarán avisos para este cliente.')).toBeOnTheScreen();
    expect(vista.getByRole('switch', { name: 'Recordatorios de cobro' })).toHaveProp(
      'value',
      false,
    );
  });

  test('CA3: sin conexión conserva el estado y bloquea el interruptor', async () => {
    configurar({ online: false });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Recordatorios' }));
    const interruptor = vista.getByRole('switch', { name: 'Recordatorios de cobro' });

    expect(interruptor).toBeDisabled();
    expect(interruptor).toHaveProp('value', true);
    expect(vista.getByText(/necesitas internet para editar sus datos o cambiar/)).toBeOnTheScreen();
  });

  test('mientras guarda sustituye el interruptor y evita otra pulsación', async () => {
    configurar({ guardandoRecordatorios: true });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Recordatorios' }));

    expect(vista.getByLabelText('Guardando recordatorios')).toBeOnTheScreen();
    expect(vista.queryByRole('switch', { name: 'Recordatorios de cobro' })).not.toBeOnTheScreen();
  });

  test('un fallo conserva el estado anterior y ofrece reintento', async () => {
    configurar({ errorRecordatorios: 'No pudimos guardar el cambio. Inténtalo nuevamente.' });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);
    await fireEvent.press(vista.getByRole('button', { name: 'Recordatorios' }));

    expect(vista.getByRole('switch', { name: 'Recordatorios de cobro' })).toHaveProp('value', true);
    fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    expect(cambiarRecordatorios).toHaveBeenCalledWith(false);
  });
});
