export type EstadoPendientesLogout =
  | { tipo: 'sinPendientes'; motivo: 'sinAlmacenComercial' }
  | { tipo: 'comprobacionNoDisponible' };

// RF-04 temporal: hoy no existen módulos que puedan escribir registros comerciales.
// Esta función debe sustituirse por la consulta transaccional de la cola antes de habilitar RF-09.
const ESCRITURAS_COMERCIALES_HABILITADAS = false;

export async function comprobarPendientesLogout(): Promise<EstadoPendientesLogout> {
  return ESCRITURAS_COMERCIALES_HABILITADAS
    ? { tipo: 'comprobacionNoDisponible' }
    : { tipo: 'sinPendientes', motivo: 'sinAlmacenComercial' };
}
