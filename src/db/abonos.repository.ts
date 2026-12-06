import { randomUUID } from 'expo-crypto';
import { format } from 'date-fns';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { abonoSchema, type AbonoFormulario } from '@/features/abonos/schemas/abono.schema';

export type CuotaDetalle = { id: string; numero: number; fechaVencimiento: string; monto: number; montoPagado: number; estado: 'pendiente'|'parcial'|'pagada'|'vencida' };
export type AbonoHistorial = { id: string; monto: number; fecha: string; metodoPago: string; estadoSync: string };
export type CreditoDetalle = { id: string; clienteNombre: string; total: number; pagado: number; saldo: number; estado: string; estadoSync: string; cuotas: CuotaDetalle[]; historial: AbonoHistorial[] };

export async function listarCreditos(): Promise<CreditoDetalle[]> {
  const db = await obtenerBaseDatosLocal();
  const ids = await db.getAllAsync<{ id: string }>(`SELECT id FROM ventas WHERE modalidad='credito' AND estado<>'anulada' ORDER BY fecha DESC,creado_en DESC`);
  return Promise.all(ids.map(({ id }) => obtenerCredito(id))).then((lista) => lista.filter((v): v is CreditoDetalle => v !== null));
}

export async function obtenerCredito(id: string): Promise<CreditoDetalle | null> {
  const db = await obtenerBaseDatosLocal();
  const venta = await db.getFirstAsync<{ id:string; total:number; estado:string; estado_sync:string; cliente_nombre:string }>(`SELECT v.id,v.total,v.estado,v.estado_sync,COALESCE(c.nombre,'Cliente') cliente_nombre FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.id=? AND v.modalidad='credito'`, id);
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
  const historial = await db.getAllAsync<{ id:string;monto:number;fecha:string;metodo_pago:string;estado_sync:string }>(`SELECT id,monto,fecha,metodo_pago,estado_sync FROM abonos WHERE venta_id=? AND tipo='abono' AND estado='vigente' ORDER BY fecha DESC,creado_en DESC`, id);
  const saldo = cuotas.reduce((s,c) => s + c.monto - c.montoPagado, 0);
  const pagado = Math.max(0, venta.total - saldo);
  const estado = saldo === 0 ? 'pagada' : cuotas.some((c) => c.estado === 'vencida') ? 'vencida' : cuotas.some((c) => c.montoPagado > 0) ? 'abonada' : 'pendiente';
  return { id, clienteNombre:venta.cliente_nombre, total:venta.total, pagado, saldo, estado, estadoSync:venta.estado_sync, cuotas, historial:historial.map((a) => ({ id:a.id,monto:a.monto,fecha:a.fecha,metodoPago:a.metodo_pago,estadoSync:a.estado_sync })) };
}

export async function crearAbonoLocal(datos: AbonoFormulario) {
  const valido = abonoSchema.parse(datos); const usuarioId = await obtenerUsuarioIdActivo();
  const abonoId=randomUUID(), idOperacion=randomUUID(), ahora=new Date().toISOString();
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
    await db.runAsync(`INSERT INTO abonos(id,usuario_id,venta_id,monto,fecha,metodo_pago,referencia,tipo,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,'abono',?,?,'pendiente')`,abonoId,usuarioId,valido.ventaId,valido.monto,valido.fecha,valido.metodoPago,valido.referencia??null,ahora,ahora);
    let restante=valido.monto; const hoy=format(new Date(),'yyyy-MM-dd');
    for(const cuota of cuotas){ if(restante<=0) break; const aplicado=Math.min(restante,cuota.monto-cuota.monto_pagado); if(aplicado<=0) continue; const pagado=cuota.monto_pagado+aplicado; const estado=pagado===cuota.monto?'pagada':cuota.fecha_vencimiento<hoy?'vencida':'parcial'; await db.runAsync(`UPDATE cuotas SET monto_pagado=?,estado=?,actualizado_en=?,estado_sync='pendiente' WHERE id=?`,pagado,estado,ahora,cuota.id); await db.runAsync(`INSERT INTO abonos_cuotas(id,usuario_id,venta_id,abono_id,cuota_id,monto_aplicado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,?,'pendiente')`,randomUUID(),usuarioId,valido.ventaId,abonoId,cuota.id,aplicado,ahora,ahora); restante-=aplicado; }
    const nuevoSaldo=saldo-valido.monto; const vencida=await db.getFirstAsync<{n:number}>(`SELECT COUNT(*) n FROM cuotas WHERE venta_id=? AND estado='vencida'`,valido.ventaId); const estado=nuevoSaldo===0?'pagada':(vencida?.n??0)>0?'vencida':'abonada'; await db.runAsync(`UPDATE ventas SET estado=?,actualizado_en=?,estado_sync='pendiente' WHERE id=?`,estado,ahora,valido.ventaId);
    const operacion={venta_id:valido.ventaId,monto:valido.monto,fecha:valido.fecha,metodo_pago:valido.metodoPago,...(valido.referencia?{referencia:valido.referencia}:{})}; await db.runAsync(`INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado) VALUES(?,'abono.crear',?,?,?,'pendiente')`,idOperacion,abonoId,JSON.stringify(operacion),ahora);
  }); return {id:abonoId,idOperacion};
}
