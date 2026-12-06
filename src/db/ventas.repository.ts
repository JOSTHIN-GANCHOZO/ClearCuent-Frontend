import { randomUUID } from 'expo-crypto';
import { format } from 'date-fns';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { calcularTotalSeguro, ventaCreditoSchema, type VentaCreditoFormulario } from '@/features/ventas/schemas/ventaCredito.schema';
import { calcularCronograma } from '@/features/ventas/utils/cronogramaCuotas';

export type VentaCreadaLocal = { id: string; idOperacion: string; estadoSync: 'pendiente' };

export type VentaLista = {
  id: string;
  clienteNombre: string;
  modalidad: 'credito' | 'contado';
  fecha: string;
  total: number;
  saldo: number;
  pagado: number;
  estado: 'pagada' | 'abonada' | 'pendiente' | 'vencida' | 'anulada';
  estadoSync: 'pendiente' | 'sincronizado' | 'error';
};

// RF-19 CA1/CA4: lista cronológica con estado y saldo calculados desde los pagos vigentes.
export async function listarVentas(): Promise<VentaLista[]> {
  const db = await obtenerBaseDatosLocal();
  const filas = await db.getAllAsync<{
    id: string;
    cliente_nombre: string | null;
    modalidad: 'credito' | 'contado';
    fecha: string;
    total: number;
    estado: VentaLista['estado'];
    estado_sync: VentaLista['estadoSync'];
    pagado: number;
  }>(
    `SELECT v.id, c.nombre AS cliente_nombre, v.modalidad, v.fecha, v.total, v.estado, v.estado_sync,
       COALESCE((
         SELECT SUM(a.monto) FROM abonos a
         WHERE a.venta_id = v.id AND a.estado = 'vigente'
       ), 0) AS pagado
     FROM ventas v
     LEFT JOIN clientes c ON c.id = v.cliente_id
     ORDER BY v.fecha DESC, v.creado_en DESC`,
  );
  return filas.map((fila) => {
    // RN 5.1.5: una venta anulada no se borra; su saldo deja de ser exigible.
    const pagado = Math.max(0, fila.pagado);
    const saldo = fila.estado === 'anulada' ? 0 : Math.max(0, fila.total - pagado);
    return {
      id: fila.id,
      clienteNombre: fila.cliente_nombre ?? 'Sin cliente',
      modalidad: fila.modalidad,
      fecha: fila.fecha,
      total: fila.total,
      saldo,
      pagado,
      estado: fila.estado,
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
  const usuarioId = await obtenerUsuarioIdActivo();
  const ventaId = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();
  // RN 5.2.7: fecha de negocio sin hora en la zona del dispositivo/cuenta.
  const fecha = format(new Date(), 'yyyy-MM-dd');
  const items = datosValidos.items.map((item) => ({ ...item, id: randomUUID() }));
  const cuotas = calcularCronograma(total, datosValidos.pagoInicial, datosValidos.numeroCuotas, datosValidos.frecuencia, datosValidos.fechaPrimeraCuota)
    .map((cuota) => ({ ...cuota, id: randomUUID() }));
  const pagoInicial = datosValidos.pagoInicial > 0 ? { id: randomUUID(), monto: datosValidos.pagoInicial, metodo_pago: datosValidos.metodoPago!, ...(datosValidos.metodoPago === 'transferencia' && datosValidos.referencia ? { referencia: datosValidos.referencia } : {}) } : undefined;
  await conTransaccionLocal(async (db) => {
    await db.runAsync(`INSERT INTO ventas(id,usuario_id,cliente_id,modalidad,total,fecha,numero_cuotas,frecuencia,estado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,'credito',?,?,?,?, 'pendiente',?,?,'pendiente')`, ventaId, usuarioId, datosValidos.clienteId, total, fecha, datosValidos.numeroCuotas, datosValidos.frecuencia, ahora, ahora);
    for (const item of items) await db.runAsync(`INSERT INTO venta_items(id,usuario_id,venta_id,producto_id,concepto,cantidad,precio_unitario,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,NULL,?,?,?,?,?,'pendiente')`, item.id, usuarioId, ventaId, item.concepto, item.cantidad, item.precioUnitario, ahora, ahora);
    for (const cuota of cuotas) await db.runAsync(`INSERT INTO cuotas(id,usuario_id,venta_id,numero,fecha_vencimiento,monto,monto_pagado,estado,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,0,'pendiente',?,?,'pendiente')`, cuota.id, usuarioId, ventaId, cuota.numero, cuota.fechaVencimiento, cuota.monto, ahora, ahora);
    if (pagoInicial) await db.runAsync(`INSERT INTO abonos(id,usuario_id,venta_id,monto,fecha,metodo_pago,referencia,tipo,creado_en,actualizado_en,estado_sync) VALUES(?,?,?,?,?,?,?,'pago_inicial',?,?,'pendiente')`, pagoInicial.id, usuarioId, ventaId, pagoInicial.monto, fecha, pagoInicial.metodo_pago, pagoInicial.referencia ?? null, ahora, ahora);
    const operacion = { modalidad: 'credito', fecha, cliente_id: datosValidos.clienteId, items: items.map((item) => ({ id: item.id, concepto: item.concepto, cantidad: item.cantidad, precio_unitario: item.precioUnitario })), total, numero_cuotas: datosValidos.numeroCuotas, frecuencia: datosValidos.frecuencia, fecha_primera_cuota: datosValidos.fechaPrimeraCuota, cuotas: cuotas.map((cuota) => ({ id: cuota.id, numero: cuota.numero, fecha_vencimiento: cuota.fechaVencimiento, monto: cuota.monto })), ...(pagoInicial ? { pago_inicial: pagoInicial } : {}) };
    await db.runAsync(`INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado) VALUES(?,'venta.crear',?,?,?,'pendiente')`, idOperacion, ventaId, JSON.stringify(operacion), ahora);
  });
  return { id: ventaId, idOperacion, estadoSync: 'pendiente' };
}
