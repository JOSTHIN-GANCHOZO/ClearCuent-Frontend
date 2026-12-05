import { randomUUID } from 'expo-crypto';
import { format } from 'date-fns';

import { conTransaccionLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { calcularTotalSeguro, ventaCreditoSchema, type VentaCreditoFormulario } from '@/features/ventas/schemas/ventaCredito.schema';
import { calcularCronograma } from '@/features/ventas/utils/cronogramaCuotas';

export type VentaCreadaLocal = { id: string; idOperacion: string; estadoSync: 'pendiente' };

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
