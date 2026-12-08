import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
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

const OPERACION = '22222222-2222-4222-8222-222222222222';
const USUARIO = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const VENTA = {
  id: '11111111-1111-4111-8111-111111111111',
  usuario_id: USUARIO,
  modalidad: 'contado',
  estado: 'pagada',
  numero_cuotas: null,
  frecuencia: null,
  total: 1000,
  fecha: '2026-12-04',
  creado_en: '2026-12-04T21:00:00.000Z',
  actualizado_en: '2026-12-04T21:00:00.000Z',
};
const ABONO = {
  id: '33333333-3333-4333-8333-333333333333',
  usuario_id: USUARIO,
  venta_id: VENTA.id,
  monto: 1000,
  tipo: 'contado',
  metodo_pago: 'transferencia',
  fecha: '2026-12-04',
  creado_en: '2026-12-04T21:00:00.000Z',
  actualizado_en: '2026-12-04T21:00:00.000Z',
};
// RF-48: venta al contado con la forma exigida por el contrato v1 (incluye `pago`,
// sin cuotas ni cliente). Payload sintético.
const DATOS_CONTADO = JSON.stringify({
  modalidad: 'contado',
  fecha: '2026-12-04',
  items: [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', concepto: 'Producto', cantidad: 1, precio_unitario: 1000 },
  ],
  total: 1000,
  pago: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', metodo_pago: 'transferencia' },
});

const getFirstAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...a: unknown[]) => Promise<unknown[]>>();
const runAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const post = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
const get = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
// RF-49: estado simulado de SQLite: la fila sale de la cola al confirmarse.
const eliminadas = new Set<string>();
const COLA = [{ id_operacion: OPERACION, tipo: 'venta.crear', entidad_id: VENTA.id, datos: DATOS_CONTADO, creado_en: VENTA.creado_en, intentos: 0 }];

// Respuesta del servidor para una operación de contado: sin cuotas, con un abono «contado».
const respuestaContado = {
  resultados: [
    {
      id_operacion: OPERACION,
      resultado: 'aceptada',
      resultado_original: null,
      codigo: null,
      motivo: null,
      registros: {
        venta: VENTA,
        items: [],
        cuotas: [],
        abonos: [ABONO],
        abonos_cuotas: [],
      },
      diferencias: [],
    },
  ],
};

describe('RF-16/RF-17 CA7 — sincronización de venta al contado', () => {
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
      async (t) => t({ runAsync } as never),
    );
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post,
      get,
    } as never);
    getFirstAsync.mockResolvedValue({
      dispositivo_id: '44444444-4444-4444-8444-444444444444',
      siguiente_cursor: null,
    });
    eliminadas.clear();
    getAllAsync.mockImplementation(async (sql: unknown) =>
      String(sql).includes('ORDER BY c.orden_local')
        ? COLA.filter((op) => !eliminadas.has(op.id_operacion))
        : [],
    );
    runAsync.mockImplementation(async (sql: unknown, ...args: unknown[]) => {
      if (String(sql).startsWith('DELETE FROM cola_operaciones')) eliminadas.add(String(args[0]));
      return {};
    });
    get.mockResolvedValue({
      data: {
        version_contrato: 1,
        cambios: { ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
        siguiente_cursor: 'fin',
        hay_mas: false,
      },
    });
    post.mockResolvedValue({ data: respuestaContado });
  });

  test('RF-16 CA4/RF-17 CA7: aplicar la respuesta de contado deja estado_sync sincronizado y quita la cola', async () => {
    await sincronizarVentas();

    const venta = runAsync.mock.calls.find((c) => String(c[0]).startsWith('INSERT INTO ventas'))!;
    expect(venta).toBeDefined();
    expect(String(venta[0])).toContain("'sincronizado'");
    expect(String(venta[0])).toContain('ON CONFLICT(id) DO UPDATE');

    // El abono «contado» también se aplica y se marca sincronizado.
    const abono = runAsync.mock.calls.find((c) => String(c[0]).startsWith('INSERT INTO abonos'))!;
    expect(abono).toBeDefined();
    expect(String(abono[0])).toContain("'sincronizado'");

    // No hay cuotas en una venta al contado.
    expect(runAsync.mock.calls.some((c) => String(c[0]).startsWith('INSERT INTO cuotas'))).toBe(
      false,
    );

    expect(runAsync).toHaveBeenCalledWith(
      'DELETE FROM cola_operaciones WHERE id_operacion=?',
      OPERACION,
    );
  });
});
