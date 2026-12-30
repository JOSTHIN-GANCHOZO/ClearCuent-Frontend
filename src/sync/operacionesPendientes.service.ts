import { randomUUID } from 'expo-crypto';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { formatearDinero } from '@/shared/dinero';

export type AccionOperacionPendiente =
  | 'reintentar'
  | 'ver_cliente'
  | 'corregir_cliente'
  | 'revisar_diferencia'
  | 'ver_control'
  | 'ver_estado';

export type OperacionPendienteItem = {
  idOperacion: string;
  tipo: string;
  entidadId: string;
  estado: 'pendiente' | 'error';
  titulo: string;
  detalle: string;
  motivoUsuario: string;
  accion: AccionOperacionPendiente;
  etiquetaAccion: string;
  clienteId?: string;
  ventaId?: string;
  datosResumen: string;
  creadoEn: string;
};

export type ResumenOperacionesPendientes = {
  ultimaSincronizacion: string | null;
  pendientes: number;
  requierenRevision: number;
  total: number;
  items: OperacionPendienteItem[];
};

type FilaCola = {
  id_operacion: string;
  tipo: string;
  entidad_id: string;
  datos: string;
  creado_en: string;
  estado: 'pendiente' | 'error';
  codigo_error: string | null;
  motivo_error: string | null;
};

const titulosPorTipo: Record<string, string> = {
  'cliente.crear': 'Registro de cliente',
  'venta.crear': 'Venta registrada',
  'venta.anular': 'Anulación de venta',
  'abono.crear': 'Abono registrado',
  'abono.anular': 'Anulación de abono',
  'egreso.crear': 'Egreso registrado',
  'egreso.anular': 'Anulación de egreso',
};

function parsearDatos(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function construirDetalle(tipo: string, datos: Record<string, unknown>): string {
  if (tipo === 'cliente.crear') {
    const nombre = typeof datos.nombre === 'string' ? datos.nombre : 'Cliente sin nombre';
    return nombre;
  }
  if (tipo === 'venta.crear') {
    const modalidad = datos.modalidad === 'contado' ? 'Al contado' : 'A crédito';
    const items = Array.isArray(datos.items) ? datos.items : [];
    const total = items.reduce((acc: number, item: unknown) => {
      const it = item as { cantidad?: unknown; precio_unitario?: unknown };
      const cant = typeof it.cantidad === 'number' ? it.cantidad : 0;
      const precio = typeof it.precio_unitario === 'number' ? it.precio_unitario : 0;
      return acc + cant * precio;
    }, 0);
    return total > 0 ? `${modalidad} · ${formatearDinero(total)}` : modalidad;
  }
  if (tipo === 'abono.crear' || tipo === 'egreso.crear') {
    const monto = typeof datos.monto === 'number' ? formatearDinero(datos.monto) : '';
    const concepto = typeof datos.concepto === 'string' ? datos.concepto : '';
    return [concepto, monto].filter(Boolean).join(' · ') || 'Movimiento por confirmar';
  }
  if (typeof datos.motivo === 'string' && datos.motivo.trim().length > 0) {
    return datos.motivo.trim();
  }
  return 'Movimiento guardado localmente';
}

function clasificarSituacion(fila: FilaCola, datos: Record<string, unknown>): {
  motivoUsuario: string;
  accion: AccionOperacionPendiente;
  etiquetaAccion: string;
} {
  const codigo = fila.codigo_error;
  if (codigo === 'dependencia_pendiente') {
    const esVenta = fila.tipo === 'venta.crear';
    return {
      motivoUsuario: esVenta
        ? 'Esta venta está guardada en tu celular. Se enviará cuando termine de sincronizarse el cliente.'
        : 'Este movimiento está guardado en tu celular y espera a que se confirme su registro anterior.',
      accion: esVenta && typeof datos.cliente_id === 'string' ? 'ver_cliente' : 'ver_estado',
      etiquetaAccion: esVenta && typeof datos.cliente_id === 'string' ? 'Ver cliente' : 'Ver estado',
    };
  }
  if (codigo === 'dependencia_rechazada') {
    return {
      motivoUsuario:
        'El cliente de esta venta fue rechazado al sincronizar. Corrige sus datos para poder enviarla.',
      accion: 'corregir_cliente',
      etiquetaAccion: 'Corregir cliente',
    };
  }
  if (codigo === 'conflicto_idempotencia') {
    return {
      motivoUsuario:
        'Este movimiento ya se había enviado con otros datos. Revisa la diferencia antes de continuar.',
      accion: 'revisar_diferencia',
      etiquetaAccion: 'Revisar diferencia',
    };
  }
  if (codigo === 'control_en_web' || codigo === 'control_en_traspaso' || codigo === 'control_requiere_conciliacion') {
    return {
      motivoUsuario:
        'El control de operaciones cambió o está en traspaso. Revisa el estado del control antes de continuar.',
      accion: 'ver_control',
      etiquetaAccion: 'Ver control',
    };
  }
  if (fila.estado === 'error') {
    if (fila.tipo === 'cliente.crear') {
      return {
        motivoUsuario:
          fila.motivo_error?.trim() ||
          'No pudimos registrar este cliente. Corrige sus datos para volver a intentarlo.',
        accion: 'corregir_cliente',
        etiquetaAccion: 'Corregir cliente',
      };
    }
    return {
      motivoUsuario:
        fila.motivo_error?.trim() ||
        'Este movimiento requiere revisión antes de continuar. Consulta su estado actual.',
      accion: 'ver_estado',
      etiquetaAccion: 'Ver estado',
    };
  }
  return {
    motivoUsuario: 'Guardado en tu celular. Se enviará automáticamente al recuperar la conexión.',
    accion: 'reintentar',
    etiquetaAccion: 'Reintentar',
  };
}

// P1.1: consulta operaciones pendientes o en revisión aisladas por la cuenta activa.
export async function obtenerResumenPendientes(): Promise<ResumenOperacionesPendientes> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const estadoSync = await db.getFirstAsync<{ ultima_sincronizacion: string | null }>(
    'SELECT ultima_sincronizacion FROM estado_sync WHERE id = 1',
  );
  const filas = await db.getAllAsync<FilaCola>(
    `SELECT c.id_operacion, c.tipo, c.entidad_id, c.datos, c.creado_en, c.estado, c.codigo_error, c.motivo_error
     FROM cola_operaciones c
     WHERE c.estado IN ('pendiente', 'error')
       AND (
         c.usuario_id = ?
         OR (c.usuario_id IS NULL AND (
           EXISTS (SELECT 1 FROM clientes cl WHERE cl.id = c.entidad_id AND cl.usuario_id = ?)
           OR EXISTS (SELECT 1 FROM ventas v WHERE v.id = c.entidad_id AND v.usuario_id = ?)
           OR EXISTS (SELECT 1 FROM abonos a WHERE a.id = c.entidad_id AND a.usuario_id = ?)
           OR EXISTS (SELECT 1 FROM egresos e WHERE e.id = c.entidad_id AND e.usuario_id = ?)
         ))
       )
     ORDER BY c.orden_local ASC`,
    usuarioId,
    usuarioId,
    usuarioId,
    usuarioId,
    usuarioId,
  );

  let pendientes = 0;
  let requierenRevision = 0;
  const items: OperacionPendienteItem[] = filas.map((fila) => {
    const datos = parsearDatos(fila.datos);
    if (fila.estado === 'error') {
      requierenRevision += 1;
    } else {
      pendientes += 1;
    }
    const situacion = clasificarSituacion(fila, datos);
    const clienteId =
      fila.tipo === 'cliente.crear'
        ? fila.entidad_id
        : typeof datos.cliente_id === 'string'
          ? datos.cliente_id
          : undefined;
    const ventaId =
      fila.tipo === 'venta.crear' || fila.tipo === 'venta.anular'
        ? fila.entidad_id
        : typeof datos.venta_id === 'string'
          ? datos.venta_id
          : undefined;
    const detalle = construirDetalle(fila.tipo, datos);

    return {
      idOperacion: fila.id_operacion,
      tipo: fila.tipo,
      entidadId: fila.entidad_id,
      estado: fila.estado,
      titulo: titulosPorTipo[fila.tipo] ?? 'Movimiento pendiente',
      detalle,
      motivoUsuario: situacion.motivoUsuario,
      accion: situacion.accion,
      etiquetaAccion: situacion.etiquetaAccion,
      ...(clienteId ? { clienteId } : {}),
      ...(ventaId ? { ventaId } : {}),
      datosResumen: detalle,
      creadoEn: fila.creado_en,
    };
  });

  return {
    ultimaSincronizacion: estadoSync?.ultima_sincronizacion ?? null,
    pendientes,
    requierenRevision,
    total: items.length,
    items,
  };
}

// P1.1: solo reencola un rechazo definitivo de cliente (sin efecto previo en el servidor)
// generando un nuevo `id_operacion` tras la corrección, y reactiva sus ventas dependientes.
export async function reencolarClienteTrasCorreccion(
  clienteId: string,
  datosActualizados: {
    nombre: string;
    telefono: string;
    direccion?: string | null;
    notas?: string | null;
    limite_credito?: number | null;
  },
): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `UPDATE clientes SET estado_sync = 'pendiente' WHERE id = ? AND usuario_id = ?`,
      clienteId,
      usuarioId,
    );
    const opsCliente = await db.getAllAsync<{ id_operacion: string }>(
      `SELECT id_operacion FROM cola_operaciones
       WHERE tipo = 'cliente.crear' AND entidad_id = ? AND estado = 'error'`,
      clienteId,
    );
    for (const op of opsCliente) {
      await db.runAsync(
        `UPDATE cola_operaciones
         SET id_operacion = ?, datos = ?, estado = 'pendiente', codigo_error = NULL, motivo_error = NULL, intentos = 0
         WHERE id_operacion = ?`,
        randomUUID(),
        JSON.stringify(datosActualizados),
        op.id_operacion,
      );
    }

    const ventasDependientes = await db.getAllAsync<{ id_operacion: string; entidad_id: string }>(
      `SELECT id_operacion, entidad_id FROM cola_operaciones
       WHERE tipo = 'venta.crear' AND estado = 'error' AND codigo_error = 'dependencia_rechazada'
         AND json_valid(datos) = 1 AND json_extract(datos, '$.cliente_id') = ?`,
      clienteId,
    );
    for (const ventaOp of ventasDependientes) {
      await db.runAsync(
        `UPDATE ventas SET estado_sync = 'pendiente' WHERE id = ? AND usuario_id = ?`,
        ventaOp.entidad_id,
        usuarioId,
      );
      await db.runAsync(
        `UPDATE cola_operaciones
         SET id_operacion = ?, estado = 'pendiente', codigo_error = NULL, motivo_error = NULL, intentos = 0
         WHERE id_operacion = ?`,
        randomUUID(),
        ventaOp.id_operacion,
      );
    }
  });
}
