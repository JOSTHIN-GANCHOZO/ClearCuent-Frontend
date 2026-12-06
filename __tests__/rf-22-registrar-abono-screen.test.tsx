import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';
import { RegistrarAbonoScreen } from '@/features/abonos/components/RegistrarAbonoScreen';
import { useRegistrarAbonoViewModel } from '@/features/abonos/hooks/useRegistrarAbonoViewModel';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('@/features/abonos/hooks/useRegistrarAbonoViewModel', () => ({
  useRegistrarAbonoViewModel: jest.fn(),
}));
const usarVm = useRegistrarAbonoViewModel as jest.MockedFunction<typeof useRegistrarAbonoViewModel>;
const vm = (extra: Record<string, unknown> = {}) => ({
  credito: {
    id: 'v',
    clienteNombre: 'Cliente sintético',
    total: 5000,
    pagado: 4000,
    saldo: 1000,
    estado: 'abonada',
    estadoSync: 'pendiente',
    cuotas: [
      { id: 'c1', numero: 1, fechaVencimiento: '2026-12-01', monto: 1500, montoPagado: 1500, estado: 'pagada' as const },
      { id: 'c2', numero: 2, fechaVencimiento: '2027-01-01', monto: 1500, montoPagado: 1500, estado: 'pagada' as const },
    ],
    historial: [],
  },
  cargando: false,
  errorCarga: false,
  monto: 1000,
  setMonto: jest.fn(),
  metodoPago: 'efectivo' as const,
  setMetodoPago: jest.fn(),
  referencia: '',
  setReferencia: jest.fn(),
  fecha: '2026-12-05',
  guardando: false,
  resultado: null,
  errorMonto: null,
  valido: true,
  confirmar: jest.fn(async () => true),
  cargar: jest.fn(),
  ...extra,
}) as unknown as ReturnType<typeof useRegistrarAbonoViewModel>;

describe('RF-22 — pantalla de registro de abono', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  test('RF-22 CA3/CA4: muestra saldo, monto y métodos de pago', async () => {
    usarVm.mockReturnValue(vm());
    const vista = await render(<RegistrarAbonoScreen ventaId="v" />);
    expect(vista.getByText('Registrar abono')).toBeOnTheScreen();
    expect(vista.getByText('$10,00')).toBeOnTheScreen();
    expect(vista.getByText('Efectivo')).toBeOnTheScreen();
    expect(vista.getByText('Transferencia')).toBeOnTheScreen();
    expect(vista.getByText('Revisar abono')).toBeOnTheScreen();
  });

  test('RF-22 CA1: revisa antes de confirmar y vuelve al detalle al guardar', async () => {
    const estado = vm();
    usarVm.mockReturnValue(estado);
    const vista = await render(<RegistrarAbonoScreen ventaId="v" />);

    await act(async () => {
      fireEvent.press(vista.getByText('Revisar abono'));
    });
    expect(estado.confirmar).not.toHaveBeenCalled();
    expect(vista.getByText('Revisa antes de confirmar')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByText('Confirmar abono'));
    });
    expect(estado.confirmar).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('RF-22 CA2: no permite revisar sin un monto válido', async () => {
    usarVm.mockReturnValue(vm({ monto: 0, errorMonto: 'Ingresa un monto mayor que cero.', valido: false }));
    const vista = await render(<RegistrarAbonoScreen ventaId="v" />);
    fireEvent.press(vista.getByText('Revisar abono'));
    expect(vista.queryByText('Revisa antes de confirmar')).toBeNull();
  });

  test('RF-22 CA3: muestra la referencia cuando el método es transferencia', async () => {
    usarVm.mockReturnValue(vm({ metodoPago: 'transferencia' }));
    const vista = await render(<RegistrarAbonoScreen ventaId="v" />);
    expect(vista.getByText('Referencia opcional')).toBeOnTheScreen();
  });
});
