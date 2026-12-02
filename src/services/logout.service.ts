import { isAxiosError } from 'axios';
import * as Network from 'expo-network';
import { z } from 'zod';

import { crearClienteApi } from '@/services/api/clienteApi';
import { obtenerUrlEndpoint } from '@/services/api/configuracionApi';
import {
  emitirCierreCancelado,
  emitirCierreIniciado,
  emitirCierreSinConfirmar,
  emitirErrorLimpieza,
  emitirRequiereLogin,
} from '@/services/api/eventosSesion';
import {
  cancelarLogoutEnProgresoSeguro,
  limpiarSesionSeguraVerificada,
  marcarLimpiezaPendienteSeguro,
  marcarLogoutEnProgresoSeguro,
  obtenerEstadoPreparacionLogout,
  obtenerSesionSegura,
} from '@/services/sesion.service';
import { comprobarPendientesLogout } from '@/sync/precondicionesLogout.service';

// RF-04: una respuesta colgada no puede dejar la marca activa sin bloqueo global.
const TIEMPO_MAXIMO_REVOCACION_MS = 15_000;

const respuestaErrorSchema = z
  .object({ error: z.object({ codigo: z.string() }).passthrough() })
  .passthrough();

export type ResultadoRevocacionLogout =
  | { tipo: 'revocada' }
  | { tipo: 'tokenInvalido' }
  | { tipo: 'limiteSolicitudes' }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type ResultadoLogoutTemporal =
  | { tipo: 'exito' }
  | { tipo: 'sinConexion' }
  | { tipo: 'pendientes' }
  | { tipo: 'sesionNoDisponible' }
  | { tipo: 'limiteSolicitudes' }
  | { tipo: 'errorTecnico' }
  | { tipo: 'errorLimpieza' };

// RF-04 CA1: cliente aislado; RF-49 decidirá cuándo es seguro invocarlo y limpiar datos.
export async function solicitarRevocacionLogout(
  tokenAcceso: string,
): Promise<ResultadoRevocacionLogout> {
  try {
    const cliente = crearClienteApi();
    const respuesta = await cliente.post(obtenerUrlEndpoint('/api/v1/auth/logout'), undefined, {
      headers: { Authorization: `Bearer ${tokenAcceso}` },
      timeout: TIEMPO_MAXIMO_REVOCACION_MS,
    });
    return respuesta.status === 204 ? { tipo: 'revocada' } : { tipo: 'errorTecnico' };
  } catch (error) {
    if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
    if (!error.response) return { tipo: 'sinConexion' };

    const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
    if (!cuerpo.success) return { tipo: 'errorTecnico' };
    const { codigo } = cuerpo.data.error;
    if (error.response.status === 401 && codigo === 'token_invalido') {
      return { tipo: 'tokenInvalido' };
    }
    if (error.response.status === 429 && codigo === 'limite_solicitudes') {
      return { tipo: 'limiteSolicitudes' };
    }
    return { tipo: 'errorTecnico' };
  }
}

async function hayConexion(): Promise<boolean> {
  try {
    const estado = await Network.getNetworkStateAsync();
    return estado.isConnected === true && estado.isInternetReachable !== false;
  } catch {
    return false;
  }
}

async function cancelarMarcaConResultado(
  resultado: ResultadoLogoutTemporal,
): Promise<ResultadoLogoutTemporal> {
  try {
    await cancelarLogoutEnProgresoSeguro();
    emitirCierreCancelado();
    return resultado;
  } catch {
    // Si la marca no se pudo cancelar, el cierre sigue sin confirmar y la app debe bloquearse.
    emitirCierreSinConfirmar();
    return { tipo: 'errorTecnico' };
  }
}

async function ejecutarLogoutMarcado(): Promise<ResultadoLogoutTemporal> {
  const lectura = await obtenerSesionSegura();
  if (lectura.tipo !== 'sesion') {
    // RF-04: la marca ya existe; sin sesión legible no se puede confirmar ni borrar.
    emitirCierreSinConfirmar();
    return { tipo: 'sesionNoDisponible' };
  }

  const revocacion = await solicitarRevocacionLogout(lectura.sesion.tokenAcceso);
  if (revocacion.tipo === 'sinConexion') {
    // RF-04: una respuesta perdida conserva la marca para reintentar el mismo sid.
    emitirCierreSinConfirmar();
    return { tipo: 'sinConexion' };
  }
  if (revocacion.tipo === 'limiteSolicitudes') {
    return cancelarMarcaConResultado({ tipo: 'limiteSolicitudes' });
  }
  if (revocacion.tipo === 'tokenInvalido') {
    return cancelarMarcaConResultado({ tipo: 'sesionNoDisponible' });
  }
  if (revocacion.tipo !== 'revocada') {
    // Un 5xx puede haber ocurrido después de revocar; se conserva la marca para reintento idempotente.
    emitirCierreSinConfirmar();
    return { tipo: 'errorTecnico' };
  }

  try {
    await marcarLimpiezaPendienteSeguro();
  } catch {
    emitirErrorLimpieza('logout');
    return { tipo: 'errorLimpieza' };
  }
  const limpieza = await limpiarSesionSeguraVerificada();
  if (limpieza.tipo === 'errorLimpieza') {
    emitirErrorLimpieza('logout');
    return limpieza;
  }
  emitirRequiereLogin(true, 'logout');
  return { tipo: 'exito' };
}

// RF-04 temporal: válido solo mientras no existan escrituras comerciales locales.
export async function iniciarLogoutTemporal(): Promise<ResultadoLogoutTemporal> {
  const pendientes = await comprobarPendientesLogout();
  if (pendientes.tipo !== 'sinPendientes') return { tipo: 'pendientes' };
  if (!(await hayConexion())) return { tipo: 'sinConexion' };

  const lectura = await obtenerSesionSegura();
  if (lectura.tipo !== 'sesion') return { tipo: 'sesionNoDisponible' };
  try {
    await marcarLogoutEnProgresoSeguro();
    // RF-04: desde este punto ningún evento ajeno puede borrar antes del 204.
    emitirCierreIniciado();
  } catch {
    return { tipo: 'errorTecnico' };
  }
  return ejecutarLogoutMarcado();
}

export async function reanudarLogoutTemporal(): Promise<ResultadoLogoutTemporal> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };

  // RF-04: reintentar exige que la marca siga activa; nunca se envía un logout sin precondición.
  const preparacion = await obtenerEstadoPreparacionLogout();
  if (preparacion.tipo !== 'logoutEnProgreso') return { tipo: 'sesionNoDisponible' };

  // RF-49: un reintento tampoco puede revocar si aparecieron pendientes desde el primer intento.
  const pendientes = await comprobarPendientesLogout();
  if (pendientes.tipo !== 'sinPendientes') return { tipo: 'pendientes' };
  return ejecutarLogoutMarcado();
}
