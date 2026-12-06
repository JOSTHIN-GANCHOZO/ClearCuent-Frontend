import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerCliente, obtenerResumenCliente } from '@/db/clientes.repository';
import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';
import {
  cambiarRecordatoriosClienteOnline,
  hayConexion,
} from '@/services/clientes.service';

type EfectoFoco = () => void | (() => void);
const mockUsarEfectoFoco = jest.fn<(efecto: EfectoFoco) => void>();

jest.mock('expo-router', () => ({
  useFocusEffect: (efecto: EfectoFoco) => mockUsarEfectoFoco(efecto),
}));
jest.mock('@/db/clientes.repository', () => ({ obtenerCliente: jest.fn(), obtenerResumenCliente: jest.fn() }));
jest.mock('@/services/clientes.service', () => ({
  cambiarRecordatoriosClienteOnline: jest.fn(),
  hayConexion: jest.fn(),
}));

const obtener = obtenerCliente as jest.MockedFunction<typeof obtenerCliente>;
const obtenerResumen = obtenerResumenCliente as jest.MockedFunction<typeof obtenerResumenCliente>;
const cambiar = cambiarRecordatoriosClienteOnline as jest.MockedFunction<
  typeof cambiarRecordatoriosClienteOnline
>;
const consultarConexion = hayConexion as jest.MockedFunction<typeof hayConexion>;

const CLIENTE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Cliente sintético',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-05T10:00:00.000Z',
  actualizadoEn: '2026-12-05T10:00:00.000Z',
  estadoSync: 'sincronizado' as const,
};

describe('RF-14 — valor canónico de recordatorios', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtener.mockResolvedValue(CLIENTE);
    obtenerResumen.mockResolvedValue({ saldoPendiente: 0, ultimaActividad: null, creditos: 0 });
    consultarConexion.mockResolvedValue(true);
    cambiar.mockResolvedValue('exito');
  });

  afterEach(() => cleanup());

  test('RF-14 CA1: tras pausar conserva el valor canónico recargado desde SQLite', async () => {
    const vista = await renderHook(() => useClienteViewModel(CLIENTE.id));
    const efectoFoco = mockUsarEfectoFoco.mock.calls[0]?.[0];
    expect(efectoFoco).toBeDefined();

    await act(async () => {
      efectoFoco?.();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    await act(async () => {
      await vista.result.current.cambiarRecordatorios(false);
    });

    expect(cambiar).toHaveBeenCalledWith(CLIENTE.id, false);
    expect(obtener).toHaveBeenCalledTimes(2);
    expect(vista.result.current.estado).toMatchObject({
      tipo: 'listo',
      cliente: { recordatoriosActivos: true },
      guardandoRecordatorios: false,
      errorRecordatorios: null,
    });
  });
});
