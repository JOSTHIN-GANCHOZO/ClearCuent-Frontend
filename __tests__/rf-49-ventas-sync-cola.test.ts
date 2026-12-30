import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarClientes } from '@/sync/clientesSync.service';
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
const CLIENTE_ID = '11111111-1111-4111-8111-111111111111';
const VENTA_ID = '22222222-2222-4222-8222-222222222222';
const VENTA_OP = '33333333-3333-4333-8333-333333333333';
const ABONO_ID = '44444444-4444-4444-8444-444444444444';
const ABONO_OP = '55555555-5555-4555-8555-555555555555';
const ITEM = '66666666-6666-4666-8666-666666666666';
const CUOTA = '77777777-7777-4777-8777-777777777777';
const DISPOSITIVO = '88888888-8888-4888-8888-888888888888';

const DATOS_CREDITO = {
  modalidad: 'credito',
  fecha: '2026-12-05',
  items: [{ id: ITEM, concepto: 'Producto', cantidad: 1, precio_unitario: 1000 }],
  total: 1000,
  cliente_id: CLIENTE_ID,
  numero_cuotas: 1,
  frecuencia: 'mensual',
  fecha_primera_cuota: '2027-01-05',
  cuotas: [{ id: CUOTA, numero: 1, fecha_vencimiento: '2027-01-05', monto: 1000 }],
};
const DATOS_CONTADO = {
  modalidad: 'contado',
  fecha: '2026-12-05',
  items: [{ id: ITEM, concepto: 'Producto', cantidad: 1, precio_unitario: 1000 }],
  total: 1000,
  pago: { id: CUOTA, metodo_pago: 'efectivo' },
};
const DATOS_ABONO = {
  venta_id: VENTA_ID,
  monto: 500,
  fecha: '2026-12-05',
  metodo_pago: 'transferencia',
};

const fila = (id: string) => ({
  id,
  usuario_id: USUARIO,
  creado_en: '2026-12-05T10:00:00.000Z',
  actualizado_en: '2026-12-05T10:00:00.000Z',
});

const getFirstAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...a: unknown[]) => Promise<unknown[]>>();
const runAsync = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const post = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();
const get = jest.fn<(...a: unknown[]) => Promise<{ data: unknown }>>();

type ColaFila = {
  orden_local: number;
  id_operacion: string;
  tipo: string;
  entidad_id: string;
  datos: string;
  creado_en: string;
  intentos: number;
};

const filaCola = (
  orden_local: number,
  id_operacion: string,
  tipo: string,
  entidad_id: string,
  datos: unknown,
  intentos = 0,
): ColaFila => ({
  orden_local,
  id_operacion,
  tipo,
  entidad_id,
  datos: typeof datos === 'string' ? datos : JSON.stringify(datos),
  creado_en: '2026-12-05T10:00:00.000Z',
  intentos,
});

// Estado mutable por prueba: filas que devuelve cada consulta y dependencias.
let colaVentas: ColaFila[] = [];
let colaClientes: ColaFila[] = [];
let filasReactivar: ColaFila[] = [];
// RF-49: filas que devuelve la consulta de dependencias definitivamente rechazadas.
let filasDependenciaRechazada: ColaFila[] = [];
let clienteDependencia: { estado_sync: string } | null = null;
let ventaDependencia: { estado_sync: string } | null = null;
// RF-49: estado simulado de SQLite entre pasadas del mismo ciclo.
let eliminadas = new Set<string>();
let ventasSincronizadas = new Set<string>();

// Filtro equivalente al SQL real de `leerColaPendiente`: descarta lo ya confirmado
// (deleted) y, para un abono, exige que su venta ya esté sincronizada.
const colaPendienteSimulada = (): ColaFila[] =>
  colaVentas.filter((operacion) => {
    if (eliminadas.has(operacion.id_operacion)) return false;
    if (operacion.tipo === 'abono.crear') {
      let datos: { venta_id?: string } | null = null;
      try {
        datos = JSON.parse(operacion.datos) as { venta_id?: string };
      } catch {
        return true;
      }
      return datos?.venta_id ? ventasSincronizadas.has(datos.venta_id) : true;
    }
    return true;
  });

// Aplica el efecto observable de las escrituras que importan al bucle de dos pasadas.
const registrarEscritura = async (sql: unknown, ...args: unknown[]): Promise<unknown> => {
  const texto = String(sql);
  if (texto.startsWith('DELETE FROM cola_operaciones')) eliminadas.add(String(args[0]));
  if (texto.startsWith('INSERT INTO ventas')) ventasSincronizadas.add(VENTA_ID);
  return {};
};

const paginaVacia = (cursor: string, hayMas = false) => ({
  data: {
    version_contrato: 1,
    cambios: { clientes: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
    siguiente_cursor: cursor,
    hay_mas: hayMas,
  },
});

// Error con la forma que Axios expone a `isAxiosError`, suficiente para clasificar.
const errorAxios = (status: number, data: unknown, headers: Record<string, unknown> = {}) =>
  ({ isAxiosError: true, message: 'fallo', response: { status, data, headers } }) as unknown;

const operacionesDe = (llamada: unknown[]): { tipo: string; id_operacion: string }[] =>
  (llamada[1] as { operaciones: { tipo: string; id_operacion: string }[] }).operaciones;

const sqlDeColaVentas = () =>
  getAllAsync.mock.calls
    .map((c) => String(c[0]))
    .find((sql) => sql.includes('json_valid(c.datos)=0'));

const sqlDeColaClientes = () =>
  getAllAsync.mock.calls.map((c) => String(c[0])).find((sql) => sql.includes("tipo='cliente.crear'"));

describe('RF-49 — cola de sincronización comercial (ventas/abonos)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    colaVentas = [];
    colaClientes = [];
    filasReactivar = [];
    filasDependenciaRechazada = [];
    clienteDependencia = null;
    ventaDependencia = null;
    eliminadas = new Set<string>();
    ventasSincronizadas = new Set<string>();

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

    getFirstAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes('FROM estado_sync')) {
        return { dispositivo_id: DISPOSITIVO, siguiente_cursor: null };
      }
      if (texto.includes('FROM clientes WHERE id')) return clienteDependencia;
      if (texto.includes('FROM ventas WHERE id')) return ventaDependencia;
      return null;
    });
    getAllAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes("codigo_error='registro_inexistente'")) return filasReactivar;
      if (texto.includes("tipo='cliente.crear'")) return colaClientes;
      if (texto.includes('json_valid(c.datos)=1')) return filasDependenciaRechazada;
      if (texto.includes('json_valid(c.datos)=0')) return colaPendienteSimulada();
      return [];
    });
    runAsync.mockImplementation(registrarEscritura);
    get.mockResolvedValue(paginaVacia('fin'));
    post.mockResolvedValue({ data: { resultados: [] } });
  });

  test('RF-49 CA1: el alta de venta exige cliente sincronizado en la propia consulta SQL', async () => {
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO)];
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    const sql = sqlDeColaVentas()!;
    expect(sql).toContain("json_extract(c.datos,'$.cliente_id')");
    expect(sql).toContain("cl.estado_sync <> 'sincronizado'");
    expect(sql).toContain('cl.usuario_id=?');
    // La venta con cliente ya sincronizado entra en el push (una sola vez).
    const envios = post.mock.calls.filter((c) =>
      operacionesDe(c).some((op) => op.id_operacion === VENTA_OP),
    );
    expect(envios).toHaveLength(1);
    expect(operacionesDe(envios[0]!)).toHaveLength(1);
  });

  test('RF-49 CA1: una venta al contado sin cliente no queda bloqueada por la dependencia', async () => {
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO)];
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    const sql = sqlDeColaVentas()!;
    expect(sql).toContain("json_extract(c.datos,'$.cliente_id') IS NULL");
    expect(operacionesDe(post.mock.calls[0]!)).toEqual([
      expect.objectContaining({ id_operacion: VENTA_OP, tipo: 'venta.crear' }),
    ]);
  });

  test('RF-49 CA1: el abono espera a la venta sincronizada y se envía en la segunda pasada', async () => {
    colaVentas = [
      filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
      filaCola(2, ABONO_OP, 'abono.crear', ABONO_ID, DATOS_ABONO),
    ];
    // El servidor responde según las operaciones realmente incluidas en cada lote.
    post.mockImplementation(async (_url, cuerpo) => {
      const resultados = operacionesDe([_url, cuerpo]).map((op) =>
        op.id_operacion === ABONO_OP
          ? {
              id_operacion: ABONO_OP,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: {
                venta: fila(VENTA_ID),
                items: [],
                cuotas: [],
                abonos: [],
                abono: fila(ABONO_ID),
                abonos_cuotas: [],
              },
              diferencias: [],
            }
          : {
              id_operacion: VENTA_OP,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
              diferencias: [],
            },
      );
      return { data: { resultados } };
    });

    await sincronizarVentas();

    const sql = sqlDeColaVentas()!;
    expect(sql).toContain('EXISTS (');
    expect(sql).toContain('FROM ventas v');
    expect(sql).toContain("v.estado_sync <> 'error'");
    expect(sql).toContain("c2.tipo='venta.crear'");
    expect(sql).toContain('v.usuario_id=?');
    expect(sql).toContain('ORDER BY c.orden_local ASC');
    // Con la venta aún pendiente, el abono no entra en la primera pasada: solo la venta.
    // Al aceptarse en la primera pasada, la segunda envía el abono; no hay tercera pasada.
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls.map((c) => operacionesDe(c).map((op) => op.id_operacion))).toEqual([
      [VENTA_OP],
      [ABONO_OP],
    ]);
  });

  test('RF-49 CA4: un abono desbloqueado en la segunda pasada no se condena con un solo reintentar', async () => {
    // H-2 de A6: el conteo de reintentos es por operación, no por pasada. Un abono que
    // aparece por primera vez en la segunda pasada conserva su oportunidad.
    colaVentas = [
      filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
      filaCola(2, ABONO_OP, 'abono.crear', ABONO_ID, DATOS_ABONO),
    ];
    post.mockImplementation(async (_url, cuerpo) => {
      const resultados = operacionesDe([_url, cuerpo]).map((op) =>
        op.id_operacion === ABONO_OP
          ? {
              id_operacion: ABONO_OP,
              resultado: 'reintentar',
              resultado_original: null,
              codigo: 'dependencia_pendiente',
              motivo: 'Falta la dependencia',
              registros: null,
              diferencias: [],
            }
          : {
              id_operacion: VENTA_OP,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
              diferencias: [],
            },
      );
      return { data: { resultados } };
    });

    await sincronizarVentas();

    expect(post).toHaveBeenCalledTimes(2);
    // El abono queda pendiente con un intento, no en error ni con reintentos agotados.
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='pendiente',codigo_error=?,motivo_error=?,intentos=?"),
      'dependencia_pendiente',
      'Falta la dependencia',
      1,
      ABONO_OP,
    );
    expect(runAsync).not.toHaveBeenCalledWith(
      expect.stringContaining('reintentos_agotados'),
      expect.anything(),
      expect.anything(),
      ABONO_OP,
    );
    expect(runAsync).not.toHaveBeenCalledWith(
      expect.stringContaining("UPDATE abonos SET estado_sync='error'"),
      ABONO_ID,
    );
  });

  test('RF-49 CA2: registro_inexistente es rechazo definitivo aunque el padre local esté pendiente', async () => {
    // Contrato corregido: la dependencia ausente llega como `reintentar`; un
    // `registro_inexistente` persistido (histórico o colisión de UUID) no se reenvía.
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO, 1)];
    clienteDependencia = { estado_sync: 'pendiente' };
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'rechazada',
            resultado_original: 'rechazada',
            codigo: 'registro_inexistente',
            motivo: 'Cliente no existe',
            registros: null,
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='error'"),
      'registro_inexistente',
      'Cliente no existe',
      VENTA_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE ventas SET estado_sync='error'"),
      VENTA_ID,
    );
    expect(runAsync).not.toHaveBeenCalledWith(
      expect.stringContaining("SET estado='pendiente',intentos=COALESCE"),
      expect.anything(),
      expect.anything(),
      VENTA_OP,
    );
  });

  test('RF-49 CA2: un rechazo persistido no se reactiva reenviando el mismo UUID', async () => {
    // Handoff backend: la recuperación exige conciliación y un id_operacion nuevo; no se
    // reactiva automáticamente para evitar un bucle duplicada/rechazada.
    filasReactivar = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO)];
    colaVentas = [];
    clienteDependencia = { estado_sync: 'sincronizado' };
    ventaDependencia = { estado_sync: 'sincronizado' };

    await sincronizarVentas();

    // La operación en error no se toca: no se reabre la cola ni se reenvía el UUID.
    const reaperturas = runAsync.mock.calls.filter((c) => {
      const sql = String(c[0]);
      return sql.includes('cola_operaciones') && sql.includes("estado='pendiente'");
    });
    expect(reaperturas).toHaveLength(0);
    expect(post).not.toHaveBeenCalled();
    // Tampoco se consulta la cola de reactivación por rechazos históricos.
    const consultasReactivacion = getAllAsync.mock.calls.filter((c) =>
      String(c[0]).includes("codigo_error='registro_inexistente'"),
    );
    expect(consultasReactivacion).toHaveLength(0);
  });

  test('RF-49 CA3: una operación inválida no entra al lote y no bloquea a las válidas', async () => {
    const VALIDA_OP = '99999999-9999-4999-8999-999999999999';
    colaVentas = [
      filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, { modalidad: 'credito' }),
      filaCola(2, ABONO_OP, 'abono.crear', ABONO_ID, '{json corrupto'),
      filaCola(3, VALIDA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
    ];
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VALIDA_OP,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    // La operación con forma inválida y el JSON corrupto se marcan como error local.
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='operacion_invalida'"),
      expect.stringContaining('operacion_invalida'),
      VENTA_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='operacion_invalida'"),
      'json_invalido',
      ABONO_OP,
    );
    // Solo la válida se envía al servidor.
    expect(operacionesDe(post.mock.calls[0]!).map((op) => op.id_operacion)).toEqual([VALIDA_OP]);
  });

  test('RF-49 CA3: la descarga confirma el cursor solo al final tras una página completa', async () => {
    get.mockResolvedValueOnce(paginaVacia('nuevo'));

    await sincronizarVentas();

    const cursor = runAsync.mock.calls.find((c) =>
      String(c[0]).startsWith('UPDATE estado_sync SET siguiente_cursor=?'),
    );
    expect(cursor).toBeDefined();
    expect(cursor![1]).toBe('nuevo');
    expect(runAsync.mock.calls.at(-1)?.[0]).toEqual(
      expect.stringContaining('UPDATE estado_sync SET siguiente_cursor=?'),
    );
  });

  test('RF-49 CA3: si la descarga falla no se confirma el siguiente cursor', async () => {
    get.mockRejectedValue(new Error('red durante descarga'));

    await expect(sincronizarVentas()).rejects.toThrow('red durante descarga');

    expect(
      runAsync.mock.calls.some((c) =>
        String(c[0]).startsWith('UPDATE estado_sync SET siguiente_cursor=?'),
      ),
    ).toBe(false);
  });

  test('RF-49 CA4: cursor_invalido reinicia una vez sin desde y confirma el cursor nuevo', async () => {
    getFirstAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes('FROM estado_sync')) {
        return { dispositivo_id: DISPOSITIVO, siguiente_cursor: 'viejo' };
      }
      return null;
    });
    const errorCursor = errorAxios(400, { error: { codigo: 'cursor_invalido' } });
    get.mockRejectedValueOnce(errorCursor).mockResolvedValueOnce(paginaVacia('nuevo'));

    await sincronizarVentas();

    // Handoff backend: no se pone el cursor confirmado a NULL antes del éxito.
    expect(runAsync).not.toHaveBeenCalledWith(
      'UPDATE estado_sync SET siguiente_cursor=NULL WHERE id=1',
    );
    expect(get).toHaveBeenCalledTimes(2);
    // La repetición se hace sin `desde` (recolocación desde el inicio).
    expect((get.mock.calls[0]![1] as { params: Record<string, unknown> }).params).toMatchObject({
      desde: 'viejo',
    });
    expect((get.mock.calls[1]![1] as { params: Record<string, unknown> }).params).not.toHaveProperty(
      'desde',
    );
    const cursor = runAsync.mock.calls.find((c) =>
      String(c[0]).startsWith('UPDATE estado_sync SET siguiente_cursor=?'),
    );
    expect(cursor![1]).toBe('nuevo');
  });

  test('RF-49 CA4: si cursor_invalido vuelve a fallar no hay tercera descarga', async () => {
    getFirstAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes('FROM estado_sync')) {
        return { dispositivo_id: DISPOSITIVO, siguiente_cursor: 'viejo' };
      }
      return null;
    });
    get.mockRejectedValue(errorAxios(400, { error: { codigo: 'cursor_invalido' } }));

    await expect(sincronizarVentas()).rejects.toBeDefined();

    expect(get).toHaveBeenCalledTimes(2);
    expect(
      runAsync.mock.calls.some((c) =>
        String(c[0]).startsWith('UPDATE estado_sync SET siguiente_cursor=?'),
      ),
    ).toBe(false);
  });

  test('RF-49 CA1: aceptada y reenvío duplicada no duplican filas', async () => {
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO)];
    const respuesta = (resultado: 'aceptada' | 'duplicada') => ({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado,
            resultado_original: resultado === 'duplicada' ? 'aceptada' : null,
            codigo: null,
            motivo: null,
            registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
            diferencias: [],
          },
        ],
      },
    });

    post.mockResolvedValueOnce(respuesta('aceptada'));
    await sincronizarVentas();
    // La fila vuelve a estar pendiente (p. ej. el DELETE no llegó a confirmarse) y se
    // reenvía: el servidor la marca duplicada y no debe crear filas extra.
    eliminadas = new Set<string>();
    post.mockResolvedValueOnce(respuesta('duplicada'));
    await sincronizarVentas();

    const inserts = runAsync.mock.calls.filter((c) => String(c[0]).startsWith('INSERT INTO ventas'));
    expect(inserts).toHaveLength(2);
    for (const insert of inserts) {
      expect(String(insert[0])).toContain('ON CONFLICT(id) DO UPDATE');
    }
    // Cada ciclo elimina la operación una sola vez.
    expect(
      runAsync.mock.calls.filter(
        (c) => c[0] === 'DELETE FROM cola_operaciones WHERE id_operacion=?',
      ),
    ).toHaveLength(2);
  });

  test('RF-49 CA4: reintentar conserva el UUID, se repite una vez y cierra con error local', async () => {
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO, 2)];
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'reintentar',
            resultado_original: null,
            codigo: 'dependencia_pendiente',
            motivo: 'Falta la dependencia',
            registros: null,
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    // Se repite una vez al final del ciclo con idéntico UUID y contenido.
    expect(post).toHaveBeenCalledTimes(2);
    const envios = post.mock.calls.map((c) => operacionesDe(c)[0]);
    expect(envios[0]?.id_operacion).toBe(VENTA_OP);
    expect(envios[1]?.id_operacion).toBe(VENTA_OP);
    // Primera pasada: sigue pendiente y suma un intento.
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='pendiente',codigo_error=?,motivo_error=?,intentos=?"),
      'dependencia_pendiente',
      'Falta la dependencia',
      expect.any(Number),
      VENTA_OP,
    );
    // P1.1: dependencia_pendiente agotada en el ciclo se conserva recuperable en `pendiente`.
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='dependencia_pendiente'"),
      'Falta la dependencia',
      expect.any(Number),
      VENTA_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE ventas SET estado_sync='pendiente'"),
      VENTA_ID,
    );
    expect(runAsync).not.toHaveBeenCalledWith(
      'DELETE FROM cola_operaciones WHERE id_operacion=?',
      VENTA_OP,
    );
  });

  test('RF-49 CA4: si el reintento final es aceptado, aplica y elimina la cola', async () => {
    colaVentas = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO, 1)];
    post.mockResolvedValueOnce({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'reintentar',
            resultado_original: null,
            codigo: 'dependencia_pendiente',
            motivo: 'Falta la dependencia',
            registros: null,
            diferencias: [],
          },
        ],
      },
    }).mockResolvedValueOnce({
      data: {
        resultados: [
          {
            id_operacion: VENTA_OP,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: { venta: fila(VENTA_ID), items: [], cuotas: [], abonos: [], abonos_cuotas: [] },
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    expect(post).toHaveBeenCalledTimes(2);
    expect(runAsync).toHaveBeenCalledWith(
      'DELETE FROM cola_operaciones WHERE id_operacion=?',
      VENTA_OP,
    );
  });

  test('RF-49 CA3: una venta cuyo cliente está en error pasa a dependencia_rechazada', async () => {
    filasDependenciaRechazada = [filaCola(1, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO)];

    await sincronizarVentas();

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='error',codigo_error='dependencia_rechazada'"),
      'La operación de la que depende fue rechazada',
      VENTA_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE ventas SET estado_sync='error'"),
      VENTA_ID,
    );
    // Al dejar de estar pendiente no se envía al servidor.
    expect(post).not.toHaveBeenCalled();
  });

  test('RF-49 CA3: un abono cuya venta está en error pasa a dependencia_rechazada', async () => {
    filasDependenciaRechazada = [filaCola(1, ABONO_OP, 'abono.crear', ABONO_ID, DATOS_ABONO)];

    await sincronizarVentas();

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='error',codigo_error='dependencia_rechazada'"),
      'La operación de la que depende fue rechazada',
      ABONO_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE abonos SET estado_sync='error'"),
      ABONO_ID,
    );
  });

  test('RF-49 CA3: la propagación de dependencias solo considera el estado error', async () => {
    await sincronizarVentas();

    const sql = getAllAsync.mock.calls
      .map((c) => String(c[0]))
      .find((texto) => texto.includes('json_valid(c.datos)=1'))!;
    expect(sql).toContain("cl.estado_sync='error'");
    expect(sql).toContain("v.estado_sync='error'");
  });

  test('RF-48 CA3: un sobre inválido no se envía y las operaciones válidas sí', async () => {
    const ID_INVALIDO_OP = 'no-es-uuid';
    const FECHA_INVALIDA_OP = '99999999-9999-4999-8999-999999999999';
    const VALIDA_OP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    colaVentas = [
      filaCola(1, ID_INVALIDO_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
      {
        ...filaCola(2, FECHA_INVALIDA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
        creado_en: '2026-12-05',
      },
      filaCola(3, VALIDA_OP, 'venta.crear', VENTA_ID, DATOS_CONTADO),
    ];
    post.mockResolvedValue({
      data: {
        resultados: [
          {
            id_operacion: VALIDA_OP,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: {
              venta: fila(VENTA_ID),
              items: [],
              cuotas: [],
              abonos: [],
              abonos_cuotas: [],
            },
            diferencias: [],
          },
        ],
      },
    });

    await sincronizarVentas();

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='operacion_invalida'"),
      expect.stringContaining('id_operacion'),
      ID_INVALIDO_OP,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='operacion_invalida'"),
      expect.stringContaining('creado_en'),
      FECHA_INVALIDA_OP,
    );
    // Solo la operación con sobre válido entra en el push.
    expect(operacionesDe(post.mock.calls[0]!).map((op) => op.id_operacion)).toEqual([VALIDA_OP]);
  });
});

describe('RF-49 — encadenado cliente → venta', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    colaVentas = [];
    colaClientes = [];
    filasReactivar = [];
    filasDependenciaRechazada = [];
    clienteDependencia = null;
    ventaDependencia = null;
    eliminadas = new Set<string>();
    ventasSincronizadas = new Set<string>();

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

    getFirstAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes('FROM estado_sync')) {
        return { dispositivo_id: DISPOSITIVO, siguiente_cursor: null };
      }
      if (texto.includes('FROM clientes WHERE id')) return clienteDependencia;
      if (texto.includes('FROM ventas WHERE id')) return ventaDependencia;
      return null;
    });
    getAllAsync.mockImplementation(async (sql) => {
      const texto = String(sql);
      if (texto.includes("codigo_error='registro_inexistente'")) return filasReactivar;
      if (texto.includes("tipo='cliente.crear'")) return colaClientes;
      if (texto.includes('json_valid(c.datos)=1')) return filasDependenciaRechazada;
      if (texto.includes('json_valid(c.datos)=0')) return colaPendienteSimulada();
      return [];
    });
    runAsync.mockImplementation(registrarEscritura);
    get.mockResolvedValue(paginaVacia('fin'));
  });

  test('RF-49 CA1: tras aceptar el cliente offline, la venta asociada entra una sola vez en el push', async () => {
    const clienteOp = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    colaClientes = [
      filaCola(1, clienteOp, 'cliente.crear', CLIENTE_ID, {
        nombre: 'Ana',
        telefono: '+593991234567',
      }),
    ];
    colaVentas = [filaCola(2, VENTA_OP, 'venta.crear', VENTA_ID, DATOS_CREDITO)];

    post.mockImplementation(async (_url, cuerpo) => {
      const ops = operacionesDe([_url, cuerpo]);
      if (ops[0]!.tipo === 'cliente.crear') {
        return {
          data: {
            resultados: [
              {
                id_operacion: clienteOp,
                resultado: 'aceptada',
                resultado_original: null,
                codigo: null,
                motivo: null,
                registros: {
                  cliente: {
                    id: CLIENTE_ID,
                    usuario_id: USUARIO,
                    nombre: 'Ana',
                    telefono: '+593991234567',
                    direccion: null,
                    notas: null,
                    recordatorios_activos: true,
                    creado_en: '2026-12-05T10:00:00.000Z',
                    actualizado_en: '2026-12-05T10:00:00.000Z',
                  },
                },
              },
            ],
          },
        };
      }
      return {
        data: {
          resultados: [
            {
              id_operacion: VENTA_OP,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: {
                venta: fila(VENTA_ID),
                items: [],
                cuotas: [],
                abonos: [],
                abonos_cuotas: [],
              },
              diferencias: [],
            },
          ],
        },
      };
    });

    await sincronizarClientes();

    // La consulta de la cola de ventas exige cliente sincronizado.
    expect(sqlDeColaVentas()).toContain("cl.estado_sync <> 'sincronizado'");
    expect(sqlDeColaClientes()).toContain("tipo='cliente.crear'");
    // La venta se envía exactamente una vez, después del alta del cliente.
    const enviosVenta = post.mock.calls.filter((c) =>
      operacionesDe(c).some((op) => op.id_operacion === VENTA_OP),
    );
    expect(enviosVenta).toHaveLength(1);
    expect(operacionesDe(enviosVenta[0]!)).toHaveLength(1);
  });

  test('RF-49 CA3: un cliente con forma inválida se marca y no bloquea al válido', async () => {
    const clienteOp = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const invalidoOp = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    colaClientes = [
      filaCola(1, invalidoOp, 'cliente.crear', CLIENTE_ID, { nombre: 'Sin teléfono' }),
      filaCola(2, clienteOp, 'cliente.crear', CLIENTE_ID, {
        nombre: 'Ana',
        telefono: '+593991234567',
      }),
    ];

    post.mockImplementation(async (_url, cuerpo) => {
      const ops = operacionesDe([_url, cuerpo]);
      expect(ops.map((op) => op.id_operacion)).toEqual([clienteOp]);
      return {
        data: {
          resultados: [
            {
              id_operacion: clienteOp,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: {
                cliente: {
                  id: CLIENTE_ID,
                  usuario_id: USUARIO,
                  nombre: 'Ana',
                  telefono: '+593991234567',
                  direccion: null,
                  notas: null,
                  recordatorios_activos: true,
                  creado_en: '2026-12-05T10:00:00.000Z',
                  actualizado_en: '2026-12-05T10:00:00.000Z',
                },
              },
            },
          ],
        },
      };
    });

    await sincronizarClientes();

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("codigo_error='operacion_invalida'"),
      expect.stringContaining('operacion_invalida'),
      invalidoOp,
    );
    expect(post.mock.calls.some((c) => operacionesDe(c).length === 1)).toBe(true);
  });
});
