import { randomUUID } from 'expo-crypto';

import { conTransaccionLocal, obtenerBaseDatosLocal } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarCuenta, sincronizarCuentaEnSegundoPlano } from '@/sync/coordinadorSync.service';
import { comprobarPendientesLogout } from '@/sync/precondicionesLogout.service';

export type EstadoControlLocal = {
  estado:
    | 'movil_activo'
    | 'solicitud_web_pendiente'
    | 'cesion_en_curso'
    | 'web_activo'
    | 'devolucion_en_curso'
    | 'recuperacion_pendiente';
  titular: 'movil' | 'web' | 'ninguno';
  version: number;
  solicitudId: string | null;
  bloqueadoEscritura: boolean;
  puntoCorteCursor: string | null;
  ultimaSyncEn: string | null;
  actualizadoEn: string;
};

type FilaControl = {
  estado: EstadoControlLocal['estado'];
  titular: EstadoControlLocal['titular'];
  version: number;
  solicitud_id: string | null;
  bloqueado_escritura: number;
  punto_corte_cursor: string | null;
  ultima_sync_en: string | null;
  actualizado_en: string;
};

type RespuestaControlServidor = {
  estado: EstadoControlLocal['estado'];
  titular: EstadoControlLocal['titular'];
  version: number;
  solicitud_id: string | null;
  punto_corte_cursor: string | null;
  ultima_sync_completa_en: string | null;
  actualizado_en: string;
};

const mapearFila = (fila: FilaControl | null | undefined): EstadoControlLocal => ({
  estado: fila?.estado ?? 'movil_activo',
  titular: fila?.titular ?? 'movil',
  version: Number(fila?.version ?? 1),
  solicitudId: fila?.solicitud_id ?? null,
  bloqueadoEscritura: Boolean(fila?.bloqueado_escritura) || (fila?.titular ?? 'movil') !== 'movil',
  puntoCorteCursor: fila?.punto_corte_cursor ?? null,
  ultimaSyncEn: fila?.ultima_sync_en ?? null,
  actualizadoEn: fila?.actualizado_en ?? '',
});

export async function obtenerEstadoControlLocal(): Promise<EstadoControlLocal> {
  const db = await obtenerBaseDatosLocal();
  const fila = await db.getFirstAsync<FilaControl>(
    `SELECT estado, titular, version, solicitud_id, bloqueado_escritura, punto_corte_cursor, ultima_sync_en, actualizado_en
     FROM control_operaciones WHERE id = 1`,
  );
  return mapearFila(fila);
}

async function persistirEstadoControlLocal(datos: {
  estado: EstadoControlLocal['estado'];
  titular: EstadoControlLocal['titular'];
  version: number;
  solicitudId: string | null;
  bloqueadoEscritura: boolean;
  puntoCorteCursor: string | null;
  ultimaSyncEn: string | null;
  actualizadoEn: string;
}): Promise<EstadoControlLocal> {
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO control_operaciones(
         id, estado, titular, version, solicitud_id, bloqueado_escritura, punto_corte_cursor, ultima_sync_en, actualizado_en
       ) VALUES(1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         estado = excluded.estado,
         titular = excluded.titular,
         version = excluded.version,
         solicitud_id = excluded.solicitud_id,
         bloqueado_escritura = excluded.bloqueado_escritura,
         punto_corte_cursor = excluded.punto_corte_cursor,
         ultima_sync_en = excluded.ultima_sync_en,
         actualizado_en = excluded.actualizado_en`,
      datos.estado,
      datos.titular,
      datos.version,
      datos.solicitudId,
      datos.bloqueadoEscritura ? 1 : 0,
      datos.puntoCorteCursor,
      datos.ultimaSyncEn,
      datos.actualizadoEn,
    );
  });
  return obtenerEstadoControlLocal();
}

export async function enviarColaPendienteAConciliacion(credencial: {
  contrasena?: string;
  id_token_google?: string;
}): Promise<{ enviados: number }> {
  const db = await obtenerBaseDatosLocal();
  const filas = await db.getAllAsync<{
    id_operacion: string;
    tipo: string;
    entidad_id: string;
    datos: string;
    creado_en: string;
  }>(
    `SELECT id_operacion, tipo, entidad_id, datos, creado_en
     FROM cola_operaciones
     WHERE estado IN ('pendiente', 'error')
       AND tipo IN ('abono.crear', 'venta.crear', 'egreso.crear')
     ORDER BY creado_en ASC`,
  );
  if (filas.length === 0) {
    return { enviados: 0 };
  }

  const movimientos = filas.map((f) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(f.datos) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
    const tipoRegistro =
      f.tipo === 'venta.crear' ? 'venta' : f.tipo === 'egreso.crear' ? 'egreso' : 'abono';
    const montoRaw = Number(parsed.monto ?? parsed.total ?? 0);
    const montoCentavos = Number.isFinite(montoRaw) && montoRaw > 0 ? Math.round(montoRaw) : 1;
    const fechaRaw = typeof parsed.fecha === 'string' ? parsed.fecha : f.creado_en.slice(0, 10);
    const metodoPago = parsed.metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo';
    return {
      tipo_registro: tipoRegistro,
      referencia_origen: f.id_operacion,
      cliente_id: typeof parsed.cliente_id === 'string' ? parsed.cliente_id : null,
      venta_id: typeof parsed.venta_id === 'string' ? parsed.venta_id : null,
      monto_centavos: montoCentavos,
      fecha_operacion: /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw) ? fechaRaw : new Date().toISOString().slice(0, 10),
      metodo_pago: metodoPago,
      observacion: `Enviado desde dispositivo recuperado (${f.tipo})`,
    };
  });

  const api = crearClienteAutenticado();
  await api.post(
    '/api/v1/control/conciliacion/importar-movil',
    {
      ...credencial,
      movimientos,
    },
    { reintentoSesionAutorizado: true },
  );

  await conTransaccionLocal(async (tx) => {
    for (const f of filas) {
      await tx.runAsync(
        `UPDATE cola_operaciones SET codigo_error = 'enviado_conciliacion' WHERE id_operacion = ?`,
        f.id_operacion,
      );
    }
  });

  return { enviados: filas.length };
}

export async function marcarDispositivoRevocadoLocal(): Promise<EstadoControlLocal> {
  const actual = await obtenerEstadoControlLocal();
  // P1.2: persiste bloqueo inmediato en SQLite sin borrar cola_operaciones ni registros locales.
  return persistirEstadoControlLocal({
    estado: 'recuperacion_pendiente',
    titular: 'ninguno',
    version: actual.version,
    solicitudId: null,
    bloqueadoEscritura: true,
    puntoCorteCursor: actual.puntoCorteCursor,
    ultimaSyncEn: actual.ultimaSyncEn,
    actualizadoEn: new Date().toISOString(),
  });
}

export async function consultarEstadoControlServidor(): Promise<EstadoControlLocal> {
  const api = crearClienteAutenticado();
  let res;
  try {
    res = await api.get<RespuestaControlServidor>('/api/v1/control/estado', {
      reintentoSesionAutorizado: true,
    });
  } catch (err: unknown) {
    const resp = (err as { response?: { status?: number; data?: { error?: { codigo?: string } } } })?.response;
    const codigo = resp?.data?.error?.codigo;
    if (
      codigo === 'control_dispositivo_revocado' ||
      codigo === 'sesion_revocada' ||
      resp?.status === 401
    ) {
      return marcarDispositivoRevocadoLocal();
    }
    throw err;
  }
  const srv = res.data;
  const local = await obtenerEstadoControlLocal();
  // Nunca desbloquear localmente por una consulta si el servidor aún está en traspaso o en web.
  const bloqueado =
    srv.titular !== 'movil' ||
    srv.estado !== 'movil_activo' ||
    (local.bloqueadoEscritura && srv.estado !== 'movil_activo');

  const guardado = await persistirEstadoControlLocal({
    estado: srv.estado,
    titular: srv.titular,
    version: srv.version,
    solicitudId: srv.solicitud_id,
    bloqueadoEscritura: bloqueado,
    puntoCorteCursor: srv.punto_corte_cursor,
    ultimaSyncEn: srv.ultima_sync_completa_en,
    actualizadoEn: srv.actualizado_en,
  });

  if (!bloqueado) {
    const reencoladas = await reencolarOperacionesPorControl();
    if (reencoladas > 0) {
      void sincronizarCuentaEnSegundoPlano();
    }
  }

  return guardado;
}

export async function rechazarSolicitudWebMovil(solicitudId: string): Promise<EstadoControlLocal> {
  const api = crearClienteAutenticado();
  const res = await api.post<RespuestaControlServidor>(
    '/api/v1/control/responder-movil',
    { solicitud_id: solicitudId, accion: 'rechazar' },
    { reintentoSesionAutorizado: true },
  );
  const srv = res.data;
  return persistirEstadoControlLocal({
    estado: srv.estado,
    titular: srv.titular,
    version: srv.version,
    solicitudId: srv.solicitud_id,
    bloqueadoEscritura: false,
    puntoCorteCursor: null,
    ultimaSyncEn: srv.ultima_sync_completa_en,
    actualizadoEn: srv.actualizado_en,
  });
}

// C.3: Aceptar solicitud web -> bloquear escrituras locales en SQLite -> sincronizar cola -> confirmar en servidor.
export async function aceptarYTransferirControlAWeb(
  solicitudId: string,
): Promise<{ estado: EstadoControlLocal; pendientesSinResolver: number }> {
  const api = crearClienteAutenticado();
  const resAcepta = await api.post<RespuestaControlServidor>(
    '/api/v1/control/responder-movil',
    { solicitud_id: solicitudId, accion: 'aceptar' },
    { reintentoSesionAutorizado: true },
  );

  // Paso 3: bloqueo local persistente e inmediato dentro de transacción SQLite.
  await persistirEstadoControlLocal({
    estado: resAcepta.data.estado,
    titular: 'ninguno',
    version: resAcepta.data.version,
    solicitudId,
    bloqueadoEscritura: true,
    puntoCorteCursor: resAcepta.data.punto_corte_cursor,
    ultimaSyncEn: resAcepta.data.ultima_sync_completa_en,
    actualizadoEn: resAcepta.data.actualizado_en,
  });

  // Paso 4: vaciar cola previa y descargar cambios (aislado por cuenta activa).
  const syncRes = await sincronizarCuenta();
  const estadoCola = await comprobarPendientesLogout();
  const totalPendientes =
    estadoCola.tipo === 'pendientes'
      ? estadoCola.pendientes + estadoCola.errores
      : estadoCola.tipo === 'comprobacionNoDisponible'
        ? 1
        : 0;

  if ((syncRes.estado !== 'ok' && syncRes.estado !== 'parcial') || totalPendientes > 0) {
    return {
      estado: await obtenerEstadoControlLocal(),
      pendientesSinResolver: totalPendientes,
    };
  }

  const ahora = new Date().toISOString();
  const resConfirma = await api.post<RespuestaControlServidor>(
    '/api/v1/control/confirmar-web',
    { solicitud_id: solicitudId, ultima_sync_en: ahora },
    { reintentoSesionAutorizado: true },
  );

  const final = await persistirEstadoControlLocal({
    estado: resConfirma.data.estado,
    titular: resConfirma.data.titular,
    version: resConfirma.data.version,
    solicitudId: null,
    bloqueadoEscritura: true,
    puntoCorteCursor: null,
    ultimaSyncEn: resConfirma.data.ultima_sync_completa_en ?? ahora,
    actualizadoEn: resConfirma.data.actualizado_en,
  });

  return { estado: final, pendientesSinResolver: 0 };
}

async function reencolarOperacionesPorControl(): Promise<number> {
  const db = await obtenerBaseDatosLocal();
  if (typeof db.getAllAsync !== 'function') return 0;
  const filas = await db.getAllAsync<{
    id_operacion: string;
    tipo: string;
    entidad_id: string;
  }>(
    `SELECT id_operacion, tipo, entidad_id
     FROM cola_operaciones
     WHERE estado = 'error' AND codigo_error IN ('control_en_web', 'control_en_traspaso')`,
  );
  if (filas.length === 0) return 0;

  await conTransaccionLocal(async (tx) => {
    for (const fila of filas) {
      const nuevoId = randomUUID();
      await tx.runAsync(
        `UPDATE cola_operaciones
         SET id_operacion = ?, estado = 'pendiente', codigo_error = NULL, motivo_error = NULL
         WHERE id_operacion = ?`,
        nuevoId,
        fila.id_operacion,
      );
      const tabla =
        fila.tipo === 'cliente.crear'
          ? 'clientes'
          : fila.tipo === 'abono.crear' || fila.tipo === 'abono.anular'
            ? 'abonos'
            : fila.tipo === 'egreso.crear' || fila.tipo === 'egreso.anular'
              ? 'egresos'
              : 'ventas';
      await tx.runAsync(`UPDATE ${tabla} SET estado_sync = 'pendiente' WHERE id = ?`, fila.entidad_id);
    }
  });
  return filas.length;
}

// C.4: Solicitar devolución desde el celular, descargar cambios hasta el punto de corte y activar permiso local.
export async function recuperarControlEnCelular(): Promise<EstadoControlLocal> {
  const api = crearClienteAutenticado();
  const actual = await consultarEstadoControlServidor();
  const solicitudId =
    actual.estado === 'devolucion_en_curso' && actual.solicitudId
      ? actual.solicitudId
      : randomUUID();

  if (actual.estado === 'web_activo') {
    const resDev = await api.post<RespuestaControlServidor>(
      '/api/v1/control/devolver-movil',
      { solicitud_id: solicitudId },
      { reintentoSesionAutorizado: true },
    );
    await persistirEstadoControlLocal({
      estado: resDev.data.estado,
      titular: 'ninguno',
      version: resDev.data.version,
      solicitudId: resDev.data.solicitud_id ?? solicitudId,
      bloqueadoEscritura: true,
      puntoCorteCursor: resDev.data.punto_corte_cursor,
      ultimaSyncEn: resDev.data.ultima_sync_completa_en,
      actualizadoEn: resDev.data.actualizado_en,
    });
  }

  const syncRes = await sincronizarCuenta();
  if (syncRes.estado !== 'ok') {
    throw new Error(`sync_${syncRes.estado}`);
  }

  const ahora = new Date().toISOString();
  const resConfirma = await api.post<RespuestaControlServidor>(
    '/api/v1/control/confirmar-movil',
    { solicitud_id: solicitudId, ultima_sync_en: ahora },
    { reintentoSesionAutorizado: true },
  );

  const estadoFinal = await persistirEstadoControlLocal({
    estado: resConfirma.data.estado,
    titular: resConfirma.data.titular,
    version: resConfirma.data.version,
    solicitudId: null,
    bloqueadoEscritura: false,
    puntoCorteCursor: null,
    ultimaSyncEn: resConfirma.data.ultima_sync_completa_en ?? ahora,
    actualizadoEn: resConfirma.data.actualizado_en,
  });

  const reencoladas = await reencolarOperacionesPorControl();
  if (reencoladas > 0) {
    await sincronizarCuenta();
  }

  return estadoFinal;
}
