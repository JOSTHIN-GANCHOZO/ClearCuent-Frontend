import { obtenerBaseDatosLocal } from '@/db/baseDatos';

export type EstadoPendientesLogout =
  | { tipo: 'sinPendientes'; motivo: 'colaVacia' }
  | { tipo: 'pendientes'; pendientes: number; errores: number }
  | { tipo: 'comprobacionNoDisponible' };

// RF-04/RF-49: sustituye la barrera temporal por la consulta real de la cola local.
export async function comprobarPendientesLogout(): Promise<EstadoPendientesLogout> {
  try {
    const db = await obtenerBaseDatosLocal();
    const fila = await db.getFirstAsync<{ pendientes: number | null; errores: number | null }>(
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
