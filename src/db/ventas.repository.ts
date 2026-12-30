import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { persistirComprobanteLocal } from '@/services/comprobanteImagen.service';
import { reconciliarNotificacionesLocales } from '@/services/notificacionesLocales.service';
import { exigirRegistroOfflinePermitido } from '@/sync/estadoOffline.service';
import { calcularTotalSeguro, ventaCreditoSchema, type VentaCreditoFormulario } from '@/features/ventas/schemas/ventaCredito.schema';
import { ventaContadoSchema, type VentaContadoFormulario } from '@/features/ventas/schemas/ventaContado.schema';
import { calcularCronograma } from '@/features/ventas/utils/cronogramaCuotas';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';

export type VentaCreadaLocal = { id: string; idOperacion: string; estadoSync: 'pendiente' };

// RES-08/RN 5.2.7: fecha de negocio en la zona horaria de la cuenta, no la del dispositivo.
// Se obtiene offline del perfil persistido en SecureStore; sin perfil no se escribe nada (R-1).
async function obtenerFechaNegocio(): Promise<string> {
  const perfil = await obtenerPerfilSeguro();
  if (perfil.tipo !== 'perfil') throw new Error('perfil_no_disponible');
  return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
}

const MAXIMO_CODIGO_PROVISIONAL = 999999;

async function descontarStockLocal(
  db: SQLiteDatabase,
  usuarioId: string,
  items: Array<{ id: string; productoId?: string | null; cantidad: number }>,
  ahora: string,
): Promise<Map<string, number | null>> {
  const descontadoPorItem = new Map<string, number | null>();
  const stockDisponible = new Map<string, number>();

  for (const item of items) {
    if (!item.productoId || item.cantidad <= 0) {
      descontadoPorItem.set(item.id, null);
      continue;
    }
    if (!stockDisponible.has(item.productoId)) {
      const fila = await db.getFirstAsync<{ stock: number | null }>(
        `SELECT stock FROM productos WHERE id = ? AND usuario_id = ?`,
        item.productoId,
        usuarioId,
      );
      if (fila && fila.stock !== null && fila.stock !== undefined) {
        stockDisponible.set(item.productoId, Number(fila.stock));
      } else {
        descontadoPorItem.set(item.id, null);
        continue;
      }
    }
    const disponible = stockDisponible.get(item.productoId) ?? 0;
    const descontado = Math.min(disponible, item.cantidad);
    stockDisponible.set(item.productoId, disponible - descontado);
    descontadoPorItem.set(item.id, descontado);
  }

  for (const [productoId, nuevoStock] of stockDisponible.entries()) {
    await db.runAsync(
      `UPDATE productos
       SET stock = ?, actualizado_en = ?
       WHERE id = ? AND usuario_id = ? AND stock IS NOT NULL`,
      nuevoStock,
      ahora,
      productoId,
      usuarioId,
    );
  }
  return descontadoPorItem;
}

async function ajustarStockLocal(
  db: SQLiteDatabase,
  usuarioId: string,
  items: Array<{ productoId?: string | null; cantidad: number }>,
  accion: 'descontar' | 'devolver',
  ahora: string,
): Promise<void> {
  const cantidadesPorProducto = new Map<string, number>();
  for (const item of items) {
    if (!item.productoId || item.cantidad <= 0) continue;
    cantidadesPorProducto.set(
      item.productoId,
      (cantidadesPorProducto.get(item.productoId) ?? 0) + item.cantidad,
    );
  }
  for (const [productoId, cantidad] of cantidadesPorProducto.entries()) {
    const expr = accion === 'descontar' ? 'MAX(0, stock - ?)' : 'stock + ?';
    await db.runAsync(
      `UPDATE productos
       SET stock = ${expr}, actualizado_en = ?
       WHERE id = ? AND usuario_id = ? AND stock IS NOT NULL`,
      cantidad,
      ahora,
      productoId,
      usuarioId,
    );
  }
}

// VTA-12/RF-53: siguiente código provisional local único con formato P-000001.
// El máximo se calcula dentro de la transacción serializada sobre ventas y abonos,
// de modo que varias ventas offline consecutivas no repiten código.
async function generarCodigoProvisionalLocal(db: SQLiteDatabase): Promise<string> {
  const fila = await db.getFirstAsync<{ maximo: number | null }>(
    `SELECT max(
       coalesce((SELECT max(CAST(substr(codigo_provisional, 3) AS INTEGER)) FROM ventas WHERE codigo_provisional LIKE 'P-%'), 0),
       coalesce((SELECT max(CAST(substr(codigo_provisional, 3) AS INTEGER)) FROM abonos WHERE codigo_provisional LIKE 'P-%'), 0)
     ) AS maximo`,
  );
  const maximo = Number(fila?.maximo ?? 0);
  if (!Number.isSafeInteger(maximo) || maximo < 0) throw new Error('codigo_provisional_invalido');
  const siguiente = maximo + 1;
  if (siguiente > MAXIMO_CODIGO_PROVISIONAL) throw new Error('codigo_provisional_agotado');
  return `P-${String(siguiente).padStart(6, '0')}`;
}

export type VentaLista = {
  id: string;
  clienteId?: string | null;
  clienteNombre: string;
  modalidad: 'credito' | 'contado';
  fecha: string;
  total: number;
  saldo: number;
  pagado: number;
  estado: 'pagada' | 'abonada' | 'pendiente' | 'vencida' | 'anulada';
  estadoSync: 'pendiente' | 'sincronizado' | 'error';
};

// RF-19 CA1/CA4: lista cronológica con estado y saldo calculados desde pagos y cuotas.
export async function listarVentas(): Promise<VentaLista[]> {
  const db = await obtenerBaseDatosLocal();
  // H-2/B-1: "hoy" en la zona de la cuenta para decidir cuotas vencidas.
  const hoy = await obtenerFechaNegocio();
  const filas = await db.getAllAsync<{
    id: string;
    cliente_id: string | null;
    cliente_nombre: string | null;
    modalidad: 'credito' | 'contado';
    fecha: string;
    total: number;
    estado: VentaLista['estado'];
    estado_sync: VentaLista['estadoSync'];
    pagado: number;
  }>(
    `SELECT v.id, v.cliente_id, c.nombre AS cliente_nombre, v.modalidad, v.fecha, v.total, v.estado, v.estado_sync,
       COALESCE((
         SELECT SUM(a.monto) FROM abonos a
         WHERE a.venta_id = v.id AND a.estado = 'vigente'
       ), 0) AS pagado
     FROM ventas v
     LEFT JOIN clientes c ON c.id = v.cliente_id
     ORDER BY v.fecha DESC, v.creado_en DESC`,
  );
  // B-4: el pagado de cada cuota se deriva de aplicaciones de abonos vigentes.
  const vencidas = await db.getAllAsync<{ venta_id: string }>(
    `SELECT q.venta_id AS venta_id
     FROM cuotas q
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
     WHERE q.fecha_vencimiento < ?
     GROUP BY q.id
     HAVING q.monto > (
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(CASE WHEN a.estado = 'vigente' THEN ac.monto_aplicado ELSE 0 END)) END
     )`,
    hoy,
  );
  const ventasVencidas = new Set(vencidas.map((fila) => fila.venta_id));
  return filas.map((fila) => {
    // RN 5.1.5: una venta anulada no se borra; su saldo deja de ser exigible.
    const pagado = Math.max(0, fila.pagado);
    const saldo = fila.estado === 'anulada' ? 0 : Math.max(0, fila.total - pagado);
    // H-2: el estado local se deriva de pagos y cuotas, no del valor almacenado.
    const estado: VentaLista['estado'] =
      fila.estado === 'anulada'
        ? 'anulada'
        : fila.modalidad === 'contado'
          ? 'pagada'
          : saldo === 0
            ? 'pagada'
            : ventasVencidas.has(fila.id)
              ? 'vencida'
              : pagado > 0 && saldo > 0
                ? 'abonada'
                : 'pendiente';
    return {
      id: fila.id,
      clienteId: fila.cliente_id,
      clienteNombre: fila.cliente_nombre ?? 'Sin cliente',
      modalidad: fila.modalidad,
      fecha: fila.fecha,
      total: fila.total,
      saldo,
      pagado,
      estado,
      estadoSync: fila.estado_sync,
    };
  });
}

// RF-17 CA7/RF-48: venta, ítems, cuotas, pago inicial y cola son una unidad atómica.
export async function crearVentaCreditoLocal(datos: VentaCreditoFormulario): Promise<VentaCreadaLocal> {
  // RF-15 CA1-CA3/RF-17 CA2-CA6: defensa final antes de cualquier escritura local.
  const validacion = ventaCreditoSchema.safeParse(datos);
  if (!validacion.success) throw new Error('venta_credito_invalida');
  const datosValidos = validacion.data;
  const total = calcularTotalSeguro(datosValidos.items);
  if (total === null) throw new Error('total_venta_fuera_de_rango');
  await exigirRegistroOfflinePermitido();
  const usuarioId = await obtenerUsuarioIdActivo();
  const ventaId = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();
  // RES-08/RN 5.2.7: fecha de negocio en la zona horaria de la cuenta.
  const fecha = await obtenerFechaNegocio();
  const items = datosValidos.items.map((item) => ({ ...item, id: randomUUID() }));
  const cuotas = calcularCronograma(total, datosValidos.pagoInicial, datosValidos.numeroCuotas, datosValidos.frecuencia, datosValidos.fechaPrimeraCuota)
    .map((cuota) => ({ ...cuota, id: randomUUID() }));
  const pagoInicial = datosValidos.pagoInicial > 0 ? { id: randomUUID(), monto: datosValidos.pagoInicial, metodo_pago: datosValidos.metodoPago!, ...(datosValidos.metodoPago === 'transferencia' && datosValidos.referencia ? { referencia: datosValidos.referencia } : {}) } : undefined;
  const comprobanteInicialUrl =
    pagoInicial && pagoInicial.metodo_pago === 'transferencia' && datosValidos.comprobanteUri
      ? await persistirComprobanteLocal(pagoInicial.id, datosValidos.comprobanteUri)
      : null;
  // H-2/RF-19 CA4: estado inicial coherente con el servidor (pago inicial = abonada).
  const estadoInicial = datosValidos.pagoInicial > 0 ? 'abonada' : 'pendiente';
  await conTransaccionLocal(async (db) => {
    // VTA-12/RF-53: código provisional único consecutivo calculado en la misma transacción.
    const codigoProvisional = await generarCodigoProvisionalLocal(db);
    await db.runAsync(`INSERT INTO ventas(id,usuario_id,cliente_id,modalidad,total,fecha,numero_cuotas,frecuencia,estado,creado_en,actualizado_en,estado_sync,codigo_provisional) VALUES(?,?,?,'credito',?,?,?,?,?,?,?,'pendiente',?)`, ventaId, usuarioId, datosValidos.clienteId, total, fecha, datosValidos.numeroCuotas, datosValidos.frecuencia, estadoInicial, ahora, ahora, codigoProvisional);
    const descontadoPorItem = await descontarStockLocal(db, usuarioId, items, ahora);
    for (const item of items) await db.runAsync(`INSERT INTO venta_items(id,usuario_id,venta_id,producto_id,concepto,cantidad,precio_unitario,stock_descontado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,?,?,?,'pendiente')`, item.id, usuarioId, ventaId, item.productoId ?? null, item.concepto, item.cantidad, item.precioUnitario, descontadoPorItem.get(item.id) ?? null, ahora, ahora);
    for (const cuota of cuotas) await db.runAsync(`INSERT INTO cuotas(id,usuario_id,venta_id,numero,fecha_vencimiento,monto,monto_pagado,estado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,0,'pendiente',?,?,'pendiente')`, cuota.id, usuarioId, ventaId, cuota.numero, cuota.fechaVencimiento, cuota.monto, ahora, ahora);
    if (pagoInicial) await db.runAsync(`INSERT INTO abonos(id,usuario_id,venta_id,monto,fecha,metodo_pago,referencia,tipo,creado_en,actualizado_en,estado_sync,comprobante_imagen_url) VALUES(?,?,?,?,?,?,?,'pago_inicial',?,?,'pendiente',?)`, pagoInicial.id, usuarioId, ventaId, pagoInicial.monto, fecha, pagoInicial.metodo_pago, pagoInicial.referencia ?? null, ahora, ahora, comprobanteInicialUrl);
    const operacion = { modalidad: 'credito', fecha, cliente_id: datosValidos.clienteId, items: items.map((item) => ({ id: item.id, ...(item.productoId ? { producto_id: item.productoId } : {}), concepto: item.concepto, cantidad: item.cantidad, precio_unitario: item.precioUnitario })), total, numero_cuotas: datosValidos.numeroCuotas, frecuencia: datosValidos.frecuencia, fecha_primera_cuota: datosValidos.fechaPrimeraCuota, cuotas: cuotas.map((cuota) => ({ id: cuota.id, numero: cuota.numero, fecha_vencimiento: cuota.fechaVencimiento, monto: cuota.monto })), ...(pagoInicial ? { pago_inicial: pagoInicial } : {}), codigo_provisional: codigoProvisional };
    await db.runAsync(`INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado,usuario_id) VALUES(?,'venta.crear',?,?,?,'pendiente',?)`, idOperacion, ventaId, JSON.stringify(operacion), ahora, usuarioId);
  });
  void reconciliarNotificacionesLocales();
  return { id: ventaId, idOperacion, estadoSync: 'pendiente' };
}

// RF-16 CA4/RF-48: venta al contado, ítems, pago tipo «contado» y cola son una unidad atómica.
export async function crearVentaContadoLocal(
  datos: VentaContadoFormulario,
): Promise<VentaCreadaLocal> {
  // RF-16 CA1-CA5/RF-15 CA1-CA3: defensa final antes de cualquier escritura local.
  const validacion = ventaContadoSchema.safeParse(datos);
  if (!validacion.success) throw new Error('venta_contado_invalida');
  const datosValidos = validacion.data;
  const total = calcularTotalSeguro(datosValidos.items);
  if (total === null) throw new Error('total_venta_fuera_de_rango');
  await exigirRegistroOfflinePermitido();
  const usuarioId = await obtenerUsuarioIdActivo();
  const ventaId = randomUUID();
  const pagoId = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();
  // RES-08/RN 5.2.7: fecha de negocio en la zona horaria de la cuenta.
  const fecha = await obtenerFechaNegocio();
  const items = datosValidos.items.map((item) => ({ ...item, id: randomUUID() }));
  const comprobanteImagenUrl =
    datosValidos.metodoPago === 'transferencia' && datosValidos.comprobanteUri
      ? await persistirComprobanteLocal(pagoId, datosValidos.comprobanteUri)
      : null;
  await conTransaccionLocal(async (db) => {
    // H-3/VTA-04: toda venta nueva exige cliente existente para el usuario activo.
    const cliente = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM clientes WHERE id = ? AND usuario_id = ?',
      datosValidos.clienteId,
      usuarioId,
    );
    if (!cliente) throw new Error('cliente_no_disponible');
    // VTA-12/RF-53: código provisional único consecutivo calculado en la misma transacción.
    const codigoProvisional = await generarCodigoProvisionalLocal(db);
    // RF-16 CA4: venta pagada sin cuotas ni frecuencia; el pago se guarda como abono «contado».
    await db.runAsync(`INSERT INTO ventas(id,usuario_id,cliente_id,modalidad,total,fecha,numero_cuotas,frecuencia,estado,creado_en,actualizado_en,estado_sync,codigo_provisional) VALUES(?,?,?,'contado',?,?,NULL,NULL,'pagada',?,?,'pendiente',?)`, ventaId, usuarioId, datosValidos.clienteId, total, fecha, ahora, ahora, codigoProvisional);
    const descontadoPorItem = await descontarStockLocal(db, usuarioId, items, ahora);
    for (const item of items) await db.runAsync(`INSERT INTO venta_items(id,usuario_id,venta_id,producto_id,concepto,cantidad,precio_unitario,stock_descontado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,?,?,?,'pendiente')`, item.id, usuarioId, ventaId, item.productoId ?? null, item.concepto, item.cantidad, item.precioUnitario, descontadoPorItem.get(item.id) ?? null, ahora, ahora);
    await db.runAsync(`INSERT INTO abonos(id,usuario_id,venta_id,monto,fecha,metodo_pago,referencia,tipo,creado_en,actualizado_en,estado_sync,comprobante_imagen_url) VALUES(?,?,?,?,?,?,?,'contado',?,?,'pendiente',?)`, pagoId, usuarioId, ventaId, total, fecha, datosValidos.metodoPago, datosValidos.referencia || null, ahora, ahora, comprobanteImagenUrl);
    // Contrato /sync v1: contado envía el pago (sin campos de crédito ni cuotas).
    const operacion = {
      modalidad: 'contado',
      fecha,
      ...(datosValidos.clienteId ? { cliente_id: datosValidos.clienteId } : {}),
      items: items.map((item) => ({ id: item.id, ...(item.productoId ? { producto_id: item.productoId } : {}), concepto: item.concepto, cantidad: item.cantidad, precio_unitario: item.precioUnitario })),
      total,
      pago: { id: pagoId, metodo_pago: datosValidos.metodoPago, ...(datosValidos.referencia ? { referencia: datosValidos.referencia } : {}) },
      codigo_provisional: codigoProvisional,
    };
    await db.runAsync(`INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado,usuario_id) VALUES(?,'venta.crear',?,?,?,'pendiente',?)`, idOperacion, ventaId, JSON.stringify(operacion), ahora, usuarioId);
  });
  void reconciliarNotificacionesLocales();
  return { id: ventaId, idOperacion, estadoSync: 'pendiente' };
}

export type VentaItemDetalle = {
  id: string;
  concepto: string;
  cantidad: number;
  precioUnitario: number;
};

export type CuotaVentaDetalle = {
  id: string;
  numero: number;
  fechaVencimiento: string;
  monto: number;
  montoPagado: number;
  estado: 'pendiente' | 'parcial' | 'pagada' | 'vencida';
};

export type PagoVentaDetalle = {
  id: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  referencia: string | null;
  comprobanteImagenUrl?: string | null;
  tipo: 'contado' | 'pago_inicial' | 'abono';
  estadoSync: VentaLista['estadoSync'];
};

export type VentaDetalle = {
  id: string;
  clienteId: string | null;
  clienteNombre: string | null;
  modalidad: VentaLista['modalidad'];
  fecha: string;
  total: number;
  estado: VentaLista['estado'];
  motivoAnulacion: string | null;
  revisar: boolean;
  codigoComprobante: string | null;
  codigoProvisional: string | null;
  estadoSync: VentaLista['estadoSync'];
  numeroCuotas: number | null;
  frecuencia: 'semanal' | 'quincenal' | 'mensual' | null;
  items: VentaItemDetalle[];
  cuotas: CuotaVentaDetalle[];
  pagos: PagoVentaDetalle[];
  pagado: number;
  saldo: number;
  motivoSync: string | null;
};

// RF-19 CA3/RF-24: detalle común de contado y crédito desde la fuente local.
export async function obtenerVenta(id: string): Promise<VentaDetalle | null> {
  const db = await obtenerBaseDatosLocal();
  const venta = await db.getFirstAsync<{
    id: string;
    cliente_id: string | null;
    cliente_nombre: string | null;
    modalidad: VentaLista['modalidad'];
    fecha: string;
    total: number;
    estado: VentaLista['estado'];
    motivo_anulacion: string | null;
    revisar: number;
    codigo_comprobante: string | null;
    codigo_provisional: string | null;
    estado_sync: VentaLista['estadoSync'];
    numero_cuotas: number | null;
    frecuencia: VentaDetalle['frecuencia'];
  }>(
    `SELECT v.id, v.cliente_id, c.nombre AS cliente_nombre, v.modalidad, v.fecha, v.total, v.estado,
       v.motivo_anulacion, v.revisar, v.codigo_comprobante, v.codigo_provisional, v.estado_sync,
       v.numero_cuotas, v.frecuencia
     FROM ventas v LEFT JOIN clientes c ON c.id = v.cliente_id
     WHERE v.id = ?`,
    id,
  );
  if (!venta) return null;

  const items = await db.getAllAsync<{
    id: string;
    concepto: string;
    cantidad: number;
    precio_unitario: number;
  }>(
    `SELECT id, concepto, cantidad, precio_unitario FROM venta_items WHERE venta_id = ? ORDER BY rowid`,
    id,
  );

  // RF-23/RF-24 CA1: el pagado de cada cuota se deriva de aplicaciones de abonos vigentes.
  const filasCuotas = await db.getAllAsync<{
    id: string;
    numero: number;
    fecha_vencimiento: string;
    monto: number;
    monto_pagado: number;
    monto_pagado_efectivo?: number;
  }>(
    `SELECT q.id, q.numero, q.fecha_vencimiento, q.monto, q.monto_pagado,
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(CASE WHEN a.estado = 'vigente' THEN ac.monto_aplicado ELSE 0 END)) END AS monto_pagado_efectivo
     FROM cuotas q
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
     WHERE q.venta_id = ?
     GROUP BY q.id
     ORDER BY q.numero`,
    id,
  );

  const filasPagos = await db.getAllAsync<{
    id: string;
    monto: number;
    fecha: string;
    metodo_pago: string;
    referencia: string | null;
    comprobante_imagen_url: string | null;
    tipo: PagoVentaDetalle['tipo'];
    estado_sync: PagoVentaDetalle['estadoSync'];
  }>(
    `SELECT id, monto, fecha, metodo_pago, referencia, comprobante_imagen_url, tipo, estado_sync
     FROM abonos WHERE venta_id = ? AND estado = 'vigente'
     ORDER BY fecha ASC, creado_en ASC`,
    id,
  );

  const motivoSync = await db.getFirstAsync<{ codigo_error: string | null; motivo_error: string | null }>(
    `SELECT codigo_error, motivo_error FROM cola_operaciones WHERE entidad_id = ? ORDER BY orden_local DESC LIMIT 1`,
    id,
  );

  // B-1: "hoy" en la zona de la cuenta solo para decidir cuotas vencidas en crédito.
  const hoy = venta.modalidad === 'credito' ? await obtenerFechaNegocio() : '';
  const cuotas: CuotaVentaDetalle[] = filasCuotas.map((cuota) => {
    const efectivo = Number(cuota.monto_pagado_efectivo ?? cuota.monto_pagado);
    const montoPagado = Math.max(0, Math.min(cuota.monto, Number.isFinite(efectivo) ? efectivo : 0));
    const estado: CuotaVentaDetalle['estado'] =
      montoPagado >= cuota.monto
        ? 'pagada'
        : cuota.fecha_vencimiento < hoy
          ? 'vencida'
          : montoPagado > 0
            ? 'parcial'
            : 'pendiente';
    return {
      id: cuota.id,
      numero: cuota.numero,
      fechaVencimiento: cuota.fecha_vencimiento,
      monto: cuota.monto,
      montoPagado,
      estado,
    };
  });

  const pagos: PagoVentaDetalle[] = filasPagos.map((pago) => ({
    id: pago.id,
    monto: pago.monto,
    fecha: pago.fecha,
    metodoPago: pago.metodo_pago,
    referencia: pago.referencia,
    comprobanteImagenUrl: pago.comprobante_imagen_url,
    tipo: pago.tipo,
    estadoSync: pago.estado_sync,
  }));

  const pagado = Math.max(0, pagos.reduce((suma, pago) => suma + pago.monto, 0));
  const saldo = venta.estado === 'anulada' ? 0 : Math.max(0, venta.total - pagado);
  // H-2/RF-19 CA4: el estado se deriva de pagos y cuotas; anulada se conserva.
  const estado: VentaLista['estado'] =
    venta.estado === 'anulada'
      ? 'anulada'
      : venta.modalidad === 'contado'
        ? 'pagada'
        : saldo === 0
          ? 'pagada'
          : cuotas.some((cuota) => cuota.estado === 'vencida')
            ? 'vencida'
            : pagado > 0 && saldo > 0
              ? 'abonada'
              : 'pendiente';
  return {
    id: venta.id,
    clienteId: venta.cliente_id,
    clienteNombre: venta.cliente_nombre,
    modalidad: venta.modalidad,
    fecha: venta.fecha,
    total: venta.total,
    estado,
    motivoAnulacion: venta.motivo_anulacion,
    revisar: venta.revisar === 1,
    codigoComprobante: venta.codigo_comprobante,
    codigoProvisional: venta.codigo_provisional,
    estadoSync: venta.estado_sync,
    numeroCuotas: venta.numero_cuotas,
    frecuencia: venta.frecuencia,
    items: items.map((item) => ({
      id: item.id,
      concepto: item.concepto,
      cantidad: item.cantidad,
      precioUnitario: item.precio_unitario,
    })),
    cuotas,
    pagos,
    pagado,
    saldo,
    motivoSync: motivoSync?.motivo_error || motivoSync?.codigo_error || null,
  };
}

// RF-21 CA1-CA5 / RF-44 CA3: anulación offline de venta, sus abonos vigentes y cancelación de recordatorios.
export async function anularVentaLocal(
  ventaId: string,
  motivo: string,
): Promise<{ idOperacion: string }> {
  const motivoValido = z.string().trim().min(1).max(500).parse(motivo);
  const usuarioId = await obtenerUsuarioIdActivo();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();

  await conTransaccionLocal(async (db) => {
    const venta = await db.getFirstAsync<{ estado: string }>(
      `SELECT estado FROM ventas WHERE id = ? AND usuario_id = ?`,
      ventaId,
      usuarioId,
    );
    if (!venta) throw new Error('venta_no_encontrada');
    if (venta.estado === 'anulada') throw new Error('venta_ya_anulada');

    await db.runAsync(
      `UPDATE ventas
       SET estado = 'anulada', motivo_anulacion = ?, actualizado_en = ?, estado_sync = 'pendiente'
       WHERE id = ? AND usuario_id = ?`,
      motivoValido,
      ahora,
      ventaId,
      usuarioId,
    );

    const itemsVenta = await db.getAllAsync<{
      productoId: string | null;
      stockDescontado: number | null;
    }>(
      `SELECT producto_id AS productoId, stock_descontado AS stockDescontado FROM venta_items WHERE venta_id = ? AND usuario_id = ?`,
      ventaId,
      usuarioId,
    );
    await ajustarStockLocal(
      db,
      usuarioId,
      itemsVenta
        .filter((item) => item.productoId && item.stockDescontado !== null && item.stockDescontado > 0)
        .map((item) => ({
          productoId: item.productoId,
          cantidad: item.stockDescontado as number,
        })),
      'devolver',
      ahora,
    );

    await db.runAsync(
      `UPDATE abonos
       SET estado = 'anulado', motivo_anulacion = ?, actualizado_en = ?, estado_sync = 'pendiente'
       WHERE venta_id = ? AND usuario_id = ? AND estado = 'vigente'`,
      motivoValido,
      ahora,
      ventaId,
      usuarioId,
    );

    await db.runAsync(
      `DELETE FROM abonos_cuotas WHERE venta_id = ? AND usuario_id = ?`,
      ventaId,
      usuarioId,
    );

    await db.runAsync(
      `UPDATE cuotas
       SET monto_pagado = 0, estado = 'pendiente', actualizado_en = ?, estado_sync = 'pendiente'
       WHERE venta_id = ? AND usuario_id = ?`,
      ahora,
      ventaId,
      usuarioId,
    );

    await db.runAsync(
      `UPDATE recordatorios
       SET estado = 'cancelado', actualizado_en = ?
       WHERE usuario_id = ? AND estado = 'pendiente'
         AND cuota_id IN (SELECT id FROM cuotas WHERE venta_id = ? AND usuario_id = ?)`,
      ahora,
      usuarioId,
      ventaId,
      usuarioId,
    );

    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion, tipo, entidad_id, datos, creado_en, estado, usuario_id)
       VALUES(?, 'venta.anular', ?, ?, ?, 'pendiente', ?)`,
      idOperacion,
      ventaId,
      JSON.stringify({ motivo: motivoValido }),
      ahora,
      usuarioId,
    );
  });

  void reconciliarNotificacionesLocales();
  return { idOperacion };
}
