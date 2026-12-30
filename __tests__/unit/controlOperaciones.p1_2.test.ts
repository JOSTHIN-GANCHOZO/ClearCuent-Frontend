import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { consultarEstadoControlServidor } from '@/services/controlOperaciones.service';

const mockGet = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockRunAsync = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockGetFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockGetAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();

jest.mock('@/services/api/clienteAutenticado', () => ({
  crearClienteAutenticado: () => ({
    get: mockGet,
    post: jest.fn(),
  }),
}));

jest.mock('@/sync/coordinadorSync.service', () => ({
  sincronizarCuenta: jest.fn(),
  sincronizarCuentaEnSegundoPlano: jest.fn(),
}));

jest.mock('@/sync/precondicionesLogout.service', () => ({
  comprobarPendientesLogout: jest.fn(),
}));

jest.mock('@/db/baseDatos', () => ({
  obtenerBaseDatosLocal: async () => ({
    getFirstAsync: mockGetFirstAsync,
    getAllAsync: mockGetAllAsync.mockResolvedValue([]),
  }),
  conTransaccionLocal: async (fn: (db: { runAsync: typeof mockRunAsync }) => Promise<void>) =>
    fn({ runAsync: mockRunAsync }),
}));

describe('C01-03 móvil — Dispositivo revocado persiste bloqueo y preserva cola local', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetFirstAsync
      .mockResolvedValueOnce({
        estado: 'movil_activo',
        titular: 'movil',
        version: 1,
        solicitud_id: null,
        bloqueado_escritura: 0,
        punto_corte_cursor: null,
        ultima_sync_en: '2026-12-28T10:00:00Z',
        actualizado_en: '2026-12-28T10:00:00Z',
      })
      .mockResolvedValueOnce({
        estado: 'recuperacion_pendiente',
        titular: 'ninguno',
        version: 1,
        solicitud_id: null,
        bloqueado_escritura: 1,
        punto_corte_cursor: null,
        ultima_sync_en: '2026-12-28T10:00:00Z',
        actualizado_en: '2026-12-29T10:00:00Z',
      });
  });

  it('persiste bloqueoEscritura=true ante 401 sesion_revocada sin borrar cola_operaciones', async () => {
    mockGet.mockRejectedValueOnce({
      response: { status: 401, data: { error: { codigo: 'sesion_revocada' } } },
    });

    const estado = await consultarEstadoControlServidor();
    expect(estado.bloqueadoEscritura).toBe(true);
    expect(estado.estado).toBe('recuperacion_pendiente');
    expect(mockRunAsync).toHaveBeenCalledTimes(1);
    expect(String(mockRunAsync.mock.calls[0][0])).toContain('INSERT INTO control_operaciones');
    expect(String(mockRunAsync.mock.calls[0][0])).not.toContain('DELETE FROM cola_operaciones');
  });
});
