import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const mockGetFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockRunAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();

const mockDb = {
  getFirstAsync: mockGetFirstAsync,
  runAsync: mockRunAsync,
};

jest.mock('@/db/baseDatos', () => ({
  obtenerBaseDatosLocal: jest.fn(async () => mockDb),
  conTransaccionLocal: jest.fn(async (fn: (db: typeof mockDb) => Promise<unknown>) => fn(mockDb)),
}));

const mockApiGet = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockApiPost = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('@/services/api/clienteAutenticado', () => ({
  crearClienteAutenticado: jest.fn(() => ({
    get: mockApiGet,
    post: mockApiPost,
  })),
}));

jest.mock('@/sync/coordinadorSync.service', () => ({
  sincronizarCuenta: jest.fn(),
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => '11111111-1111-4111-8111-111111111111'),
}));

import {
  aceptarYTransferirControlAWeb,
  rechazarSolicitudWebMovil,
  recuperarControlEnCelular,
} from '@/services/controlOperaciones.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { exigirRegistroOfflinePermitido } from '@/sync/estadoOffline.service';

const mockSincronizarCuenta = sincronizarCuenta as jest.MockedFunction<typeof sincronizarCuenta>;

describe('C-01 — control exclusivo móvil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRunAsync.mockResolvedValue(undefined);
  });

  test('C.3/C.5: exigirRegistroOfflinePermitido bloquea escrituras cuando el control está en web o cesión', async () => {
    mockGetFirstAsync.mockResolvedValueOnce({
      bloqueado_escritura: 1,
      estado: 'web_activo',
      titular: 'web',
    });

    await expect(exigirRegistroOfflinePermitido()).rejects.toThrow('control_en_web');
  });

  test('C.3: aceptarYTransferirControlAWeb bloquea SQLite antes de sincronizar y confirma al quedar 0 pendientes', async () => {
    const solId = '22222222-2222-4222-8222-222222222222';
    mockApiPost
      .mockResolvedValueOnce({
        data: {
          estado: 'cesion_en_curso',
          titular: 'ninguno',
          version: 2,
          solicitud_id: solId,
          punto_corte_cursor: null,
          ultima_sync_completa_en: null,
          actualizado_en: '2026-12-28T23:00:00Z',
        },
      })
      .mockResolvedValueOnce({
        data: {
          estado: 'web_activo',
          titular: 'web',
          version: 3,
          solicitud_id: null,
          punto_corte_cursor: null,
          ultima_sync_completa_en: '2026-12-28T23:00:05Z',
          actualizado_en: '2026-12-28T23:00:05Z',
        },
      });

    mockSincronizarCuenta.mockResolvedValueOnce({
      estado: 'ok',
      envio: 'procesado',
      descarga: 'completa',
    });

    mockGetFirstAsync
      // persistirEstadoControlLocal (aceptar) -> obtenerEstadoControlLocal
      .mockResolvedValueOnce({
        estado: 'cesion_en_curso',
        titular: 'ninguno',
        version: 2,
        solicitud_id: solId,
        bloqueado_escritura: 1,
        punto_corte_cursor: null,
        ultima_sync_en: null,
        actualizado_en: '2026-12-28T23:00:00Z',
      })
      // conteo de cola_operaciones pendientes = 0
      .mockResolvedValueOnce({ total: 0 })
      // persistirEstadoControlLocal (confirmar) -> obtenerEstadoControlLocal
      .mockResolvedValueOnce({
        estado: 'web_activo',
        titular: 'web',
        version: 3,
        solicitud_id: null,
        bloqueado_escritura: 1,
        punto_corte_cursor: null,
        ultima_sync_en: '2026-12-28T23:00:05Z',
        actualizado_en: '2026-12-28T23:00:05Z',
      });

    const resultado = await aceptarYTransferirControlAWeb(solId);
    expect(resultado.pendientesSinResolver).toBe(0);
    expect(resultado.estado).toMatchObject({
      estado: 'web_activo',
      titular: 'web',
      bloqueadoEscritura: true,
      version: 3,
    });
    expect(mockApiPost).toHaveBeenCalledTimes(2);
    expect(mockSincronizarCuenta).toHaveBeenCalledTimes(1);
  });

  test('C.3: rechazarSolicitudWebMovil conserva el permiso local desbloqueado', async () => {
    const solId = '33333333-3333-4333-8333-333333333333';
    mockApiPost.mockResolvedValueOnce({
      data: {
        estado: 'movil_activo',
        titular: 'movil',
        version: 4,
        solicitud_id: null,
        punto_corte_cursor: null,
        ultima_sync_completa_en: null,
        actualizado_en: '2026-12-28T23:01:00Z',
      },
    });
    mockGetFirstAsync.mockResolvedValueOnce({
      estado: 'movil_activo',
      titular: 'movil',
      version: 4,
      solicitud_id: null,
      bloqueado_escritura: 0,
      punto_corte_cursor: null,
      ultima_sync_en: null,
      actualizado_en: '2026-12-28T23:01:00Z',
    });

    const estado = await rechazarSolicitudWebMovil(solId);
    expect(estado.bloqueadoEscritura).toBe(false);
    expect(estado.titular).toBe('movil');
  });

  test('C.4: recuperarControlEnCelular exige sync completa antes de confirmar permiso móvil', async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        estado: 'web_activo',
        titular: 'web',
        version: 5,
        solicitud_id: null,
        punto_corte_cursor: null,
        ultima_sync_completa_en: null,
        actualizado_en: '2026-12-28T23:02:00Z',
      },
    });
    mockGetFirstAsync
      .mockResolvedValueOnce({
        estado: 'web_activo',
        titular: 'web',
        version: 5,
        solicitud_id: null,
        bloqueado_escritura: 1,
        punto_corte_cursor: null,
        ultima_sync_en: null,
        actualizado_en: '2026-12-28T23:02:00Z',
      })
      .mockResolvedValueOnce({
        estado: 'web_activo',
        titular: 'web',
        version: 5,
        solicitud_id: null,
        bloqueado_escritura: 1,
        punto_corte_cursor: null,
        ultima_sync_en: null,
        actualizado_en: '2026-12-28T23:02:00Z',
      })
      .mockResolvedValueOnce({
        estado: 'devolucion_en_curso',
        titular: 'ninguno',
        version: 6,
        solicitud_id: '11111111-1111-4111-8111-111111111111',
        bloqueado_escritura: 1,
        punto_corte_cursor: '2026-12-28T23:02:01Z',
        ultima_sync_en: null,
        actualizado_en: '2026-12-28T23:02:01Z',
      })
      .mockResolvedValueOnce({
        estado: 'movil_activo',
        titular: 'movil',
        version: 7,
        solicitud_id: null,
        bloqueado_escritura: 0,
        punto_corte_cursor: null,
        ultima_sync_en: '2026-12-28T23:02:02Z',
        actualizado_en: '2026-12-28T23:02:02Z',
      });

    mockApiPost
      .mockResolvedValueOnce({
        data: {
          estado: 'devolucion_en_curso',
          titular: 'ninguno',
          version: 6,
          solicitud_id: '11111111-1111-4111-8111-111111111111',
          punto_corte_cursor: '2026-12-28T23:02:01Z',
          ultima_sync_completa_en: null,
          actualizado_en: '2026-12-28T23:02:01Z',
        },
      })
      .mockResolvedValueOnce({
        data: {
          estado: 'movil_activo',
          titular: 'movil',
          version: 7,
          solicitud_id: null,
          punto_corte_cursor: null,
          ultima_sync_completa_en: '2026-12-28T23:02:02Z',
          actualizado_en: '2026-12-28T23:02:02Z',
        },
      });

    mockSincronizarCuenta.mockResolvedValueOnce({
      estado: 'ok',
      envio: 'sinPendientes',
      descarga: 'completa',
    });

    const final = await recuperarControlEnCelular();
    expect(final.bloqueadoEscritura).toBe(false);
    expect(final.titular).toBe('movil');
    expect(final.estado).toBe('movil_activo');
  });
});
