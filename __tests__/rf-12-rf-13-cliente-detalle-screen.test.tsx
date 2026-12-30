import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import { ClienteDetalleScreen } from '@/features/clientes/components/ClienteDetalleScreen';
import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';
import type { CreditoActivoCliente, EventoHistorialCliente } from '@/db/clientes.repository';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/features/clientes/hooks/useClienteViewModel', () => ({
  useClienteViewModel: jest.fn(),
}));

const usarCliente = useClienteViewModel as jest.MockedFunction<typeof useClienteViewModel>;
const push = router.push as jest.MockedFunction<typeof router.push>;
const cargar = jest.fn(async () => undefined);
const cambiarRecordatorios = jest.fn(async (_activos: boolean) => undefined);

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
};

const RESUMEN = { saldoPendiente: 9000, ultimaActividad: '2026-12-01', creditos: 1 };

const CREDITO: CreditoActivoCliente = {
  ventaId: 'vA',
  fecha: '2026-12-01',
  total: 10000,
  saldo: 9000,
  cuotasPendientes: 2,
  proximaCuota: { numero: 1, fechaVencimiento: '2026-12-05', pendiente: 4000 },
  datosIncompletos: false,
};

const CREDITO_INCOMPLETO: CreditoActivoCliente = {
  ...CREDITO,
  ventaId: 'vC',
  fecha: '2026-11-01',
  datosIncompletos: true,
  cuotasPendientes: 0,
  proximaCuota: null,
};

const evento = (cambios: Partial<EventoHistorialCliente>): EventoHistorialCliente => ({
  id: 'vA',
  tipo: 'venta',
  ventaId: 'vA',
  fecha: '2026-12-01',
  creadoEn: '2026-12-01T10:00:00.000Z',
  importe: 10000,
  estado: 'abonada',
  esAnulado: false,
  motivoAnulacion: null,
  tipoPago: null,
  metodoPago: null,
  referencia: null,
  codigoComprobante: null,
  codigoProvisional: 'P-000001',
  ...cambios,
});

type EstadoListo = Extract<ReturnType<typeof useClienteViewModel>['estado'], { tipo: 'listo' }>;

function configurar(cambios: Partial<EstadoListo> = {}) {
  usarCliente.mockReturnValue({
    cargar,
    cambiarRecordatorios,
    estado: {
      tipo: 'listo',
      cliente: CLIENTE,
      resumen: RESUMEN,
      creditos: [CREDITO],
      historial: [evento({})],
      clasificacion: { estado: 'en_mora', detalle: 'Tiene una cuota vencida sin pagar.' },
      online: true,
      guardandoRecordatorios: false,
      errorRecordatorios: null,
      ...cambios,
    },
  });
}

describe('RF-12/RF-13 — detalle del cliente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    configurar();
  });

  afterEach(async () => cleanup());

  test('RF-13 CA1: muestra la insignia de estado y las secciones de RF-12', async () => {
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    expect(vista.getByText('En mora')).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Créditos' }));
    expect(vista.getByText('Créditos activos')).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Historial' }));
    expect(vista.getAllByText('Historial').length).toBeGreaterThanOrEqual(1);
  });

  test('RF-12 CA2/CA3: estados vacíos cuando no hay créditos ni movimientos', async () => {
    configurar({ creditos: [], historial: [] });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    await fireEvent.press(vista.getByRole('button', { name: 'Créditos' }));
    expect(vista.getByText('Sin créditos activos')).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Historial' }));
    expect(vista.getByText('Sin movimientos')).toBeOnTheScreen();
  });

  test('RF-12 CA3: un crédito sin cronograma se marca «Datos incompletos»', async () => {
    configurar({ creditos: [CREDITO_INCOMPLETO] });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    await fireEvent.press(vista.getByRole('button', { name: 'Créditos' }));
    expect(vista.getByText('Datos incompletos')).toBeOnTheScreen();
    expect(vista.getByLabelText(/Crédito del .*datos incompletos/)).toBeOnTheScreen();
  });

  test('RF-12 CA3: tocar el crédito abre el detalle de la venta', async () => {
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    await fireEvent.press(vista.getByRole('button', { name: 'Créditos' }));
    await act(async () => {
      fireEvent.press(vista.getByLabelText(/Crédito del 01\/12\/2026/));
    });
    expect(push).toHaveBeenCalledWith('/ventas/vA');
  });

  test('RF-12 CA2: un abono abre su registro y una venta abre el detalle', async () => {
    configurar({
      historial: [
        evento({
          id: 'a1',
          tipo: 'pago',
          tipoPago: 'abono',
          metodoPago: 'efectivo',
          importe: 1500,
          fecha: '2026-12-02',
          estado: 'vigente',
        }),
        evento({ id: 'vA' }),
      ],
    });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    await fireEvent.press(vista.getByRole('button', { name: 'Historial' }));
    await act(async () => {
      fireEvent.press(vista.getByLabelText(/^Abono, 02\/12\/2026/));
    });
    expect(push).toHaveBeenCalledWith('/abonos/vA');

    await act(async () => {
      fireEvent.press(vista.getByLabelText(/^Venta, 01\/12\/2026/));
    });
    expect(push).toHaveBeenCalledWith('/ventas/vA');
  });

  test('RF-12 CA2: un movimiento anulado se muestra con su motivo', async () => {
    configurar({
      historial: [
        evento({
          id: 'vAnulada',
          ventaId: 'vAnulada',
          estado: 'anulada',
          esAnulado: true,
          motivoAnulacion: 'Error de registro',
        }),
      ],
    });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    await fireEvent.press(vista.getByRole('button', { name: 'Historial' }));
    expect(vista.getByText(/Anulado · Error de registro/)).toBeOnTheScreen();
  });

  test('RF-13 CA1: un cliente sin deuda se muestra Al día', async () => {
    configurar({
      resumen: { saldoPendiente: 0, ultimaActividad: null, creditos: 0 },
      creditos: [],
      historial: [],
      clasificacion: { estado: 'al_dia', detalle: 'Sin cuotas pendientes.' },
    });
    const vista = await render(<ClienteDetalleScreen id={CLIENTE.id} />);

    expect(vista.getAllByText('Al día').length).toBeGreaterThanOrEqual(1);
  });
});
