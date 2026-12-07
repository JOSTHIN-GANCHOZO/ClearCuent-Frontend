import { isAxiosError } from 'axios';
import { z } from 'zod';

import { crearClienteApi } from '@/services/api/clienteApi';
import { obtenerUrlEndpoint } from '@/services/api/configuracionApi';
import { hayConexion } from '@/services/conexion.service';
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
import { sincronizarClientes } from '@/sync/clientesSync.service';
import { sincronizarVentas } from '@/sync/ventasSync.service';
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
  | { tipo: 'pendientes'; pendientes: number }
  | { tipo: 'sincronizacionFallida' }
  | { tipo: 'colaNoDisponible' }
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

type EstadoColaLogout =
  | { tipo: 'vacia' }
  | { tipo: 'sincronizada' }
  | { tipo: 'bloqueada'; resultado: ResultadoLogoutTemporal };

// RF-49: la sincronización empuja hasta 100 operaciones por lote; se permiten varios lotes.
const LOTES_MAXIMOS_COLA = 5;

// RF-04/RF-49: con conexión, el cierre intenta vaciar la cola antes de revocar.
// Nunca se descarta ni se ignora una operación local.
async function prepararColaLogout(): Promise<EstadoColaLogout> {
  let estado = await comprobarPendientesLogout();
  if (estado.tipo === 'comprobacionNoDisponible') {
    return { tipo: 'bloqueada', resultado: { tipo: 'colaNoDisponible' } };
  }
  if (estado.tipo === 'sinPendientes') return { tipo: 'vacia' };

  let falloSincronizacion = false;
  for (let lote = 0; lote < LOTES_MAXIMOS_COLA; lote += 1) {
    // Cada sincronización se intenta por separado: un fallo de clientes no debe
    // impedir que las ventas pendientes se empujen, ni viceversa.
    await sincronizarClientes().catch(() => {
      falloSincronizacion = true;
    });
    await sincronizarVentas().catch(() => {
      falloSincronizacion = true;
    });

    estado = await comprobarPendientesLogout();
    if (estado.tipo === 'comprobacionNoDisponible') {
      return { tipo: 'bloqueada', resultado: { tipo: 'colaNoDisponible' } };
    }
    if (estado.tipo === 'sinPendientes') return { tipo: 'sincronizada' };
    // Una operación rechazada por el servidor exige corrección: no se borra ni se omite.
    if (estado.errores > 0) break;
  }

  if (falloSincronizacion) {
    return {
      tipo: 'bloqueada',
      resultado: (await hayConexion())
        ? { tipo: 'sincronizacionFallida' }
        : { tipo: 'sinConexion' },
    };
  }
  const pendientes = estado.tipo === 'pendientes' ? estado.pendientes + estado.errores : 0;
  return { tipo: 'bloqueada', resultado: { tipo: 'pendientes', pendientes } };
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

// RF-04/RF-49: el cierre exige cola local vacía; si hay cambios, se sincronizan antes.
export async function iniciarLogoutTemporal(): Promise<ResultadoLogoutTemporal> {
  const cola = await prepararColaLogout();
  if (cola.tipo === 'bloqueada') return cola.resultado;
  // Si la cola estaba vacía, la conexión aún no se ha comprobado.
  if (cola.tipo === 'vacia' && !(await hayConexion())) return { tipo: 'sinConexion' };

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
  // RF-04: reintentar exige que la marca siga activa; nunca se envía un logout sin precondición.
  const preparacion = await obtenerEstadoPreparacionLogout();
  if (preparacion.tipo !== 'logoutEnProgreso') return { tipo: 'sesionNoDisponible' };

  // RF-49: un reintento tampoco puede revocar si aparecieron pendientes desde el primer intento.
  const cola = await prepararColaLogout();
  if (cola.tipo === 'bloqueada') return cola.resultado;
  if (cola.tipo === 'vacia' && !(await hayConexion())) return { tipo: 'sinConexion' };
  return ejecutarLogoutMarcado();
}
