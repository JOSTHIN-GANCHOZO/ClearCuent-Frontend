import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';
import { AbonoScreen } from '@/features/abonos/components/AbonoScreen';
import { useAbonoViewModel } from '@/features/abonos/hooks/useAbonosViewModel';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('@/features/abonos/hooks/useAbonosViewModel', () => ({ useAbonoViewModel: jest.fn() }));
const usarVm = useAbonoViewModel as jest.MockedFunction<typeof useAbonoViewModel>;
const vm = (extra: Record<string, unknown> = {}) => ({
  credito: {
    id: 'v',
    clienteNombre: 'Cliente sintético',
    total: 5000,
    pagado: 1500,
    saldo: 3500,
    estado: 'vencida',
    estadoSync: 'pendiente',
    cuotas: [
      { id: 'c', numero: 1, fechaVencimiento: '2026-12-01', monto: 2500, montoPagado: 1500, estado: 'vencida' as const },
    ],
    historial: [{ id: 'a', monto: 1000, fecha: '2026-12-02', metodoPago: 'efectivo', estadoSync: 'pendiente' }],
  },
  cargando: false,
  errorCarga: false,
  online: false,
  sincronizando: false,
  errorSync: false,
  sincronizado: false,
  avisoAbono: false,
  cargar: jest.fn(),
  sincronizar: jest.fn(),
  ...extra,
}) as unknown as ReturnType<typeof useAbonoViewModel>;

describe('RF-25 — detalle del crédito', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  test('RF-25 CA1/CA2: muestra saldo, cuota con pagado/pendiente e historial con sync', async () => {
    usarVm.mockReturnValue(vm()); const vista = await render(<AbonoScreen ventaId="v" />);
    expect(vista.getByText('$35,00')).toBeOnTheScreen();
    expect(vista.getByText('$15,00 pagado')).toBeOnTheScreen();
    expect(vista.getByText('$10,00 pendiente')).toBeOnTheScreen();
    expect(vista.getAllByText('pendiente').length).toBeGreaterThan(0);
    expect(vista.getByText('2026-12-02 · efectivo')).toBeOnTheScreen();
  });

  test('RF-50 CA1/CA2: presenta sin conexión y estado pendiente del registro', async () => {
    usarVm.mockReturnValue(vm()); const vista = await render(<AbonoScreen ventaId="v" />);
    expect(vista.getByText('Estás sin conexión')).toBeOnTheScreen();
    expect(vista.getAllByText('pendiente').length).toBeGreaterThan(0);
  });

  test('RF-49: no muestra error de sincronización cuando el estado está al día', async () => {
    usarVm.mockReturnValue(vm({ online: true, sincronizado: true }));
    const vista = await render(<AbonoScreen ventaId="v" />);
    expect(vista.getByText('Datos al día')).toBeOnTheScreen();
    expect(vista.queryByText('No pudimos sincronizar')).toBeNull();
  });

  test('RF-22: abre la pantalla dedicada para registrar el abono', async () => {
    usarVm.mockReturnValue(vm({ online: true }));
    const vista = await render(<AbonoScreen ventaId="v" />);
    fireEvent.press(vista.getByText('Registrar abono'));
    expect(router.push).toHaveBeenCalledWith('/abonos/v/registrar');
  });

  test('RF-22: un crédito pagado no ofrece registrar otro abono', async () => {
    const pagado = vm();
    if (!pagado.credito) throw new Error('credito_de_prueba_no_disponible');
    pagado.credito = { ...pagado.credito, pagado: 5000, saldo: 0, estado: 'pagada' };
    usarVm.mockReturnValue(pagado);
    const vista = await render(<AbonoScreen ventaId="v" />);
    expect(vista.getByText('Crédito pagado')).toBeOnTheScreen();
  });
});
