import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { aplicarClienteServidor } from '@/db/clientes.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarVentas } from '@/sync/ventasSync.service';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => '99999999-9999-4999-8999-999999999999'),
}));

const USUARIO = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const AJENO = '00000000-0000-4000-8000-000000000000';
const DISPOSITIVO = '88888888-8888-4888-8888-888888888888';

const getFirstAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...a: unknown[]) => Promise<unknown[]>>();
const runAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const post = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
const get = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();

const clienteServidor = (usuario_id: string) => ({
  id: '11111111-1111-4111-8111-111111111111',
  usuario_id,
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatorios_activos: true,
  creado_en: '2026-12-05T10:00:00.000Z',
  actualizado_en: '2026-12-05T10:00:00.000Z',
});

describe('RF-49 CA6 — aislamiento por usuario en la sincronización', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getFirstAsync,
      getAllAsync,
      runAsync,
    } as never);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(
      USUARIO,
    );
    (conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(
      async (t) => t({ getFirstAsync, getAllAsync, runAsync } as never),
    );
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post,
      get,
    } as never);
    getFirstAsync.mockResolvedValue({ dispositivo_id: DISPOSITIVO, siguiente_cursor: null });
    getAllAsync.mockResolvedValue([]);
  });

  test('RF-49 CA6: aplicarClienteServidor rechaza un cliente de otro usuario y no escribe', async () => {
    await expect(aplicarClienteServidor(clienteServidor(AJENO))).rejects.toThrow('cliente_ajeno');

    expect(runAsync).not.toHaveBeenCalled();
  });

  test('RF-49 CA6: aplicarClienteServidor acepta el propio y conserva la protección de pendientes', async () => {
    await aplicarClienteServidor(clienteServidor(USUARIO), { protegerPendientes: true });

    const insert = runAsync.mock.calls.find((c) => String(c[0]).startsWith('INSERT INTO clientes'))!;
    expect(insert).toBeDefined();
    expect(String(insert[0])).toContain("estado_sync <> 'pendiente'");
    expect(insert.slice(1)).toContain(USUARIO);
  });

  test('RF-49 CA6: una fila de venta de otro usuario en la descarga aborta sin escribir', async () => {
    get.mockResolvedValue({
      data: {
        version_contrato: 1,
        cambios: {
          clientes: [],
          ventas: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              usuario_id: AJENO,
              creado_en: '2026-12-05T10:00:00.000Z',
              actualizado_en: '2026-12-05T10:00:00.000Z',
            },
          ],
          items: [],
          cuotas: [],
          abonos: [],
          abonos_cuotas: [],
        },
        siguiente_cursor: 'fin',
        hay_mas: false,
      },
    });

    await expect(sincronizarVentas()).rejects.toThrow('registro_ajeno');
    expect(
      runAsync.mock.calls.some((c) => String(c[0]).startsWith('INSERT INTO ventas')),
    ).toBe(false);
  });
});
