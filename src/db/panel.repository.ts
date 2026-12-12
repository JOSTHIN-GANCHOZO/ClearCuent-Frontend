import { addDays, format, parseISO } from 'date-fns';

import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

// RF-32/RF-33/RF-34/RF-35: consultas del panel totalmente locales (RF-32 CA5),
// aisladas por usuario_id para que cada comerciante vea solo su negocio (RN 5.5.1).
// Importes enteros en centavos (DA-13).

export type IndicadoresPanel = {
  ventas: number;
  cobrado: number;
  deuda: number;
  efectivo: number;
  transferencia: number;
  gastos?: number;
  inversiones?: number;
};

const numeroSeguro = (valor: number | null | undefined): number => {
  const numero = Number(valor ?? 0);
  return Number.isFinite(numero) ? numero : 0;
};

// RF-32 CA2/CA6 y RN 5.1.6: ventas anuladas no suman. «Cobrado» es el dinero
// recibido en el periodo por fecha de cobro: contado, pago inicial y abonos
// vigentes. El desglose por método se agrupa en la misma consulta.
export async function obtenerIndicadoresPanel(
  desde: string,
  hasta: string,
): Promise<IndicadoresPanel> {
  if (desde > hasta) throw new Error('rango_invalido');
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();

  const filaVentas = await db.getFirstAsync<{ total: number | null }>(
    `SELECT COALESCE(SUM(total), 0) AS total
     FROM ventas
     WHERE usuario_id = ? AND fecha BETWEEN ? AND ? AND estado <> 'anulada'`,
    usuarioId,
    desde,
    hasta,
  );

  const filasCobrado = await db.getAllAsync<{ metodo_pago: string; total: number | null }>(
    `SELECT a.metodo_pago AS metodo_pago, COALESCE(SUM(a.monto), 0) AS total
     FROM abonos a
     JOIN ventas v ON v.id = a.venta_id AND v.usuario_id = a.usuario_id
     WHERE a.usuario_id = ? AND a.fecha BETWEEN ? AND ? AND a.estado = 'vigente'
       AND a.tipo IN ('contado', 'pago_inicial', 'abono')
       AND v.estado <> 'anulada'
     GROUP BY a.metodo_pago`,
    usuarioId,
    desde,
    hasta,
  );

  const efectivo = numeroSeguro(
    filasCobrado.find((fila) => fila.metodo_pago === 'efectivo')?.total,
  );
  const transferencia = numeroSeguro(
    filasCobrado.find((fila) => fila.metodo_pago === 'transferencia')?.total,
  );

  // RF-32 CA3: deuda consolidada de todas las ventas a crédito no anuladas,
  // sin importar el periodo. Se descuenta una sola fuente (abonos vigentes)
  // para no restar dos veces abonos y cuotas; sin saldo a favor, el saldo
  // negativo se acota a cero.
  const filaDeuda = await db.getFirstAsync<{ deuda: number | null }>(
    `SELECT COALESCE(SUM(CASE WHEN v.total > COALESCE(p.pagado, 0)
                              THEN v.total - COALESCE(p.pagado, 0) ELSE 0 END), 0) AS deuda
     FROM ventas v
     LEFT JOIN (
       SELECT a.venta_id AS venta_id, SUM(a.monto) AS pagado
       FROM abonos a
       WHERE a.usuario_id = ? AND a.estado = 'vigente'
         AND a.tipo IN ('contado', 'pago_inicial', 'abono')
       GROUP BY a.venta_id
     ) p ON p.venta_id = v.id
     WHERE v.usuario_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada'`,
    usuarioId,
    usuarioId,
  );

  // RF-32 CA3: el saldo de cuotas no se suma ni se resta aquí: la deuda se
  // obtiene de una sola fuente (abonos vigentes) para no descontar dos veces.
  const deudaAbonos = numeroSeguro(filaDeuda?.deuda);
  if (!Number.isFinite(deudaAbonos)) throw new Error('panel_inconsistente');

  const filasEgresos = await db.getAllAsync<{ tipo: string; total: number | null }>(
    `SELECT tipo, COALESCE(SUM(monto), 0) AS total
     FROM egresos
     WHERE usuario_id = ? AND fecha BETWEEN ? AND ? AND estado = 'vigente'
     GROUP BY tipo`,
    usuarioId,
    desde,
    hasta,
  );
  const gastos = numeroSeguro(filasEgresos.find((fila) => fila.tipo === 'gasto')?.total);
  const inversiones = numeroSeguro(
    filasEgresos.find((fila) => fila.tipo === 'inversion')?.total,
  );

  return {
    ventas: numeroSeguro(filaVentas?.total),
    cobrado: efectivo + transferencia,
    deuda: Math.max(0, deudaAbonos),
    efectivo,
    transferencia,
    gastos,
    inversiones,
  };
}

export type CuotaAtencion = {
  id: string;
  ventaId: string;
  clienteNombre: string;
  fechaVencimiento: string;
  numero: number;
  monto: number;
  montoPagado: number;
  saldo: number;
};

export type CuotasAtencion = {
  hoy: CuotaAtencion[];
  proximas: CuotaAtencion[];
  vencidas: CuotaAtencion[];
};

// RF-34 CA1/CA3: agrupa las cuotas con saldo en «hoy», «próximas» (dentro de
// los días de aviso, por defecto 3) y «vencidas». Se excluyen ventas anuladas
// y cuotas sin saldo. El pagado de cada cuota se deriva de abonos vigentes,
// igual que en el resto de la app (RF-23/RF-24 CA1).
export async function listarCuotasAtencion(
  hoy: string,
  diasAnticipacion = 3,
): Promise<CuotasAtencion> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new Error('fecha_invalida');
  const dias = Math.max(0, Math.floor(diasAnticipacion));
  const limite = format(addDays(parseISO(hoy), dias), 'yyyy-MM-dd');
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();

  const filas = await db.getAllAsync<{
    id: string;
    venta_id: string;
    cliente_nombre: string | null;
    fecha_vencimiento: string;
    numero: number;
    monto: number;
    pagado: number | null;
  }>(
    `SELECT q.id, q.venta_id, c.nombre AS cliente_nombre, q.fecha_vencimiento, q.numero, q.monto,
       CASE WHEN COUNT(a.id) = 0 THEN q.monto_pagado
            ELSE MIN(q.monto, SUM(CASE WHEN a.estado = 'vigente' THEN ac.monto_aplicado ELSE 0 END)) END AS pagado
     FROM cuotas q
     JOIN ventas v ON v.id = q.venta_id AND v.usuario_id = q.usuario_id
     LEFT JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
     LEFT JOIN abonos_cuotas ac ON ac.cuota_id = q.id
     LEFT JOIN abonos a ON a.id = ac.abono_id AND a.estado = 'vigente'
     WHERE q.usuario_id = ? AND q.fecha_vencimiento <= ? AND v.estado <> 'anulada'
     GROUP BY q.id
     ORDER BY q.fecha_vencimiento ASC, v.fecha ASC, q.numero ASC`,
    usuarioId,
    limite,
  );

  const resultado: CuotasAtencion = { hoy: [], proximas: [], vencidas: [] };
  for (const fila of filas) {
    const montoPagado = Math.max(0, Math.min(fila.monto, numeroSeguro(fila.pagado)));
    const saldo = fila.monto - montoPagado;
    if (saldo <= 0) continue;
    const cuota: CuotaAtencion = {
      id: fila.id,
      ventaId: fila.venta_id,
      clienteNombre: fila.cliente_nombre ?? 'Sin cliente',
      fechaVencimiento: fila.fecha_vencimiento,
      numero: fila.numero,
      monto: fila.monto,
      montoPagado,
      saldo,
    };
    if (fila.fecha_vencimiento < hoy) resultado.vencidas.push(cuota);
    else if (fila.fecha_vencimiento === hoy) resultado.hoy.push(cuota);
    else resultado.proximas.push(cuota);
  }
  return resultado;
}

export type TipoMovimientoHistorial = 'venta' | 'abono';
export type FiltroTipoMovimiento = 'todos' | 'ventas' | 'abonos';

export type MovimientoHistorial = {
  id: string;
  ventaId: string;
  clienteNombre: string;
  fecha: string;
  creadoEn: string;
  importe: number;
  tipo: TipoMovimientoHistorial;
  estado: string;
  esAnulado: boolean;
  codigoComprobante: string | null;
  codigoProvisional: string | null;
};

// RF-35 CA1/CA2: historial consolidado con una fila por venta y una por abono
// de tipo «abono»; los pagos de contado y el pago inicial no son filas propias.
// Incluye anulados con bandera y ordena por fecha descendente con desempate
// estable por creado_en e id.
export async function listarHistorialMovimientos(
  desde: string,
  hasta: string,
  tipo: FiltroTipoMovimiento = 'todos',
): Promise<MovimientoHistorial[]> {
  if (desde > hasta) throw new Error('rango_invalido');
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();

  const movimientos: MovimientoHistorial[] = [];

  if (tipo !== 'abonos') {
    const ventas = await db.getAllAsync<{
      id: string;
      cliente_nombre: string | null;
      fecha: string;
      creado_en: string;
      total: number;
      estado: string;
      codigo_comprobante: string | null;
      codigo_provisional: string | null;
    }>(
      `SELECT v.id, c.nombre AS cliente_nombre, v.fecha, v.creado_en, v.total, v.estado,
         v.codigo_comprobante, v.codigo_provisional
       FROM ventas v
       LEFT JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
       WHERE v.usuario_id = ? AND v.fecha BETWEEN ? AND ?
       ORDER BY v.fecha DESC, v.creado_en DESC, v.id DESC`,
      usuarioId,
      desde,
      hasta,
    );
    for (const venta of ventas) {
      movimientos.push({
        id: venta.id,
        ventaId: venta.id,
        clienteNombre: venta.cliente_nombre ?? 'Sin cliente',
        fecha: venta.fecha,
        creadoEn: venta.creado_en,
        importe: numeroSeguro(venta.total),
        tipo: 'venta',
        estado: venta.estado,
        esAnulado: venta.estado === 'anulada',
        codigoComprobante: venta.codigo_comprobante,
        codigoProvisional: venta.codigo_provisional,
      });
    }
  }

  if (tipo !== 'ventas') {
    const abonos = await db.getAllAsync<{
      id: string;
      venta_id: string;
      cliente_nombre: string | null;
      fecha: string;
      creado_en: string;
      monto: number;
      estado: string;
      codigo_comprobante: string | null;
      codigo_provisional: string | null;
    }>(
      `SELECT a.id, a.venta_id, c.nombre AS cliente_nombre, a.fecha, a.creado_en, a.monto,
         a.estado, a.codigo_comprobante, a.codigo_provisional
       FROM abonos a
       JOIN ventas v ON v.id = a.venta_id AND v.usuario_id = a.usuario_id
       LEFT JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
       WHERE a.usuario_id = ? AND a.fecha BETWEEN ? AND ? AND a.tipo = 'abono'
       ORDER BY a.fecha DESC, a.creado_en DESC, a.id DESC`,
      usuarioId,
      desde,
      hasta,
    );
    for (const abono of abonos) {
      movimientos.push({
        id: abono.id,
        ventaId: abono.venta_id,
        clienteNombre: abono.cliente_nombre ?? 'Sin cliente',
        fecha: abono.fecha,
        creadoEn: abono.creado_en,
        importe: numeroSeguro(abono.monto),
        tipo: 'abono',
        estado: abono.estado,
        esAnulado: abono.estado !== 'vigente',
        codigoComprobante: abono.codigo_comprobante,
        codigoProvisional: abono.codigo_provisional,
      });
    }
  }

  movimientos.sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    if (a.creadoEn !== b.creadoEn) return a.creadoEn < b.creadoEn ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  return movimientos;
}
