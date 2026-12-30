import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

export type EstadoPendientesLogout =
  | { tipo: 'sinPendientes'; motivo: 'colaVacia' }
  | { tipo: 'pendientes'; pendientes: number; errores: number }
  | { tipo: 'comprobacionNoDisponible' };

// RF-04/RF-49 / P1.1: consulta la cola local aislada por la cuenta activa.
export async function comprobarPendientesLogout(): Promise<EstadoPendientesLogout> {
  try {
    const db = await obtenerBaseDatosLocal();
    const usuarioId =
      typeof obtenerUsuarioIdActivo === 'function'
        ? await obtenerUsuarioIdActivo().catch(() => null)
        : null;
    const fila = usuarioId
      ? await db.getFirstAsync<{ pendientes: number | null; errores: number | null }>(
          `SELECT
             SUM(CASE WHEN c.estado = 'pendiente' THEN 1 ELSE 0 END) AS pendientes,
             SUM(CASE WHEN c.estado = 'error' THEN 1 ELSE 0 END) AS errores
           FROM cola_operaciones c
           WHERE c.estado IN ('pendiente','error')
             AND (
               c.usuario_id = ?
               OR (c.usuario_id IS NULL AND (
                 EXISTS (SELECT 1 FROM clientes cl WHERE cl.id = c.entidad_id AND cl.usuario_id = ?)
                 OR EXISTS (SELECT 1 FROM ventas v WHERE v.id = c.entidad_id AND v.usuario_id = ?)
                 OR EXISTS (SELECT 1 FROM abonos a WHERE a.id = c.entidad_id AND a.usuario_id = ?)
                 OR EXISTS (SELECT 1 FROM egresos e WHERE e.id = c.entidad_id AND e.usuario_id = ?)
               ))
             )`,
          usuarioId,
          usuarioId,
          usuarioId,
          usuarioId,
          usuarioId,
        )
      : await db.getFirstAsync<{ pendientes: number | null; errores: number | null }>(
          `SELECT
             SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) AS pendientes,
             SUM(CASE WHEN estado = 'error' THEN 1 ELSE 0 END) AS errores
           FROM cola_operaciones WHERE estado IN ('pendiente','error')`,
        );
    const pendientes = fila?.pendientes ?? 0;
    const errores = fila?.errores ?? 0;
    return pendientes + errores === 0
      ? { tipo: 'sinPendientes', motivo: 'colaVacia' }
      : { tipo: 'pendientes', pendientes, errores };
  } catch {
    return { tipo: 'comprobacionNoDisponible' };
  }
}
