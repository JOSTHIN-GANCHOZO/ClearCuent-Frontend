import { randomUUID } from 'expo-crypto';
import { format } from 'date-fns';
import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { abonoSchema, type AbonoFormulario } from '@/features/abonos/schemas/abono.schema';
import { persistirComprobanteLocal } from '@/services/comprobanteImagen.service';
import { reconciliarNotificacionesLocales } from '@/services/notificacionesLocales.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { exigirRegistroOfflinePermitido } from '@/sync/estadoOffline.service';

async function obtenerHoyCuenta(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Respaldo con fecha del dispositivo.
  }
  return format(new Date(), 'yyyy-MM-dd');
}

export type CuotaDetalle = { id: string; numero: number; fechaVencimiento: string; monto: number; montoPagado: number; estado: 'pendiente'|'parcial'|'pagada'|'vencida' };
export type AbonoHistorial = { id: string; monto: number; fecha: string; metodoPago: string; comprobanteImagenUrl?: string | null; estadoSync: string; estado: 'vigente'|'anulado'; motivoAnulacion: string | null; tipo: 'contado'|'pago_inicial'|'abono'; revisar?: boolean };
export type CreditoDetalle = { id: string; clienteNombre: string; codigoComprobante?: string | null; codigoProvisional?: string | null; total: number; pagado: number; saldo: number; estado: string; estadoSync: string; revisar?: boolean; items?: { concepto: string; cantidad: number }[]; cuotas: CuotaDetalle[]; historial: AbonoHistorial[] };

export async function listarCreditos(): Promise<CreditoDetalle[]> {
  const db = await obtenerBaseDatosLocal();
  const ids = await db.getAllAsync<{ id: string }>(`SELECT id FROM ventas WHERE modalidad='credito' AND estado<>'anulada' ORDER BY fecha DESC,creado_en DESC`);
  return Promise.all(ids.map(({ id }) => obtenerCredito(id))).then((lista) => lista.filter((v): v is CreditoDetalle => v !== null));
}

export async function obtenerCredito(id: string): Promise<CreditoDetalle | null> {
  const db = await obtenerBaseDatosLocal();
  const venta = await db.getFirstAsync<{ id:string; total:number; estado:string; estado_sync:string; revisar?:number; codigo_comprobante:string|null; codigo_provisional:string|null; cliente_nombre:string }>(`SELECT v.id,v.total,v.estado,v.estado_sync,v.revisar,v.codigo_comprobante,v.codigo_provisional,COALESCE(c.nombre,'Cliente') cliente_nombre FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.id=? AND v.modalidad='credito'`, id);
  if (!venta) return null;
  const hoy = format(new Date(), 'yyyy-MM-dd');
  // RF-23/RF-24 CA1: el pagado de cada cuota se deriva de las aplicaciones de abonos
  // vigentes, no solo del valor almacenado, para no perderlo si una sincronización
  // sobrescribe la cuota con datos del servidor.
  const filas = await db.getAllAsync<{ id:string; numero:number; fecha_vencimiento:string; monto:number; monto_pagado:number; monto_pagado_efectivo?:number; estado:string }>(
    `SELECT q.id, q.numero, q.fecha_vencimiento, q.monto, q.monto_pagado,
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(ac.monto_aplicado)) END AS monto_pagado_efectivo
     FROM cuotas q
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
     WHERE q.venta_id = ?
     GROUP BY q.id
     ORDER BY q.numero`,
    id,
  );
  const cuotas = filas.map((c) => {
    const efectivo = Number(c.monto_pagado_efectivo ?? c.monto_pagado);
    const montoPagado = Math.max(0, Math.min(c.monto, Number.isFinite(efectivo) ? efectivo : 0));
    return { id:c.id, numero:c.numero, fechaVencimiento:c.fecha_vencimiento, monto:c.monto, montoPagado, estado: (montoPagado >= c.monto ? 'pagada' : c.fecha_vencimiento < hoy ? 'vencida' : montoPagado > 0 ? 'parcial' : 'pendiente') as CuotaDetalle['estado'] };
  });
  const historial = await db.getAllAsync<{ id:string;monto:number;fecha:string;metodo_pago:string;comprobante_imagen_url:string|null;estado_sync:string;estado:'vigente'|'anulado';motivo_anulacion:string|null;tipo:'contado'|'pago_inicial'|'abono';revisar?:number }>(`SELECT id,monto,fecha,metodo_pago,comprobante_imagen_url,estado_sync,estado,motivo_anulacion,tipo,revisar FROM abonos WHERE venta_id=? AND tipo='abono' ORDER BY fecha DESC,creado_en DESC`, id);
  const filasItems = await db.getAllAsync<{ concepto: string; cantidad: number }>(
    `SELECT concepto, cantidad FROM venta_items WHERE venta_id = ? ORDER BY creado_en ASC`,
    id,
  );
  const items = (filasItems ?? []).map((it) => ({
    concepto: it.concepto,
    cantidad: Number(it.cantidad),
  }));
  const saldo = cuotas.reduce((s,c) => s + c.monto - c.montoPagado, 0);
  const pagado = Math.max(0, venta.total - saldo);
  const estado = saldo === 0 ? 'pagada' : cuotas.some((c) => c.estado === 'vencida') ? 'vencida' : cuotas.some((c) => c.montoPagado > 0) ? 'abonada' : 'pendiente';
  const revisar = Boolean(venta.revisar) || historial.some((a) => Boolean(a.revisar) && a.estado === 'vigente');
  return { id, clienteNombre:venta.cliente_nombre, codigoComprobante:venta.codigo_comprobante??null, codigoProvisional:venta.codigo_provisional??null, total:venta.total, pagado, saldo, estado, estadoSync:venta.estado_sync, revisar, items, cuotas, historial:historial.map((a) => ({ id:a.id,monto:a.monto,fecha:a.fecha,metodoPago:a.metodo_pago,comprobanteImagenUrl:a.comprobante_imagen_url,estadoSync:a.estado_sync,estado:a.estado,motivoAnulacion:a.motivo_anulacion,tipo:a.tipo,revisar:Boolean(a.revisar) })) };
}

export async function crearAbonoLocal(datos: AbonoFormulario) {
  await exigirRegistroOfflinePermitido();
  const valido = abonoSchema.parse(datos); const usuarioId = await obtenerUsuarioIdActivo();
  const abonoId=randomUUID(), idOperacion=randomUUID(), ahora=new Date().toISOString();
  const comprobanteImagenUrl =
    valido.metodoPago === 'transferencia' && valido.comprobanteUri
      ? await persistirComprobanteLocal(abonoId, valido.comprobanteUri)
      : null;
  await conTransaccionLocal(async (db) => {
    const venta = await db.getFirstAsync<{ estado:string }>('SELECT estado FROM ventas WHERE id=? AND modalidad=\'credito\'', valido.ventaId);
    if (!venta || venta.estado === 'anulada') throw new Error('credito_no_disponible');
    const filasCuotas = await db.getAllAsync<{id:string;numero:number;monto:number;monto_pagado:number;monto_pagado_efectivo?:number;fecha_vencimiento:string}>(
      `SELECT q.id, q.numero, q.monto, q.monto_pagado, q.fecha_vencimiento,
         CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
              ELSE MIN(q.monto, SUM(ac.monto_aplicado)) END AS monto_pagado_efectivo
       FROM cuotas q
       LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
       LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
       WHERE q.venta_id = ?
       GROUP BY q.id
       ORDER BY q.numero`,
      valido.ventaId,
    );
    const cuotas = filasCuotas.map((c) => {
      const efectivo = Number(c.monto_pagado_efectivo ?? c.monto_pagado);
      return { ...c, monto_pagado: Math.max(0, Math.min(c.monto, Number.isFinite(efectivo) ? efectivo : 0)) };
    });
    const saldo=cuotas.reduce((s,c)=>s+c.monto-c.monto_pagado,0); if (valido.monto>saldo) throw new Error('monto_supera_saldo');
    const codigoProvisional = await generarCodigoProvisionalAbonoLocal(db);
    await db.runAsync(`INSERT INTO abonos(id,usuario_id,venta_id,monto,fecha,metodo_pago,referencia,tipo,creado_en,actualizado_en,estado_sync,codigo_provisional,comprobante_imagen_url) VALUES(?,?,?,?,?,?,?,'abono',?,?,'pendiente',?,?)`,abonoId,usuarioId,valido.ventaId,valido.monto,valido.fecha,valido.metodoPago,valido.referencia??null,ahora,ahora,codigoProvisional,comprobanteImagenUrl);
    let restante=valido.monto; const hoy=format(new Date(),'yyyy-MM-dd');
    for(const cuota of cuotas){ if(restante<=0) break; const aplicado=Math.min(restante,cuota.monto-cuota.monto_pagado); if(aplicado<=0) continue; const pagado=cuota.monto_pagado+aplicado; const estado=pagado===cuota.monto?'pagada':cuota.fecha_vencimiento<hoy?'vencida':'parcial'; await db.runAsync(`UPDATE cuotas SET monto_pagado=?,estado=?,actualizado_en=?,estado_sync='pendiente' WHERE id=?`,pagado,estado,ahora,cuota.id); await db.runAsync(`INSERT INTO abonos_cuotas(id,usuario_id,venta_id,abono_id,cuota_id,monto_aplicado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,?,'pendiente')`,randomUUID(),usuarioId,valido.ventaId,abonoId,cuota.id,aplicado,ahora,ahora); restante-=aplicado; }
    const nuevoSaldo=saldo-valido.monto; const vencida=await db.getFirstAsync<{n:number}>(`SELECT COUNT(*) n FROM cuotas WHERE venta_id=? AND estado='vencida'`,valido.ventaId); const estado=nuevoSaldo===0?'pagada':(vencida?.n??0)>0?'vencida':'abonada'; await db.runAsync(`UPDATE ventas SET estado=?,actualizado_en=?,estado_sync='pendiente' WHERE id=?`,estado,ahora,valido.ventaId);
    const operacion={venta_id:valido.ventaId,monto:valido.monto,fecha:valido.fecha,metodo_pago:valido.metodoPago,...(valido.referencia?{referencia:valido.referencia}:{}),codigo_provisional:codigoProvisional}; await db.runAsync(`INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado,usuario_id) VALUES(?,'abono.crear',?,?,?,'pendiente',?)`,idOperacion,abonoId,JSON.stringify(operacion),ahora,usuarioId);
  });
  void reconciliarNotificacionesLocales();
  return {id:abonoId,idOperacion};
}

const motivoAnulacionSchema = z.string().trim().min(1).max(500);

// RF-27 CA1-CA5 / RN 5.3.6: anula un abono tipo «abono», recalcula cuotas y saldo offline.
export async function anularAbonoLocal(
  abonoId: string,
  motivo: string,
): Promise<{ idOperacion: string }> {
  const motivoValido = motivoAnulacionSchema.parse(motivo);
  const usuarioId = await obtenerUsuarioIdActivo();
  const hoy = await obtenerHoyCuenta();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();

  await conTransaccionLocal(async (db) => {
    const abono = await db.getFirstAsync<{
      id: string;
      venta_id: string;
      tipo: string;
      estado: string;
    }>(
      `SELECT id, venta_id, tipo, estado FROM abonos WHERE id = ? AND usuario_id = ?`,
      abonoId,
      usuarioId,
    );
    if (!abono) throw new Error('abono_no_encontrado');
    if (abono.tipo !== 'abono') throw new Error('abono_no_anulable');
    if (abono.estado === 'anulado') throw new Error('abono_ya_anulado');

    const venta = await db.getFirstAsync<{ estado: string }>(
      `SELECT estado FROM ventas WHERE id = ? AND usuario_id = ?`,
      abono.venta_id,
      usuarioId,
    );
    if (!venta || venta.estado === 'anulada') throw new Error('venta_anulada');

    await db.runAsync(
      `UPDATE abonos
       SET estado = 'anulado', motivo_anulacion = ?, actualizado_en = ?, estado_sync = 'pendiente'
       WHERE id = ? AND usuario_id = ?`,
      motivoValido,
      ahora,
      abonoId,
      usuarioId,
    );

    const aplicaciones = await db.getAllAsync<{ cuota_id: string; monto_aplicado: number }>(
      `SELECT cuota_id, monto_aplicado FROM abonos_cuotas WHERE abono_id = ? AND usuario_id = ?`,
      abonoId,
      usuarioId,
    );
    const descontadoPorCuota = new Map<string, number>();
    for (const app of aplicaciones) {
      descontadoPorCuota.set(
        app.cuota_id,
        (descontadoPorCuota.get(app.cuota_id) ?? 0) + Number(app.monto_aplicado),
      );
    }

    await db.runAsync(
      `DELETE FROM abonos_cuotas WHERE abono_id = ? AND usuario_id = ?`,
      abonoId,
      usuarioId,
    );

    const cuotas = await db.getAllAsync<{
      id: string;
      monto: number;
      monto_pagado: number;
      fecha_vencimiento: string;
    }>(
      `SELECT id, monto, monto_pagado, fecha_vencimiento FROM cuotas WHERE venta_id = ? AND usuario_id = ? ORDER BY numero`,
      abono.venta_id,
      usuarioId,
    );

    let saldoTotal = 0;
    let hayVencida = false;
    let hayPagado = false;
    for (const cuota of cuotas) {
      const descontar = descontadoPorCuota.get(cuota.id) ?? 0;
      const nuevoPagado = Math.max(0, Number(cuota.monto_pagado) - descontar);
      const nuevoEstado =
        nuevoPagado >= Number(cuota.monto)
          ? 'pagada'
          : cuota.fecha_vencimiento < hoy
            ? 'vencida'
            : nuevoPagado > 0
              ? 'parcial'
              : 'pendiente';
      if (nuevoEstado === 'vencida') hayVencida = true;
      if (nuevoPagado > 0) hayPagado = true;
      saldoTotal += Math.max(0, Number(cuota.monto) - nuevoPagado);

      await db.runAsync(
        `UPDATE cuotas SET monto_pagado = ?, estado = ?, actualizado_en = ?, estado_sync = 'pendiente' WHERE id = ?`,
        nuevoPagado,
        nuevoEstado,
        ahora,
        cuota.id,
      );
    }

    const estadoVenta =
      saldoTotal === 0
        ? 'pagada'
        : hayVencida
          ? 'vencida'
          : hayPagado
            ? 'abonada'
            : 'pendiente';
    await db.runAsync(
      `UPDATE ventas SET estado = ?, actualizado_en = ?, estado_sync = 'pendiente' WHERE id = ? AND usuario_id = ?`,
      estadoVenta,
      ahora,
      abono.venta_id,
      usuarioId,
    );

    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion, tipo, entidad_id, datos, creado_en, estado, usuario_id)
       VALUES(?, 'abono.anular', ?, ?, ?, 'pendiente', ?)`,
      idOperacion,
      abonoId,
      JSON.stringify({ motivo: motivoValido }),
      ahora,
      usuarioId,
    );
  });

  void reconciliarNotificacionesLocales();
  return { idOperacion };
}

async function generarCodigoProvisionalAbonoLocal(db: SQLiteDatabase): Promise<string> {
  const fila = await db.getFirstAsync<{ maximo: number | null }>(
    `SELECT max(
       coalesce((SELECT max(CAST(substr(codigo_provisional, 3) AS INTEGER)) FROM ventas WHERE codigo_provisional LIKE 'P-%'), 0),
       coalesce((SELECT max(CAST(substr(codigo_provisional, 3) AS INTEGER)) FROM abonos WHERE codigo_provisional LIKE 'P-%'), 0)
     ) AS maximo`,
  );
  const maximo = Number(fila?.maximo ?? 0);
  const siguiente = maximo + 1;
  if (!Number.isSafeInteger(siguiente) || siguiente > 999999) {
    throw new Error('codigo_provisional_agotado');
  }
  return `P-${String(siguiente).padStart(6, '0')}`;
}

export type CuotaAfectadaAbono = {
  numero: number;
  fechaVencimiento: string;
  montoAplicado: number;
};

export type ProximoVencimientoAbono = {
  numero: number;
  fechaVencimiento: string;
  saldoCuota: number;
};

export type DetalleComprobanteAbono = {
  id: string;
  ventaId: string;
  clienteNombre: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  referencia: string | null;
  estado: 'vigente' | 'anulado';
  codigoComprobante: string | null;
  codigoProvisional: string | null;
  cuotasAfectadas: CuotaAfectadaAbono[];
  saldoActualizado: number;
  proximoVencimiento: ProximoVencimientoAbono | null;
};

// RF-26: comprobante individual exclusivo para movimientos tipo 'abono'.
export async function obtenerDetalleComprobanteAbono(
  abonoId: string,
): Promise<DetalleComprobanteAbono | null> {
  const db = await obtenerBaseDatosLocal();
  const abono = await db.getFirstAsync<{
    id: string;
    venta_id: string;
    cliente_nombre: string;
    monto: number;
    fecha: string;
    metodo_pago: string;
    referencia: string | null;
    estado: 'vigente' | 'anulado';
    codigo_comprobante: string | null;
    codigo_provisional: string | null;
    venta_estado: string;
  }>(
    `SELECT a.id, a.venta_id, COALESCE(c.nombre, 'Cliente') AS cliente_nombre,
       a.monto, a.fecha, a.metodo_pago, a.referencia, a.estado,
       a.codigo_comprobante, a.codigo_provisional, v.estado AS venta_estado
     FROM abonos a
     JOIN ventas v ON v.id = a.venta_id
     LEFT JOIN clientes c ON c.id = v.cliente_id
     WHERE a.id = ? AND a.tipo = 'abono'`,
    abonoId,
  );
  if (!abono) return null;

  const afectadas = await db.getAllAsync<{
    numero: number;
    fecha_vencimiento: string;
    monto_aplicado: number;
  }>(
    `SELECT q.numero, q.fecha_vencimiento, ac.monto_aplicado
     FROM abonos_cuotas ac
     JOIN cuotas q ON q.id = ac.cuota_id
     WHERE ac.abono_id = ?
     ORDER BY q.numero ASC`,
    abonoId,
  );

  const filasCuotas = await db.getAllAsync<{
    numero: number;
    fecha_vencimiento: string;
    monto: number;
    monto_pagado: number;
    monto_pagado_efectivo?: number;
  }>(
    `SELECT q.numero, q.fecha_vencimiento, q.monto, q.monto_pagado,
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(ac.monto_aplicado)) END AS monto_pagado_efectivo
     FROM cuotas q
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
     WHERE q.venta_id = ?
     GROUP BY q.id
     ORDER BY q.numero ASC`,
    abono.venta_id,
  );

  let saldoActualizado = 0;
  let proximoVencimiento: ProximoVencimientoAbono | null = null;
  for (const c of filasCuotas) {
    const pagado = Math.max(0, Math.min(c.monto, Number(c.monto_pagado_efectivo ?? c.monto_pagado)));
    const pendiente = Math.max(0, c.monto - pagado);
    saldoActualizado += pendiente;
    if (!proximoVencimiento && pendiente > 0 && abono.venta_estado !== 'anulada') {
      proximoVencimiento = {
        numero: c.numero,
        fechaVencimiento: c.fecha_vencimiento,
        saldoCuota: pendiente,
      };
    }
  }
  if (abono.venta_estado === 'anulada') {
    saldoActualizado = 0;
  }

  return {
    id: abono.id,
    ventaId: abono.venta_id,
    clienteNombre: abono.cliente_nombre,
    monto: Number(abono.monto),
    fecha: abono.fecha,
    metodoPago: abono.metodo_pago,
    referencia: abono.referencia,
    estado: abono.estado,
    codigoComprobante: abono.codigo_comprobante,
    codigoProvisional: abono.codigo_provisional,
    cuotasAfectadas: afectadas.map((q) => ({
      numero: q.numero,
      fechaVencimiento: q.fecha_vencimiento,
      montoAplicado: Number(q.monto_aplicado),
    })),
    saldoActualizado,
    proximoVencimiento,
  };
}
