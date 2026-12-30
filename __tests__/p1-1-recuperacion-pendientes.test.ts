import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { hayConexion } from '@/services/conexion.service';
import { aceptarYTransferirControlAWeb } from '@/services/controlOperaciones.service';
import { sincronizarClientes } from '@/sync/clientesSync.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import {
  obtenerResumenPendientes,
  reencolarClienteTrasCorreccion,
} from '@/sync/operacionesPendientes.service';
import { comprobarPendientesLogout } from '@/sync/precondicionesLogout.service';
import { sincronizarVentas } from '@/sync/ventasSync.service';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({
  hayConexion: jest.fn(async () => true),
  reportarEstadoTransporte: jest.fn(),
}));
jest.mock('@/services/notificacionesLocales.service', () => ({
  reconciliarNotificacionesLocales: jest.fn(async () => undefined),
}));
let mockSeqUuid = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => `99999999-9999-4999-8999-${String(++mockSeqUuid).padStart(12, '0')}`),
}));

const USUARIO_A = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const USUARIO_B = '80d81b48-f0dc-4fee-8a3b-700a6a32cb33';
const DISPOSITIVO = '88888888-8888-4888-8888-888888888888';

type FilaCola = {
  orden_local: number;
  id_operacion: string;
  usuario_id: string | null;
  tipo: string;
  entidad_id: string;
  datos: string;
  creado_en: string;
  estado: 'pendiente' | 'error';
  codigo_error: string | null;
  motivo_error: string | null;
  intentos: number;
};

type EntidadLocal = { id: string; usuario_id: string; estado_sync: string };

function crearDbSimulada() {
  const cola: FilaCola[] = [];
  const clientes: EntidadLocal[] = [];
  const ventas: EntidadLocal[] = [];
  const abonos: EntidadLocal[] = [];
  const egresos: EntidadLocal[] = [];
  const control = {
    estado: 'movil_activo',
    titular: 'movil',
    version: 1,
    solicitud_id: null as string | null,
    bloqueado_escritura: 0,
    punto_corte_cursor: null as string | null,
    ultima_sync_en: null as string | null,
    actualizado_en: '2026-12-30T00:00:00.000Z',
  };
  let cursor: string | null = null;
  let ultimaSync: string | null = null;

  const perteneceAUsuario = (c: FilaCola, uid: string) =>
    c.usuario_id === uid ||
    (c.usuario_id === null &&
      (clientes.some((x) => x.id === c.entidad_id && x.usuario_id === uid) ||
        ventas.some((x) => x.id === c.entidad_id && x.usuario_id === uid) ||
        abonos.some((x) => x.id === c.entidad_id && x.usuario_id === uid) ||
        egresos.some((x) => x.id === c.entidad_id && x.usuario_id === uid)));

  const db = {
    cola,
    clientes,
    ventas,
    abonos,
    egresos,
    control,
    getFirstAsync: jest.fn(async (sql: string, ...args: unknown[]) => {
      if (sql.includes('FROM estado_sync')) {
        return { dispositivo_id: DISPOSITIVO, siguiente_cursor: cursor, ultima_sincronizacion: ultimaSync };
      }
      if (sql.includes('FROM control_operaciones')) {
        return { ...control };
      }
      if (sql.includes('SUM(CASE WHEN c.estado')) {
        const uid = String(args[0]);
        const propias = cola.filter((c) => perteneceAUsuario(c, uid));
        return {
          pendientes: propias.filter((c) => c.estado === 'pendiente').length,
          errores: propias.filter((c) => c.estado === 'error').length,
        };
      }
      return null;
    }),
    getAllAsync: jest.fn(async (sql: string, ...args: unknown[]) => {
      if (sql.includes('FROM cola_operaciones c') && sql.includes('c.estado_sync') === false && sql.includes('c.usuario_id = ?')) {
        const uid = String(args[0]);
        return cola.filter((c) => perteneceAUsuario(c, uid));
      }
      if (sql.includes("tipo='cliente.crear'")) {
        const uid = String(args[0]);
        return cola.filter(
          (c) => c.estado === 'pendiente' && c.tipo === 'cliente.crear' && perteneceAUsuario(c, uid),
        );
      }
      if (sql.includes("codigo_error = 'dependencia_rechazada'")) {
        const clienteId = String(args[0]);
        return cola.filter((c) => {
          if (c.tipo !== 'venta.crear' || c.estado !== 'error' || c.codigo_error !== 'dependencia_rechazada') {
            return false;
          }
          try {
            return (JSON.parse(c.datos) as { cliente_id?: string }).cliente_id === clienteId;
          } catch {
            return false;
          }
        });
      }
      if (sql.includes("tipo = 'cliente.crear' AND entidad_id = ?")) {
        const clienteId = String(args[0]);
        return cola.filter((c) => c.tipo === 'cliente.crear' && c.entidad_id === clienteId && c.estado === 'error');
      }
      if (sql.includes('EXISTS (SELECT 1 FROM clientes cl') && sql.includes("cl.estado_sync='error'")) {
        const uid = String(args[0]);
        return cola.filter((c) => {
          if (c.estado !== 'pendiente' || c.tipo !== 'venta.crear') return false;
          const cid = (JSON.parse(c.datos) as { cliente_id?: string }).cliente_id;
          return clientes.some((cl) => cl.id === cid && cl.usuario_id === uid && cl.estado_sync === 'error');
        });
      }
      if (sql.includes("c.tipo IN ('venta.crear'")) {
        const uid = String(args[3]);
        return cola.filter((c) => {
          if (c.estado !== 'pendiente') return false;
          if (!['venta.crear', 'abono.crear', 'egreso.crear', 'egreso.anular', 'venta.anular', 'abono.anular'].includes(c.tipo)) {
            return false;
          }
          if (c.tipo === 'venta.crear') {
            const cid = (JSON.parse(c.datos) as { cliente_id?: string }).cliente_id;
            if (!cid) return true;
            return !clientes.some((cl) => cl.id === cid && cl.usuario_id === uid && cl.estado_sync !== 'sincronizado');
          }
          return perteneceAUsuario(c, uid);
        });
      }
      return [];
    }),
    runAsync: jest.fn(async (sql: string, ...args: unknown[]) => {
      if (sql.startsWith('DELETE FROM cola_operaciones WHERE id_operacion=?')) {
        const idOp = String(args[0]);
        const idx = cola.findIndex((c) => c.id_operacion === idOp);
        if (idx >= 0) cola.splice(idx, 1);
      } else if (sql.includes('UPDATE cola_operaciones SET estado=') && sql.includes('WHERE id_operacion=?')) {
        const idOp = String(args[args.length - 1]);
        const fila = cola.find((c) => c.id_operacion === idOp);
        if (fila) {
          fila.estado = sql.includes("estado='pendiente'") ? 'pendiente' : 'error';
          if (sql.includes("codigo_error='dependencia_pendiente'")) {
            fila.codigo_error = 'dependencia_pendiente';
            fila.motivo_error = (args[0] as string | null) ?? null;
            fila.intentos = Number(args[1] ?? 1);
          } else if (sql.includes("codigo_error='dependencia_rechazada'")) {
            fila.codigo_error = 'dependencia_rechazada';
            fila.motivo_error = String(args[0]);
          } else if (sql.includes('codigo_error=?,motivo_error=?')) {
            fila.codigo_error = (args[0] as string | null) ?? null;
            fila.motivo_error = (args[1] as string | null) ?? null;
          }
        }
      } else if (sql.includes('SET id_operacion = ?, datos = ?, estado = \'pendiente\'')) {
        const [nuevoId, datos, antiguoId] = args as [string, string, string];
        const fila = cola.find((c) => c.id_operacion === antiguoId);
        if (fila) {
          fila.id_operacion = nuevoId;
          fila.datos = datos;
          fila.estado = 'pendiente';
          fila.codigo_error = null;
          fila.motivo_error = null;
          fila.intentos = 0;
        }
      } else if (sql.includes("SET id_operacion = ?, estado = 'pendiente'")) {
        const [nuevoId, antiguoId] = args as [string, string];
        const fila = cola.find((c) => c.id_operacion === antiguoId);
        if (fila) {
          fila.id_operacion = nuevoId;
          fila.estado = 'pendiente';
          fila.codigo_error = null;
          fila.motivo_error = null;
          fila.intentos = 0;
        }
      } else if (sql.startsWith('UPDATE clientes SET ')) {
        const id = String(args[args.length - 1]);
        const cl = clientes.find((c) => c.id === id);
        if (cl) cl.estado_sync = sql.includes("'pendiente'") ? 'pendiente' : sql.includes("'error'") ? 'error' : 'sincronizado';
      } else if (sql.includes('UPDATE ventas SET estado_sync=')) {
        const id = String(args[0]);
        const v = ventas.find((x) => x.id === id);
        if (v) v.estado_sync = sql.includes("'pendiente'") ? 'pendiente' : sql.includes("'error'") ? 'error' : 'sincronizado';
      } else if (sql.includes('UPDATE estado_sync SET siguiente_cursor=?')) {
        cursor = (args[0] as string | null) ?? null;
        ultimaSync = String(args[1]);
      } else if (sql.includes('INSERT INTO control_operaciones')) {
        control.estado = String(args[0]);
        control.titular = String(args[1]);
        control.version = Number(args[2]);
        control.solicitud_id = (args[3] as string | null) ?? null;
        control.bloqueado_escritura = Number(args[4]);
      }
      return { changes: 1 };
    }),
  };

  return db;
}

describe('P1.1 — Recuperación de operaciones pendientes y aislamiento', () => {
  let db: ReturnType<typeof crearDbSimulada>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSeqUuid = 0;
    db = crearDbSimulada();
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO_A);
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue(db as never);
    (conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(
      async (fn) => fn(db as never),
    );
    (hayConexion as jest.MockedFunction<typeof hayConexion>).mockResolvedValue(true);
  });

  test('Caso 1: dos dependencia_pendiente consecutivas conservan la venta pendiente y se confirma tras sincronizar el cliente', async () => {
    const clienteId = '11111111-1111-4111-8111-111111111111';
    const ventaId = '22222222-2222-4222-8222-222222222222';
    const ventaOp = '33333333-3333-4333-8333-333333333333';
    db.clientes.push({ id: clienteId, usuario_id: USUARIO_A, estado_sync: 'sincronizado' });
    db.ventas.push({ id: ventaId, usuario_id: USUARIO_A, estado_sync: 'pendiente' });
    db.cola.push({
      orden_local: 1,
      id_operacion: ventaOp,
      usuario_id: USUARIO_A,
      tipo: 'venta.crear',
      entidad_id: ventaId,
      datos: JSON.stringify({
        modalidad: 'credito',
        fecha: '2026-12-30',
        cliente_id: clienteId,
        items: [{ id: '44444444-4444-4444-8444-444444444444', concepto: 'Arroz', cantidad: 1, precio_unitario: 1000 }],
        total: 1000,
        numero_cuotas: 1,
        frecuencia: 'mensual',
        fecha_primera_cuota: '2027-01-30',
        cuotas: [{ id: '55555555-5555-4555-8555-555555555555', numero: 1, fecha_vencimiento: '2027-01-30', monto: 1000 }],
      }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'pendiente',
      codigo_error: null,
      motivo_error: null,
      intentos: 0,
    });

    const postMock = jest.fn<(...args: unknown[]) => Promise<{ data: unknown }>>()
      .mockResolvedValueOnce({
        data: {
          resultados: [{
            id_operacion: ventaOp,
            resultado: 'reintentar',
            resultado_original: null,
            codigo: 'dependencia_pendiente',
            motivo: 'Cliente aún pendiente',
            registros: null,
            diferencias: [],
          }],
        },
      })
      .mockResolvedValueOnce({
        data: {
          resultados: [{
            id_operacion: ventaOp,
            resultado: 'reintentar',
            resultado_original: null,
            codigo: 'dependencia_pendiente',
            motivo: 'Cliente aún pendiente',
            registros: null,
            diferencias: [],
          }],
        },
      })
      .mockResolvedValueOnce({
        data: {
          resultados: [{
            id_operacion: ventaOp,
            resultado: 'aceptada',
            resultado_original: null,
            codigo: null,
            motivo: null,
            registros: { items: [], cuotas: [], abonos: [], abonos_cuotas: [], recordatorios: [] },
            diferencias: [],
          }],
        },
      });
    const getMock = jest.fn(async () => ({
      data: {
        version_contrato: 1,
        cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] },
        siguiente_cursor: 'cur-1',
        hay_mas: false,
      },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: getMock,
    } as never);

    // Primer ciclo: dos respuestas dependencia_pendiente -> NO pasa a error ni agota la cola
    await sincronizarVentas();
    expect(db.cola[0]?.estado).toBe('pendiente');
    expect(db.cola[0]?.codigo_error).toBe('dependencia_pendiente');
    expect(db.cola[0]?.id_operacion).toBe(ventaOp);
    expect(db.ventas[0]?.estado_sync).toBe('pendiente');

    const resumen = await obtenerResumenPendientes();
    expect(resumen.pendientes).toBe(1);
    expect(resumen.requierenRevision).toBe(0);
    expect(resumen.items[0]?.accion).toBe('ver_cliente');
    expect(resumen.items[0]?.motivoUsuario).toContain('guardada en tu celular');

    // Segundo ciclo (tras reinicio / confirmación del cliente): confirma con el MISMO id_operacion
    await sincronizarVentas();
    expect(db.cola).toHaveLength(0);
    expect(postMock).toHaveBeenCalledTimes(3);
  });

  test('Caso 2: venta independiente termina sin esperar a venta con cliente pendiente', async () => {
    const clientePendiente = '11111111-1111-4111-8111-111111111111';
    const clienteSync = '11111111-1111-4111-8111-111111111112';
    const ventaBloqueadaOp = '33333333-3333-4333-8333-333333333331';
    const ventaLibreOp = '33333333-3333-4333-8333-333333333332';
    db.clientes.push(
      { id: clientePendiente, usuario_id: USUARIO_A, estado_sync: 'pendiente' },
      { id: clienteSync, usuario_id: USUARIO_A, estado_sync: 'sincronizado' },
    );
    db.cola.push(
      {
        orden_local: 1,
        id_operacion: ventaBloqueadaOp,
        usuario_id: USUARIO_A,
        tipo: 'venta.crear',
        entidad_id: '22222222-2222-4222-8222-222222222221',
        datos: JSON.stringify({
          modalidad: 'contado',
          fecha: '2026-12-30',
          cliente_id: clientePendiente,
          items: [{ id: '44444444-4444-4444-8444-444444444441', concepto: 'A', cantidad: 1, precio_unitario: 500 }],
          total: 500,
          pago: { id: '55555555-5555-4555-8555-555555555551', metodo_pago: 'efectivo' },
        }),
        creado_en: '2026-12-30T00:00:00.000Z',
        estado: 'pendiente',
        codigo_error: null,
        motivo_error: null,
        intentos: 0,
      },
      {
        orden_local: 2,
        id_operacion: ventaLibreOp,
        usuario_id: USUARIO_A,
        tipo: 'venta.crear',
        entidad_id: '22222222-2222-4222-8222-222222222222',
        datos: JSON.stringify({
          modalidad: 'contado',
          fecha: '2026-12-30',
          cliente_id: clienteSync,
          items: [{ id: '44444444-4444-4444-8444-444444444442', concepto: 'B', cantidad: 1, precio_unitario: 700 }],
          total: 700,
          pago: { id: '55555555-5555-4555-8555-555555555552', metodo_pago: 'efectivo' },
        }),
        creado_en: '2026-12-30T00:01:00.000Z',
        estado: 'pendiente',
        codigo_error: null,
        motivo_error: null,
        intentos: 0,
      },
    );

    const postMock = jest.fn(async () => ({
      data: {
        resultados: [{
          id_operacion: ventaLibreOp,
          resultado: 'aceptada',
          resultado_original: null,
          codigo: null,
          motivo: null,
          registros: { items: [], cuotas: [], abonos: [], abonos_cuotas: [], recordatorios: [] },
          diferencias: [],
        }],
      },
    }));
    const getMock = jest.fn(async () => ({
      data: {
        version_contrato: 1,
        cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] },
        siguiente_cursor: 'cur-2',
        hay_mas: false,
      },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: getMock,
    } as never);

    await sincronizarVentas();
    expect(db.cola.map((c) => c.id_operacion)).toEqual([ventaBloqueadaOp]);
  });

  test('Caso 3 y Caso 5: error definitivo de cliente + conflicto_idempotencia preservan evidencia y acciones reales', async () => {
    const clienteId = '11111111-1111-4111-8111-111111111111';
    const ventaId = '22222222-2222-4222-8222-222222222221';
    const abonoOp = '55555555-5555-4555-8555-555555555555';
    db.clientes.push({ id: clienteId, usuario_id: USUARIO_A, estado_sync: 'error' });
    db.ventas.push({ id: ventaId, usuario_id: USUARIO_A, estado_sync: 'pendiente' });
    db.cola.push(
      {
        orden_local: 1,
        id_operacion: '11111111-1111-4111-8111-000000000001',
        usuario_id: USUARIO_A,
        tipo: 'cliente.crear',
        entidad_id: clienteId,
        datos: JSON.stringify({ nombre: 'Juan', telefono: '000' }),
        creado_en: '2026-12-30T00:00:00.000Z',
        estado: 'error',
        codigo_error: 'datos_invalidos',
        motivo_error: 'Teléfono inválido',
        intentos: 1,
      },
      {
        orden_local: 2,
        id_operacion: '22222222-2222-4222-8222-000000000002',
        usuario_id: USUARIO_A,
        tipo: 'venta.crear',
        entidad_id: ventaId,
        datos: JSON.stringify({
          modalidad: 'contado',
          fecha: '2026-12-30',
          cliente_id: clienteId,
          items: [{ id: '44444444-4444-4444-8444-444444444441', concepto: 'Item', cantidad: 1, precio_unitario: 1000 }],
          total: 1000,
          pago: { id: '55555555-5555-4555-8555-555555555551', metodo_pago: 'efectivo' },
        }),
        creado_en: '2026-12-30T00:01:00.000Z',
        estado: 'pendiente',
        codigo_error: null,
        motivo_error: null,
        intentos: 0,
      },
      {
        orden_local: 3,
        id_operacion: abonoOp,
        usuario_id: USUARIO_A,
        tipo: 'abono.crear',
        entidad_id: '66666666-6666-4666-8666-666666666666',
        datos: JSON.stringify({ venta_id: ventaId, monto: 5000, metodo_pago: 'efectivo', fecha_pago: '2026-12-30' }),
        creado_en: '2026-12-30T00:02:00.000Z',
        estado: 'error',
        codigo_error: 'conflicto_idempotencia',
        motivo_error: 'El identificador de operación ya fue usado con datos distintos',
        intentos: 1,
      },
    );

    const getMock = jest.fn(async () => ({
      data: {
        version_contrato: 1,
        cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] },
        siguiente_cursor: 'cur-3',
        hay_mas: false,
      },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: jest.fn(),
      get: getMock,
    } as never);

    await sincronizarVentas();
    const resumen = await obtenerResumenPendientes();
    expect(resumen.requierenRevision).toBe(3);
    expect(resumen.items.find((i) => i.entidadId === ventaId)?.accion).toBe('corregir_cliente');
    expect(resumen.items.find((i) => i.idOperacion === abonoOp)?.accion).toBe('revisar_diferencia');

    // Al corregir el cliente, cliente y venta dependiente pasan a pendiente con nuevos UUIDs; el conflicto NO se toca
    await reencolarClienteTrasCorreccion(clienteId, { nombre: 'Juan Pérez', telefono: '+593991234567' });
    expect(db.cola.find((c) => c.entidad_id === clienteId)?.estado).toBe('pendiente');
    expect(db.cola.find((c) => c.entidad_id === ventaId)?.estado).toBe('pendiente');
    expect(db.cola.find((c) => c.id_operacion === abonoOp)?.codigo_error).toBe('conflicto_idempotencia');
  });

  test('Caso 4 y Caso 6: reintento simultáneo manual/automático usa mutex único y HTTP 429 conserva cursor', async () => {
    const abonoOp = '55555555-5555-4555-8555-555555555555';
    db.ventas.push({ id: '22222222-2222-4222-8222-222222222222', usuario_id: USUARIO_A, estado_sync: 'sincronizado' });
    db.abonos.push({ id: '66666666-6666-4666-8666-666666666666', usuario_id: USUARIO_A, estado_sync: 'pendiente' });
    db.cola.push({
      orden_local: 1,
      id_operacion: abonoOp,
      usuario_id: USUARIO_A,
      tipo: 'abono.crear',
      entidad_id: '66666666-6666-4666-8666-666666666666',
      datos: JSON.stringify({ venta_id: '22222222-2222-4222-8222-222222222222', monto: 2000, metodo_pago: 'efectivo', fecha: '2026-12-30' }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'pendiente',
      codigo_error: null,
      motivo_error: null,
      intentos: 0,
    });

    const postMock = jest.fn(async () => ({
      data: {
        resultados: [{
          id_operacion: abonoOp,
          resultado: 'aceptada',
          resultado_original: null,
          codigo: null,
          motivo: null,
          registros: { items: [], cuotas: [], abonos: [], abonos_cuotas: [], recordatorios: [] },
          diferencias: [],
        }],
      },
    }));
    const error429 = Object.assign(new Error('429'), {
      isAxiosError: true,
      response: { status: 429, headers: { 'retry-after': '15' }, data: { error: { codigo: 'limite_solicitudes' } } },
    });
    const getMock = jest.fn<() => Promise<unknown>>().mockRejectedValueOnce(error429);
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: getMock,
    } as never);

    const [r1, r2] = await Promise.all([sincronizarCuenta(), sincronizarCuenta()]);
    expect(postMock).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
    expect(r1.estado).toBe('limite');
    expect(r1.reintentarEnSegundos).toBe(15);
    expect(db.cola).toHaveLength(0);
  });

  test('Caso 7 y Caso 8: aislamiento entre cuentas al cambiar de usuario y protección en logout/C-01', async () => {
    db.clientes.push({ id: '11111111-1111-4111-8111-111111111111', usuario_id: USUARIO_A, estado_sync: 'error' });
    db.cola.push({
      orden_local: 1,
      id_operacion: '11111111-1111-4111-8111-000000000001',
      usuario_id: USUARIO_A,
      tipo: 'cliente.crear',
      entidad_id: '11111111-1111-4111-8111-111111111111',
      datos: JSON.stringify({ nombre: 'Solo A', telefono: '+593991234567' }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'error',
      codigo_error: 'datos_invalidos',
      motivo_error: 'Dato inválido',
      intentos: 1,
    });

    // Cuenta A ve su pendiente y queda protegida en logout y en cesión C-01
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'pendientes', pendientes: 0, errores: 1 });
    const postC01 = jest.fn(async (url: string) => {
      if (url === '/api/v1/control/responder-movil') {
        return { data: { estado: 'cesion_en_curso', titular: 'ninguno', version: 2, solicitud_id: 'sol-1', punto_corte_cursor: null, ultima_sync_completa_en: null, actualizado_en: '2026-12-30T00:00:00.000Z' } };
      }
      return { data: {} };
    });
    const getC01 = jest.fn(async () => ({
      data: { version_contrato: 1, cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] }, siguiente_cursor: 'cur-4', hay_mas: false },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postC01,
      get: getC01,
    } as never);
    const resTransfer = await aceptarYTransferirControlAWeb('sol-1');
    expect(resTransfer.pendientesSinResolver).toBe(1);

    // Al cambiar a cuenta B, los pendientes de A NO aparecen ni se procesan bajo B
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO_B);
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    const resumenB = await obtenerResumenPendientes();
    expect(resumenB.total).toBe(0);
    await sincronizarClientes();
  });

  test('Caso 8b: operaciones con usuario_id nulo se aíslan mediante la entidad propietaria', async () => {
    const clienteAId = '11111111-1111-4111-8111-111111111119';
    const opNulaId = '11111111-1111-4111-8111-000000000009';
    db.clientes.push({ id: clienteAId, usuario_id: USUARIO_A, estado_sync: 'pendiente' });
    db.cola.push({
      orden_local: 1,
      id_operacion: opNulaId,
      usuario_id: null,
      tipo: 'cliente.crear',
      entidad_id: clienteAId,
      datos: JSON.stringify({ nombre: 'Legacy A', telefono: '+593991234567' }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'pendiente',
      codigo_error: null,
      motivo_error: null,
      intentos: 0,
    });

    // Bajo USUARIO_A sí se detecta por el propietario de clientes
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'pendientes', pendientes: 1, errores: 0 });
    expect((await obtenerResumenPendientes()).items.map((i) => i.idOperacion)).toEqual([opNulaId]);

    // Bajo USUARIO_B no aparece ni en logout, ni en resumen, ni se envía en sincronizarClientes
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO_B);
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    expect((await obtenerResumenPendientes()).total).toBe(0);

    const postMock = jest.fn();
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: jest.fn(async () => ({
        data: {
          version_contrato: 1,
          cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] },
          siguiente_cursor: 'cur-b',
          hay_mas: false,
        },
      })),
    } as never);
    await sincronizarClientes();
    expect(postMock).not.toHaveBeenCalled();
  });

  test('A3: tras corregir cliente rechazado, sincronizarClientes confirma cliente, procesa la venta única y habilita logout y C-01', async () => {
    const clienteId = '11111111-1111-4111-8111-111111111121';
    const ventaId = '22222222-2222-4222-8222-222222222221';
    db.clientes.push({ id: clienteId, usuario_id: USUARIO_A, estado_sync: 'error' });
    db.ventas.push({ id: ventaId, usuario_id: USUARIO_A, estado_sync: 'error' });
    db.cola.push(
      {
        orden_local: 1,
        id_operacion: '11111111-1111-4111-8111-000000000021',
        usuario_id: USUARIO_A,
        tipo: 'cliente.crear',
        entidad_id: clienteId,
        datos: JSON.stringify({ nombre: 'Carlos', telefono: '000' }),
        creado_en: '2026-12-30T00:00:00.000Z',
        estado: 'error',
        codigo_error: 'datos_invalidos',
        motivo_error: 'Teléfono inválido',
        intentos: 1,
      },
      {
        orden_local: 2,
        id_operacion: '22222222-2222-4222-8222-000000000022',
        usuario_id: USUARIO_A,
        tipo: 'venta.crear',
        entidad_id: ventaId,
        datos: JSON.stringify({
          modalidad: 'contado',
          fecha: '2026-12-30',
          cliente_id: clienteId,
          items: [{ id: '44444444-4444-4444-8444-444444444421', concepto: 'Aceite', cantidad: 1, precio_unitario: 1200 }],
          total: 1200,
          pago: { id: '55555555-5555-4555-8555-555555555521', metodo_pago: 'efectivo' },
        }),
        creado_en: '2026-12-30T00:01:00.000Z',
        estado: 'error',
        codigo_error: 'dependencia_rechazada',
        motivo_error: 'La operación de la que depende fue rechazada',
        intentos: 0,
      },
    );

    await reencolarClienteTrasCorreccion(clienteId, { nombre: 'Carlos Gómez', telefono: '+593991234567' });

    const clienteOpId = db.cola.find((c) => c.entidad_id === clienteId)!.id_operacion;
    const ventaOpId = db.cola.find((c) => c.entidad_id === ventaId)!.id_operacion;

    const postMock = jest.fn(async (_url: string, body: { operaciones?: Array<{ id_operacion: string; tipo: string }> }) => {
      const op = body.operaciones?.[0];
      if (op?.tipo === 'cliente.crear') {
        return {
          data: {
            resultados: [{
              id_operacion: clienteOpId,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: {
                cliente: {
                  id: clienteId,
                  usuario_id: USUARIO_A,
                  nombre: 'Carlos Gómez',
                  telefono: '+593991234567',
                  direccion: null,
                  notas: null,
                  recordatorios_activos: true,
                  limite_credito: null,
                  creado_en: '2026-12-30T00:00:00.000Z',
                  actualizado_en: '2026-12-30T00:02:00.000Z',
                },
              },
            }],
          },
        };
      }
      if (op?.tipo === 'venta.crear') {
        return {
          data: {
            resultados: [{
              id_operacion: ventaOpId,
              resultado: 'aceptada',
              resultado_original: null,
              codigo: null,
              motivo: null,
              registros: { items: [], cuotas: [], abonos: [], abonos_cuotas: [], recordatorios: [] },
              diferencias: [],
            }],
          },
        };
      }
      if (_url === '/api/v1/control/responder-movil') {
        return { data: { estado: 'cesion_en_curso', titular: 'ninguno', version: 2, solicitud_id: 'sol-a3', punto_corte_cursor: null, ultima_sync_completa_en: null, actualizado_en: '2026-12-30T00:03:00.000Z' } };
      }
      return { data: { estado: 'web_activo', titular: 'web', version: 3, solicitud_id: null, punto_corte_cursor: null, ultima_sync_completa_en: '2026-12-30T00:03:00.000Z', actualizado_en: '2026-12-30T00:03:00.000Z' } };
    });
    const getMock = jest.fn(async () => ({
      data: { version_contrato: 1, cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] }, siguiente_cursor: 'cur-a3', hay_mas: false },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: getMock,
    } as never);

    await sincronizarClientes();
    expect(db.cola).toHaveLength(0);
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'sinPendientes', motivo: 'colaVacia' });

    const transfer = await aceptarYTransferirControlAWeb('sol-a3');
    expect(transfer.pendientesSinResolver).toBe(0);
    expect(transfer.estado.titular).toBe('web');
  });

  test('A4 (móvil): tras respuesta perdida de abono, reintento manual y automático simultáneo conserva UUID y recupera resultado duplicada/aceptada', async () => {
    const ventaId = '22222222-2222-4222-8222-222222222244';
    const abonoId = '66666666-6666-4666-8666-666666666644';
    const abonoOp = '55555555-5555-4555-8555-555555555544';
    db.ventas.push({ id: ventaId, usuario_id: USUARIO_A, estado_sync: 'sincronizado' });
    db.abonos.push({ id: abonoId, usuario_id: USUARIO_A, estado_sync: 'pendiente' });
    db.cola.push({
      orden_local: 1,
      id_operacion: abonoOp,
      usuario_id: USUARIO_A,
      tipo: 'abono.crear',
      entidad_id: abonoId,
      datos: JSON.stringify({ venta_id: ventaId, monto: 2000, metodo_pago: 'efectivo', fecha: '2026-12-30' }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'pendiente',
      codigo_error: null,
      motivo_error: null,
      intentos: 0,
    });

    const errorRed = Object.assign(new Error('network lost'), { isAxiosError: true, code: 'ERR_NETWORK' });
    const postMock = jest.fn<(...args: unknown[]) => Promise<unknown>>()
      .mockRejectedValueOnce(errorRed)
      .mockRejectedValueOnce(errorRed)
      .mockResolvedValueOnce({
        data: {
          resultados: [{
            id_operacion: abonoOp,
            resultado: 'duplicada',
            resultado_original: 'aceptada',
            codigo: null,
            motivo: null,
            registros: { items: [], cuotas: [], abonos: [], abonos_cuotas: [], recordatorios: [] },
            diferencias: [],
          }],
        },
      });
    const getMock = jest.fn(async () => ({
      data: { version_contrato: 1, cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] }, siguiente_cursor: 'cur-a4', hay_mas: false },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: postMock,
      get: getMock,
    } as never);

    // 1er envío: se pierde la respuesta tras confirmación -> movimiento sigue pendiente con el mismo UUID y monto
    const primerIntento = await sincronizarCuenta();
    expect(primerIntento.estado).toBe('sinConexion');
    expect(db.cola).toHaveLength(1);
    expect(db.cola[0]?.id_operacion).toBe(abonoOp);

    // Reintento simultáneo manual + automático: 1 único POST con mismo UUID y contenido -> recupera resultado y limpia cola
    const llamadasAntes = postMock.mock.calls.length;
    const [rManual, rAuto] = await Promise.all([sincronizarCuenta(), sincronizarCuenta()]);
    expect(postMock.mock.calls.length - llamadasAntes).toBe(1);
    expect(rManual.estado).toBe('ok');
    expect(rAuto.estado).toBe('ok');
    expect(db.cola).toHaveLength(0);
  });

  test('A8 variantes 1 y 2: fila huérfana con usuario_id NULL no se apropia ni borra, y respuesta tardía de A no afecta estado de B', async () => {
    // Variante 1: fila con usuario_id NULL cuya entidad no pertenece a ninguna cuenta local conocida
    const opHuerfana = '99999999-1111-4111-8111-000000000099';
    db.cola.push({
      orden_local: 1,
      id_operacion: opHuerfana,
      usuario_id: null,
      tipo: 'venta.crear',
      entidad_id: '22222222-9999-4999-8999-999999999999',
      datos: JSON.stringify({ modalidad: 'contado', fecha: '2026-12-30', items: [{ id: '44444444-4444-4444-8444-444444444499', concepto: 'X', cantidad: 1, precio_unitario: 100 }], total: 100, pago: { id: '55555555-5555-4555-8555-555555555599', metodo_pago: 'efectivo' } }),
      creado_en: '2026-12-30T00:00:00.000Z',
      estado: 'pendiente',
      codigo_error: null,
      motivo_error: null,
      intentos: 0,
    });
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    expect((await obtenerResumenPendientes()).total).toBe(0);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO_B);
    expect(await comprobarPendientesLogout()).toEqual({ tipo: 'sinPendientes', motivo: 'colaVacia' });
    expect((await obtenerResumenPendientes()).total).toBe(0);
    expect(db.cola.find((c) => c.id_operacion === opHuerfana)).toBeDefined();

    // Variante 2: operación de A termina cuando B ya es la cuenta activa -> no actualiza cursor/UI de B
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>)
      .mockResolvedValueOnce(USUARIO_A) // inicio de sincronizarCuenta / sincronizarVentas
      .mockResolvedValueOnce(USUARIO_A) // sincronizarVentas obtenerUsuarioIdActivo
      .mockResolvedValue(USUARIO_B);    // cambio de contexto a B antes de cerrar el ciclo
    const getMock = jest.fn(async () => ({
      data: { version_contrato: 1, cambios: { clientes: [], productos: [], ventas: [], items: [], cuotas: [], abonos: [], abonos_cuotas: [], egresos: [], recordatorios: [], configuracion_recordatorios: [] }, siguiente_cursor: 'cur-tardio-a', hay_mas: false },
    }));
    (crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({
      post: jest.fn(),
      get: getMock,
    } as never);

    const resTardio = await sincronizarCuenta();
    expect(resTardio.estado).toBe('parcial');
    expect((await db.getFirstAsync('SELECT * FROM estado_sync') as { siguiente_cursor: string | null } | null)?.siguiente_cursor).toBeNull();
  });
});
