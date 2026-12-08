import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarVentas } from '@/sync/ventasSync.service';

jest.mock('@/db/baseDatos', () => ({ conTransaccionLocal: jest.fn(), obtenerBaseDatosLocal: jest.fn(), obtenerUsuarioIdActivo: jest.fn() }));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => '99999999-9999-4999-8999-999999999999') }));

const OPERACION = '22222222-2222-4222-8222-222222222222';
const USUARIO = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const CLIENTE = '88888888-8888-4888-8888-888888888888';
const ITEM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUOTA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const VENTA = { id: '11111111-1111-4111-8111-111111111111', usuario_id: USUARIO, creado_en: '2026-12-05T10:00:00.000Z', actualizado_en: '2026-12-05T10:00:00.000Z' };
// RF-48: operación de crédito con la forma exigida por el contrato v1 para que la
// validación local la acepte (payload sintético, sin datos personales).
const DATOS_CREDITO = JSON.stringify({
  modalidad: 'credito',
  fecha: '2026-12-05',
  items: [{ id: ITEM, concepto: 'Producto', cantidad: 1, precio_unitario: 1000 }],
  total: 1000,
  cliente_id: CLIENTE,
  numero_cuotas: 1,
  frecuencia: 'mensual',
  fecha_primera_cuota: '2027-01-05',
  cuotas: [{ id: CUOTA, numero: 1, fecha_vencimiento: '2027-01-05', monto: 1000 }],
});
const getFirstAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...a: unknown[]) => Promise<unknown[]>>();
const runAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const post = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
const get = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
// RF-49: simula el estado de SQLite: la fila de la cola desaparece al confirmarse.
const eliminadas = new Set<string>();
const COLA = [{ id_operacion: OPERACION, tipo: 'venta.crear', entidad_id: VENTA.id, datos: DATOS_CREDITO, creado_en: VENTA.creado_en, intentos: 0 }];
const respuesta = (resultado: 'aceptada'|'duplicada'|'rechazada') => ({ resultados: [{
  id_operacion: OPERACION, resultado, resultado_original: resultado === 'duplicada' ? 'aceptada' : null,
  codigo: resultado === 'rechazada' ? 'datos_invalidos' : null, motivo: resultado === 'rechazada' ? 'Inválida' : null,
  registros: resultado === 'rechazada' ? null : { venta: VENTA, items: [], cuotas: [], abonos: [], abonos_cuotas: [] }, diferencias: [],
}] });

describe('RF-17 — sincronización de ventas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({ getFirstAsync, getAllAsync, runAsync } as never);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO);
    (conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(async (t) => t({ runAsync } as never));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({ post, get } as never);
    getFirstAsync.mockResolvedValue({ dispositivo_id: '33333333-3333-4333-8333-333333333333', siguiente_cursor: null });
    eliminadas.clear();
    // La cola solo se devuelve en la consulta de pendientes; la reactivación y la
    // propagación de dependencias rechazadas reciben `[]`, como daría SQLite.
    getAllAsync.mockImplementation(async (sql: unknown) =>
      String(sql).includes('ORDER BY c.orden_local')
        ? COLA.filter((op) => !eliminadas.has(op.id_operacion))
        : [],
    );
    runAsync.mockImplementation(async (sql: unknown, ...args: unknown[]) => {
      if (String(sql).startsWith('DELETE FROM cola_operaciones')) eliminadas.add(String(args[0]));
      return {};
    });
    get.mockResolvedValue({ data: { version_contrato: 1, cambios: { ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [] }, siguiente_cursor: 'fin', hay_mas: false } });
  });

  test.each(['aceptada', 'duplicada'] as const)('RF-17 CA7: respuesta %s aplica servidor y elimina cola idempotentemente', async (estado) => {
    post.mockResolvedValue({ data: respuesta(estado) });
    await sincronizarVentas();
    expect(runAsync).toHaveBeenCalledWith('DELETE FROM cola_operaciones WHERE id_operacion=?', OPERACION);
    expect(runAsync.mock.calls.some((c) => String(c[0]).includes("estado_sync='sincronizado'"))).toBe(true);
  });

  test('RF-17 CA7: rechazo conserva la operación marcada con error', async () => {
    post.mockResolvedValue({ data: respuesta('rechazada') });
    await sincronizarVentas();
    expect(runAsync).toHaveBeenCalledWith(expect.stringContaining("SET estado='error'"), 'datos_invalidos', 'Inválida', OPERACION);
    expect(runAsync).not.toHaveBeenCalledWith('DELETE FROM cola_operaciones WHERE id_operacion=?', OPERACION);
  });
});
