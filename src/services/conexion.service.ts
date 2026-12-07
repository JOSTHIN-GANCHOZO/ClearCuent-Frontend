import { isAxiosError } from 'axios';
import * as Network from 'expo-network';

export type EstadoConexion = 'conectado' | 'desconectado' | 'desconocido';
type Escucha = (estado: EstadoConexion) => void;

let estadoActual: EstadoConexion = 'desconocido';
const escuchas = new Set<Escucha>();
let suscripcionNativa: { remove(): void } | null = null;

function interpretar(estado: Network.NetworkState): EstadoConexion {
  // RF-49: la red nativa es una pista. `isInternetReachable=false` puede ocurrir con
  // VPN, DNS privado o validación de Android aunque el dispositivo tenga red; no se
  // usa para bloquear el intento. El transporte confirma el resultado real.
  if (estado.isConnected === false || estado.type === Network.NetworkStateType.NONE) {
    return 'desconectado';
  }
  if (estado.isConnected === true) return 'conectado';
  return 'desconocido';
}

function publicar(estado: EstadoConexion) {
  estadoActual = estado;
  escuchas.forEach((escucha) => escucha(estado));
}

export function observarConexion(escucha: Escucha): () => void {
  escuchas.add(escucha);
  escucha(estadoActual);
  if (!suscripcionNativa) {
    suscripcionNativa = Network.addNetworkStateListener((estado) => publicar(interpretar(estado)));
    void Network.getNetworkStateAsync().then((estado) => publicar(interpretar(estado))).catch(() => publicar('desconocido'));
  }
  return () => {
    escuchas.delete(escucha);
    if (escuchas.size === 0) {
      if (typeof suscripcionNativa?.remove === 'function') suscripcionNativa.remove();
      suscripcionNativa = null;
    }
  };
}

export function obtenerEstadoConexion(): EstadoConexion { return estadoActual; }

// RF-49: un fallo de transporte (sin respuesta del servidor) es falta de conexión,
// no un error de sincronización; así no se muestra un aviso alarmante cuando el
// dispositivo simplemente perdió la red a mitad de la solicitud.
export function esErrorSinConexion(error: unknown): boolean {
  if (!isAxiosError(error)) return false;
  return (
    !error.response ||
    error.code === 'ERR_NETWORK' ||
    error.code === 'ECONNABORTED' ||
    error.code === 'ETIMEDOUT'
  );
}

// RF-11 CA3/RF-49: la red nativa es una pista, no una prueba del backend.
// UNKNOWN puede aparecer con VPN, DNS privado o validación de Android bloqueada;
// en ese caso se permite intentar la solicitud y el transporte confirma el resultado.
export async function hayConexion(): Promise<boolean> {
  try {
    const estado = await Network.getNetworkStateAsync();
    const interpretado = interpretar(estado); publicar(interpretado);
    return interpretado !== 'desconectado';
  } catch {
    return true;
  }
}
