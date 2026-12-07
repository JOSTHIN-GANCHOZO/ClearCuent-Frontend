import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { ClienteResumen } from '@/db/clientes.repository';
import { listarClientes } from '@/db/clientes.repository';
import { HojaFiltrosVenta } from '@/features/ventas/components/HojaFiltrosVenta';
import { FILTROS_DETALLADOS_INICIALES } from '@/features/ventas/hooks/useListaVentasViewModel';

jest.mock('@/db/clientes.repository', () => ({ listarClientes: jest.fn() }));

const listar = listarClientes as jest.MockedFunction<typeof listarClientes>;

const ANA: ClienteResumen = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana Cliente',
  telefono: '+593999999999',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-01T00:00:00.000Z',
  actualizadoEn: '2026-12-01T00:00:00.000Z',
  estadoSync: 'sincronizado',
  saldoPendiente: 0,
  ultimaActividad: null,
};

async function montar() {
  const onAplicar = jest.fn();
  const onCerrar = jest.fn();
  const vista = await render(
    <HojaFiltrosVenta
      valorInicial={FILTROS_DETALLADOS_INICIALES}
      onAplicar={onAplicar}
      onCerrar={onCerrar}
    />,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(vista.getByText('Ana Cliente')).toBeOnTheScreen();
  return { vista, onAplicar, onCerrar };
}

const pulsar = async (vista: Awaited<ReturnType<typeof montar>>['vista'], nombre: string) => {
  await act(async () => {
    fireEvent.press(vista.getByRole('button', { name: nombre }));
  });
};

const elegir = async (
  vista: Awaited<ReturnType<typeof montar>>['vista'],
  nombre: string | RegExp,
) => {
  await act(async () => {
    fireEvent.press(vista.getByRole('radio', { name: nombre }));
  });
};

describe('RF-19 CA2 / B-2 — hoja de filtros detallados', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listar.mockResolvedValue([ANA]);
  });

  afterEach(async () => cleanup());

  test('B-2: «Aplicar filtros» aplica el borrador seleccionado', async () => {
    const { vista, onAplicar } = await montar();

    await elegir(vista, 'Al contado');
    await elegir(vista, 'Pagada');
    await pulsar(vista, 'Aplicar filtros');

    expect(onAplicar).toHaveBeenCalledWith(
      expect.objectContaining({ modalidad: 'contado', estado: 'pagada' }),
    );
  });

  test('B-2: «Limpiar» solo resetea el borrador y Aplicar envía los filtros iniciales', async () => {
    const { vista, onAplicar } = await montar();

    await elegir(vista, 'A crédito');
    await elegir(vista, 'Vencida');
    await pulsar(vista, 'Limpiar');

    expect(onAplicar).not.toHaveBeenCalled();

    await pulsar(vista, 'Aplicar filtros');
    expect(onAplicar).toHaveBeenCalledWith(FILTROS_DETALLADOS_INICIALES);
  });

  test('B-2: «Cerrar» descarta el borrador sin aplicarlo', async () => {
    const { vista, onAplicar, onCerrar } = await montar();

    await elegir(vista, 'Al contado');
    await pulsar(vista, 'Cerrar');

    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(onAplicar).not.toHaveBeenCalled();
  });

  test('RF-19 CA2: el cliente se aplica por id y nombre desde el selector', async () => {
    const { vista, onAplicar } = await montar();

    await elegir(vista, /Ana Cliente/);
    await pulsar(vista, 'Aplicar filtros');

    expect(onAplicar).toHaveBeenCalledWith(
      expect.objectContaining({ clienteId: ANA.id, clienteNombre: 'Ana Cliente' }),
    );
  });

  test('B-2: aplicar tras Limpiar no conserva el estado anterior', async () => {
    const { vista, onAplicar } = await montar();

    await elegir(vista, 'Al contado');
    await pulsar(vista, 'Limpiar');
    await pulsar(vista, 'Aplicar filtros');

    expect(onAplicar).toHaveBeenCalledWith(
      expect.objectContaining({ modalidad: 'todas', estado: 'todos' }),
    );
  });
});
