import { format } from 'date-fns';
import { randomUUID } from 'expo-crypto';

import {
  conTransaccionLocal,
  obtenerBaseDatosLocal,
  obtenerUsuarioIdActivo,
} from '@/db/baseDatos';
import { exigirRegistroOfflinePermitido } from '@/sync/estadoOffline.service';

export type EstadoSyncCliente = 'pendiente' | 'sincronizado' | 'error';
export type ComportamientoPagoCliente = 'puntual' | 'con_atrasos' | 'moroso' | 'sin_creditos';

export type ClienteLocal = {
  id: string;
  usuarioId: string;
  nombre: string;
  telefono: string;
  direccion: string | null;
  notas: string | null;
  recordatoriosActivos: boolean;
  limiteCredito?: number | null;
  creadoEn: string;
  actualizadoEn: string;
  estadoSync: EstadoSyncCliente;
};

// RF-13: próxima cuota con saldo del cliente (puede estar vencida o parcial).
export type ProximaCuotaCliente = { fecha: string; numero: number; pendiente: number };

// RF-09/RF-24: resumen calculado para la lista; el saldo usa las ventas a crédito
// no anuladas y los abonos vigentes, igual que la lista de ventas.
// RF-12 CA3/RF-13 CA1: los tres campos de crédito son opcionales para no romper a
// los consumidores existentes (selectores de cliente de ventas) que solo usan datos básicos.
export type ClienteResumen = ClienteLocal & {
  saldoPendiente: number;
  ultimaActividad: string | null;
  proximaCuota?: ProximaCuotaCliente | null;
  tieneCuotaVencida?: boolean;
  datosIncompletos?: boolean;
  comportamientoPago?: ComportamientoPagoCliente;
};

type ClienteFilaResumen = ClienteFila & {
  saldo_pendiente: number | null;
  ultima_actividad: string | null;
};

type ClienteFila = {
  id: string; usuario_id: string; nombre: string; telefono: string; direccion: string | null;
  notas: string | null; recordatorios_activos: number; limite_credito?: number | null;
  creado_en: string; actualizado_en: string;
  estado_sync: EstadoSyncCliente;
};

export type DatosCliente = {
  nombre: string;
  telefono: string;
  direccion?: string | null;
  notas?: string | null;
  limite_credito?: number | null;
};

const convertir = (fila: ClienteFila): ClienteLocal => ({
  id: fila.id, usuarioId: fila.usuario_id, nombre: fila.nombre, telefono: fila.telefono,
  direccion: fila.direccion, notas: fila.notas, recordatoriosActivos: fila.recordatorios_activos === 1,
  limiteCredito:
    fila.limite_credito === null || fila.limite_credito === undefined
      ? null
      : Number(fila.limite_credito),
  creadoEn: fila.creado_en, actualizadoEn: fila.actualizado_en, estadoSync: fila.estado_sync,
});

// RN 5.6.1/RF-24 CA1: una sola fuente de pagado por venta (abonos vigentes de
// cualquier tipo, incluidos contado e inicial). Los importes son enteros en centavos.
type CreditoBase = { ventaId: string; clienteId: string | null; fecha: string; total: number; saldo: number };
type CuotaPendiente = { ventaId: string; numero: number; fecha: string; pendiente: number };

const numeroSeguro = (valor: number | null | undefined): number => {
  const numero = Number(valor ?? 0);
  return Number.isFinite(numero) ? numero : 0;
};

async function cargarCreditosBase(usuarioId: string, clienteId?: string): Promise<CreditoBase[]> {
  const db = await obtenerBaseDatosLocal();
  const filas = await db.getAllAsync<{
    id: string; cliente_id: string | null; fecha: string; total: number; pagado: number | null;
  }>(
    `SELECT v.id, v.cliente_id, v.fecha, v.total, COALESCE(p.pagado, 0) AS pagado
     FROM ventas v
     LEFT JOIN (
       SELECT a.venta_id AS venta_id, SUM(a.monto) AS pagado
       FROM abonos a
       WHERE a.usuario_id = ? AND a.estado = 'vigente'
         AND a.tipo IN ('contado', 'pago_inicial', 'abono')
       GROUP BY a.venta_id
     ) p ON p.venta_id = v.id
     WHERE v.usuario_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada'
       ${clienteId ? 'AND v.cliente_id = ?' : ''}`,
    ...(clienteId ? [usuarioId, usuarioId, clienteId] : [usuarioId, usuarioId]),
  );
  return filas.map((fila) => ({
    ventaId: fila.id,
    clienteId: fila.cliente_id,
    fecha: fila.fecha,
    total: numeroSeguro(fila.total),
    saldo: Math.max(0, numeroSeguro(fila.total) - numeroSeguro(fila.pagado)),
  }));
}

// RF-23/RF-24 CA1: el pagado de la cuota sale de las aplicaciones de abonos
// vigentes y, sin aplicaciones, del respaldo `monto_pagado` (mismo patrón que
// panel.repository.ts). Se aísla por usuario_id en la cuota, la venta y la aplicación.
async function cargarCuotasCredito(usuarioId: string, clienteId?: string): Promise<CuotaPendiente[]> {
  const db = await obtenerBaseDatosLocal();
  const filas = await db.getAllAsync<{
    venta_id: string; numero: number; fecha_vencimiento: string; monto: number; pagado: number | null;
  }>(
    `SELECT q.venta_id, q.numero, q.fecha_vencimiento, q.monto,
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(CASE WHEN a.estado = 'vigente' THEN ac.monto_aplicado ELSE 0 END)) END AS pagado
     FROM cuotas q
     JOIN ventas v ON v.id = q.venta_id AND v.usuario_id = q.usuario_id
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id AND ac.usuario_id = q.usuario_id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.usuario_id = q.usuario_id AND a.estado = 'vigente'
     WHERE q.usuario_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada'
       ${clienteId ? 'AND v.cliente_id = ?' : ''}
     GROUP BY q.id
     ORDER BY q.fecha_vencimiento ASC, q.numero ASC, q.id ASC`,
    ...(clienteId ? [usuarioId, clienteId] : [usuarioId]),
  );
  return filas
    .map((fila) => ({
      ventaId: fila.venta_id,
      numero: numeroSeguro(fila.numero),
      fecha: fila.fecha_vencimiento,
      pendiente: Math.max(0, numeroSeguro(fila.monto) - numeroSeguro(fila.pagado)),
    }))
    .filter((cuota) => cuota.pendiente > 0);
}

function agruparCuotasPendientes(cuotas: CuotaPendiente[]): Map<string, CuotaPendiente[]> {
  const porVenta = new Map<string, CuotaPendiente[]>();
  // La consulta llega ordenada por fecha_vencimiento, numero e id; al conservar
  // ese orden, la primera pendiente de cada crédito es la próxima cuota.
  for (const cuota of cuotas) {
    const lista = porVenta.get(cuota.ventaId) ?? [];
    lista.push(cuota);
    porVenta.set(cuota.ventaId, lista);
  }
  return porVenta;
}

function resumirCreditos(
  creditos: CreditoBase[],
  pendientesPorVenta: Map<string, CuotaPendiente[]>,
  hoy: string,
): {
  proximaCuota: ProximaCuotaCliente | null;
  tieneCuotaVencida: boolean;
  datosIncompletos: boolean;
} {
  // RF-13: solo cuentan créditos activos (saldo > 0 de ventas no anuladas).
  const activos = creditos.filter((credito) => credito.saldo > 0);
  const proximas = activos
    .flatMap((credito) => pendientesPorVenta.get(credito.ventaId) ?? [])
    // Orden global por fecha, número e id para elegir la próxima cuota del cliente.
    .sort((a, b) => {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      if (a.numero !== b.numero) return a.numero - b.numero;
      return a.ventaId < b.ventaId ? -1 : a.ventaId > b.ventaId ? 1 : 0;
    });
  const primera = proximas[0] ?? null;
  return {
    proximaCuota: primera
      ? { fecha: primera.fecha, numero: primera.numero, pendiente: primera.pendiente }
      : null,
    // RF-13 CA2: hoy todavía no es mora; solo una fecha anterior a hoy.
    tieneCuotaVencida: proximas.some((cuota) => cuota.fecha < hoy),
    // RF-12 CA3: crédito activo sin cronograma con saldo pendiente = datos incompletos.
    datosIncompletos: activos.some(
      (credito) => (pendientesPorVenta.get(credito.ventaId) ?? []).length === 0,
    ),
  };
}

export async function listarClientes(
  busqueda = '',
  hoy: string = format(new Date(), 'yyyy-MM-dd'),
): Promise<ClienteResumen[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const texto = busqueda.trim();
  const filas = await db.getAllAsync<ClienteFilaResumen>(
    `SELECT clientes.*,
       COALESCE((
         SELECT SUM(MAX(0, v.total - COALESCE((
           SELECT SUM(a.monto) FROM abonos a
           WHERE a.venta_id = v.id AND a.usuario_id = v.usuario_id
             AND a.estado = 'vigente' AND a.tipo IN ('contado', 'pago_inicial', 'abono')
         ), 0)))
         FROM ventas v
         WHERE v.cliente_id = clientes.id AND v.usuario_id = clientes.usuario_id
           AND v.modalidad = 'credito' AND v.estado <> 'anulada'
       ), 0) AS saldo_pendiente,
       (SELECT MAX(v.fecha) FROM ventas v
         WHERE v.cliente_id = clientes.id AND v.usuario_id = clientes.usuario_id
           AND v.estado <> 'anulada') AS ultima_actividad
     FROM clientes
     WHERE usuario_id = ? AND (instr(lower(nombre), lower(?)) > 0 OR instr(telefono, ?) > 0)
     ORDER BY nombre COLLATE NOCASE ASC, id ASC`,
    usuarioId, texto, texto,
  );
  // RF-12 CA3/RF-13: los créditos y las cuotas se consultan por separado y se
  // agregan en memoria para no multiplicar filas (cada venta antes de sus cuotas).
  const [creditos, cuotas] = await Promise.all([
    cargarCreditosBase(usuarioId),
    cargarCuotasCredito(usuarioId),
  ]);
  const creditosPorCliente = new Map<string, CreditoBase[]>();
  for (const credito of creditos) {
    if (!credito.clienteId) continue;
    const lista = creditosPorCliente.get(credito.clienteId) ?? [];
    lista.push(credito);
    creditosPorCliente.set(credito.clienteId, lista);
  }
  const pendientesPorVenta = agruparCuotasPendientes(cuotas);

  return filas.map((fila) => {
    const creditosCliente = creditosPorCliente.get(fila.id) ?? [];
    const resumen = resumirCreditos(creditosCliente, pendientesPorVenta, hoy);
    const comportamientoPago: ComportamientoPagoCliente =
      creditosCliente.length === 0
        ? 'sin_creditos'
        : resumen.tieneCuotaVencida
          ? 'moroso'
          : 'puntual';
    return {
      ...convertir(fila),
      saldoPendiente: Math.max(0, Number(fila.saldo_pendiente) || 0),
      ultimaActividad: fila.ultima_actividad ?? null,
      proximaCuota: resumen.proximaCuota,
      tieneCuotaVencida: resumen.tieneCuotaVencida,
      datosIncompletos: resumen.datosIncompletos,
      comportamientoPago,
    };
  });
}

export type CreditoActivoCliente = {
  ventaId: string;
  fecha: string;
  total: number;
  saldo: number;
  cuotasPendientes: number;
  proximaCuota: { numero: number; fechaVencimiento: string; pendiente: number } | null;
  datosIncompletos: boolean;
};

// RF-12 CA3: créditos activos del cliente con saldo y próxima cuota. La próxima es
// la primera con pendiente > 0 por fecha_vencimiento, número e id (puede estar
// vencida o parcial). Si un crédito activo no tiene cuotas pendientes se marca
// como datos incompletos (falta el cronograma local).
export async function obtenerCreditosActivosCliente(id: string): Promise<CreditoActivoCliente[]> {
  const usuarioId = await obtenerUsuarioIdActivo();
  const [creditos, cuotas] = await Promise.all([
    cargarCreditosBase(usuarioId, id),
    cargarCuotasCredito(usuarioId, id),
  ]);
  const pendientesPorVenta = agruparCuotasPendientes(cuotas);
  return creditos
    .filter((credito) => credito.saldo > 0)
    .map((credito) => {
      const pendientes = pendientesPorVenta.get(credito.ventaId) ?? [];
      const primera = pendientes[0] ?? null;
      return {
        ventaId: credito.ventaId,
        fecha: credito.fecha,
        total: credito.total,
        saldo: credito.saldo,
        cuotasPendientes: pendientes.length,
        proximaCuota: primera
          ? { numero: primera.numero, fechaVencimiento: primera.fecha, pendiente: primera.pendiente }
          : null,
        datosIncompletos: pendientes.length === 0,
      };
    })
    .sort((a, b) => {
      if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      return a.ventaId < b.ventaId ? -1 : a.ventaId > b.ventaId ? 1 : 0;
    });
}

export type EventoHistorialCliente = {
  id: string;
  tipo: 'venta' | 'pago';
  ventaId: string;
  fecha: string;
  creadoEn: string;
  importe: number;
  estado: string;
  esAnulado: boolean;
  motivoAnulacion: string | null;
  tipoPago: 'contado' | 'pago_inicial' | 'abono' | null;
  metodoPago: 'efectivo' | 'transferencia' | null;
  referencia: string | null;
  codigoComprobante: string | null;
  codigoProvisional: string | null;
};

// RF-12 CA2: historial consolidado de ventas y pagos del cliente. Incluye TODOS
// los abonos (contado, pago_inicial y abono), así que la venta no se duplica por
// sus pagos; los anulados se conservan con bandera y motivo y quedan excluidos de
// los saldos (que se calculan en otras consultas). Orden: fecha descendente y,
// para desempatar de forma estable, creado_en y tipo/id descendentes.
export async function listarHistorialCliente(id: string): Promise<EventoHistorialCliente[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();

  const [ventas, abonos] = await Promise.all([
    db.getAllAsync<{
      id: string; fecha: string; creado_en: string; total: number; estado: string;
      motivo_anulacion: string | null; codigo_comprobante: string | null; codigo_provisional: string | null;
    }>(
      `SELECT v.id, v.fecha, v.creado_en, v.total, v.estado, v.motivo_anulacion,
         v.codigo_comprobante, v.codigo_provisional
       FROM ventas v
       WHERE v.usuario_id = ? AND v.cliente_id = ?`,
      usuarioId, id,
    ),
    db.getAllAsync<{
      id: string; venta_id: string; fecha: string; creado_en: string; monto: number; estado: string;
      tipo: 'contado' | 'pago_inicial' | 'abono'; metodo_pago: 'efectivo' | 'transferencia';
      referencia: string | null; motivo_anulacion: string | null;
      codigo_comprobante: string | null; codigo_provisional: string | null;
    }>(
      `SELECT a.id, a.venta_id, a.fecha, a.creado_en, a.monto, a.estado, a.tipo, a.metodo_pago,
         a.referencia, a.motivo_anulacion, a.codigo_comprobante, a.codigo_provisional
       FROM abonos a
       JOIN ventas v ON v.id = a.venta_id AND v.usuario_id = a.usuario_id
       WHERE a.usuario_id = ? AND v.cliente_id = ?`,
      usuarioId, id,
    ),
  ]);

  const historial: EventoHistorialCliente[] = [
    ...ventas.map((venta) => ({
      id: venta.id,
      tipo: 'venta' as const,
      ventaId: venta.id,
      fecha: venta.fecha,
      creadoEn: venta.creado_en,
      importe: numeroSeguro(venta.total),
      estado: venta.estado,
      esAnulado: venta.estado === 'anulada',
      motivoAnulacion: venta.motivo_anulacion,
      tipoPago: null,
      metodoPago: null,
      referencia: null,
      codigoComprobante: venta.codigo_comprobante,
      codigoProvisional: venta.codigo_provisional,
    })),
    ...abonos.map((abono) => ({
      id: abono.id,
      tipo: 'pago' as const,
      ventaId: abono.venta_id,
      fecha: abono.fecha,
      creadoEn: abono.creado_en,
      importe: numeroSeguro(abono.monto),
      estado: abono.estado,
      esAnulado: abono.estado !== 'vigente',
      motivoAnulacion: abono.motivo_anulacion,
      tipoPago: abono.tipo,
      metodoPago: abono.metodo_pago,
      referencia: abono.referencia,
      codigoComprobante: abono.codigo_comprobante,
      codigoProvisional: abono.codigo_provisional,
    })),
  ];

  historial.sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    if (a.creadoEn !== b.creadoEn) return a.creadoEn < b.creadoEn ? 1 : -1;
    if (a.tipo !== b.tipo) return a.tipo < b.tipo ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  return historial;
}

export type ResumenCliente = {
  saldoPendiente: number;
  ultimaActividad: string | null;
  creditos: number;
};

// RF-09/RF-24: saldo y actividad del cliente para su detalle, con la misma
// regla de ventas a crédito no anuladas y abonos vigentes que la lista.
export async function obtenerResumenCliente(id: string): Promise<ResumenCliente> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<{
    saldo_pendiente: number | null;
    ultima_actividad: string | null;
    creditos: number | null;
  }>(
    `SELECT COALESCE((
       SELECT SUM(MAX(0, v.total - COALESCE((
         SELECT SUM(a.monto) FROM abonos a
         WHERE a.venta_id = v.id AND a.usuario_id = v.usuario_id
           AND a.estado = 'vigente' AND a.tipo IN ('contado', 'pago_inicial', 'abono')
       ), 0)))
       FROM ventas v
       WHERE v.cliente_id = ? AND v.usuario_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada'
     ), 0) AS saldo_pendiente,
     (SELECT MAX(v.fecha) FROM ventas v WHERE v.cliente_id = ? AND v.usuario_id = ? AND v.estado <> 'anulada') AS ultima_actividad,
     (SELECT COUNT(*) FROM ventas v WHERE v.cliente_id = ? AND v.usuario_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada') AS creditos`,
    id, usuarioId, id, usuarioId, id, usuarioId,
  );
  return {
    saldoPendiente: Math.max(0, Number(fila?.saldo_pendiente) || 0),
    ultimaActividad: fila?.ultima_actividad ?? null,
    creditos: Math.max(0, Number(fila?.creditos) || 0),
  };
}

export async function obtenerComportamientoCliente(
  id: string,
  hoy: string = format(new Date(), 'yyyy-MM-dd'),
): Promise<ComportamientoPagoCliente> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<{
    estado: string;
    fecha_vencimiento: string;
    actualizado_en: string;
  }>(
    `SELECT c.estado, c.fecha_vencimiento, c.actualizado_en
     FROM cuotas c
     INNER JOIN ventas v ON v.id = c.venta_id
     WHERE c.usuario_id = ? AND v.usuario_id = ? AND v.cliente_id = ?
       AND v.modalidad = 'credito' AND v.estado <> 'anulada'`,
    usuarioId,
    usuarioId,
    id,
  );
  if (filas.length === 0) return 'sin_creditos';
  if (filas.some((c) => c.estado === 'vencida' || (c.estado !== 'pagada' && c.fecha_vencimiento < hoy))) {
    return 'moroso';
  }
  if (filas.some((c) => c.estado === 'pagada' && c.actualizado_en.slice(0, 10) > c.fecha_vencimiento)) {
    return 'con_atrasos';
  }
  return 'puntual';
}

export async function obtenerCliente(id: string): Promise<ClienteLocal | null> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<ClienteFila>('SELECT * FROM clientes WHERE id = ? AND usuario_id = ?', id, usuarioId);
  return fila ? convertir(fila) : null;
}

export async function buscarClientePorTelefono(telefono: string): Promise<ClienteLocal | null> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<ClienteFila>(
    'SELECT * FROM clientes WHERE usuario_id = ? AND telefono = ? ORDER BY creado_en ASC LIMIT 1', usuarioId, telefono,
  );
  return fila ? convertir(fila) : null;
}

// RF-09 CA4/RF-48: cliente y operación de cola se guardan en una sola transacción.
export async function crearClienteLocal(datos: DatosCliente): Promise<ClienteLocal> {
  await exigirRegistroOfflinePermitido();
  const usuarioId = await obtenerUsuarioIdActivo();
  const id = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();
  // RF-09 CA4/RNF-06: la transacción usa la conexión ya desbloqueada y se
  // serializa para no anidar `BEGIN` con otra escritura en curso.
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO clientes(id,usuario_id,nombre,telefono,direccion,notas,recordatorios_activos,limite_credito,creado_en,actualizado_en,estado_sync)
       VALUES(?,?,?,?,?,?,1,?,?,?, 'pendiente')`,
      id, usuarioId, datos.nombre, datos.telefono, datos.direccion ?? null, datos.notas ?? null,
      datos.limite_credito ?? null, ahora, ahora,
    );
    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado,usuario_id)
       VALUES(?,?,?,?,?,'pendiente',?)`,
      idOperacion, 'cliente.crear', id, JSON.stringify(datos), ahora, usuarioId,
    );
  });
  const cliente = await obtenerCliente(id);
  if (!cliente) throw new Error('cliente_no_persistido');
  return cliente;
}

export async function aplicarClienteServidor(cliente: {
  id: string; usuario_id: string; nombre: string; telefono: string; direccion: string | null; notas: string | null;
  recordatorios_activos: boolean; limite_credito?: number | null; creado_en: string; actualizado_en: string;
}, opciones: { protegerPendientes?: boolean } = {}): Promise<void> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  if (cliente.usuario_id !== usuarioId) throw new Error('cliente_ajeno');
  // RF-49: al recolocar el cursor no se pisa un cliente local aún no sincronizado.
  const guardaPendientes = opciones.protegerPendientes
    ? " WHERE clientes.estado_sync <> 'pendiente'"
    : '';
  await db.runAsync(
    `INSERT INTO clientes(id,usuario_id,nombre,telefono,direccion,notas,recordatorios_activos,limite_credito,creado_en,actualizado_en,estado_sync)
     VALUES(?,?,?,?,?,?,?,?,?,?,'sincronizado')
     ON CONFLICT(id) DO UPDATE SET nombre=excluded.nombre,telefono=excluded.telefono,direccion=excluded.direccion,
       notas=excluded.notas,recordatorios_activos=excluded.recordatorios_activos,limite_credito=excluded.limite_credito,
       creado_en=excluded.creado_en,actualizado_en=excluded.actualizado_en,estado_sync='sincronizado'${guardaPendientes}`,
    cliente.id, cliente.usuario_id, cliente.nombre, cliente.telefono, cliente.direccion, cliente.notas,
    cliente.recordatorios_activos ? 1 : 0, cliente.limite_credito ?? null, cliente.creado_en, cliente.actualizado_en,
  );
}
