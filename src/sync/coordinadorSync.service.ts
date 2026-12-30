import { obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { hayConexion, reportarEstadoTransporte } from '@/services/conexion.service';
import { reconciliarNotificacionesLocales } from '@/services/notificacionesLocales.service';
import type { ResultadoSincronizacionClientes } from '@/sync/clientesSync.service';
import { sincronizarClientes } from '@/sync/clientesSync.service';
import {
  clasificarErrorSync,
  esRecuperablePorRed,
  type ErrorSyncClasificado,
} from '@/sync/erroresSync';

// RF-49: resultado único del ciclo de sincronización, legible por los ViewModels.
export type ResultadoSync = {
  estado: 'ok' | 'parcial' | 'sinConexion' | 'limite' | 'sesion' | 'error';
  envio: 'sinPendientes' | 'procesado';
  descarga: 'completa' | 'fallida';
  reintentarEnSegundos?: number;
};

// RF-49: mutex por cuenta. Una segunda llamada reutiliza la promesa en curso en vez
// de lanzar otro ciclo que competiría por el cursor y la cola.
const enCurso = new Map<string, Promise<ResultadoSync>>();
const escuchasCompletado = new Set<() => void>();

export function suscribirSyncCompletado(escucha: () => void): () => void {
  escuchasCompletado.add(escucha);
  return () => {
    escuchasCompletado.delete(escucha);
  };
}

const esperar = (ms: number): Promise<void> => new Promise((resolver) => setTimeout(resolver, ms));

type Intento =
  | { ok: true; resultado: ResultadoSincronizacionClientes }
  | { ok: false; error: ErrorSyncClasificado };

const RESULTADO_VACIO: ResultadoSincronizacionClientes = {
  envio: 'sinPendientes',
  descarga: 'completa',
};

async function intentarSincronizar(): Promise<Intento> {
  try {
    const resultado = await sincronizarClientes();
    return { ok: true, resultado: resultado ?? RESULTADO_VACIO };
  } catch (error) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[sync] Error en sincronizarCuenta:', error);
    }
    return { ok: false, error: clasificarErrorSync(error) };
  }
}

function mapearExito(resultado: ResultadoSincronizacionClientes): ResultadoSync {
  reportarEstadoTransporte(true);
  void reconciliarNotificacionesLocales();
  return {
    estado: resultado.descarga === 'fallida' ? 'parcial' : 'ok',
    envio: resultado.envio,
    descarga: resultado.descarga,
  };
}

async function ejecutarSync(): Promise<ResultadoSync> {
  // RF-49: sin red confirmada no se intenta la solicitud.
  if (!(await hayConexion())) {
    return { estado: 'sinConexion', envio: 'sinPendientes', descarga: 'fallida' };
  }

  let ultimoError: ErrorSyncClasificado | null = null;
  // Reintento automático solo para red/timeout: máximo 2 intentos totales.
  for (let intento = 1; intento <= 2; intento += 1) {
    const resultado = await intentarSincronizar();
    if (resultado.ok) return mapearExito(resultado.resultado);
    ultimoError = resultado.error;
    if (esRecuperablePorRed(resultado.error) && intento < 2) {
      await esperar(400);
      continue;
    }
    break;
  }

  const error = ultimoError ?? { clase: 'desconocido' };
  switch (error.clase) {
    case 'red':
      reportarEstadoTransporte(false);
      return { estado: 'sinConexion', envio: 'sinPendientes', descarga: 'fallida' };
    case 'timeout':
      reportarEstadoTransporte(false);
      return {
        estado: 'error',
        envio: 'sinPendientes',
        descarga: 'fallida',
        reintentarEnSegundos: error.reintentarEnSegundos,
      };
    case 'limite': {
      const segundos = error.reintentarEnSegundos;
      // Solo se espera y reintenta si el servidor pide un plazo corto y explícito.
      if (typeof segundos === 'number' && segundos <= 3) {
        // Dispersión corta para no sincronizar varias cuentas en el mismo instante (RF-49).
        await esperar(segundos * 1000 + Math.floor(Math.random() * 250));
        const reintento = await intentarSincronizar();
        if (reintento.ok) return mapearExito(reintento.resultado);
        if (reintento.error.clase === 'limite') {
          return {
            estado: 'limite',
            envio: 'sinPendientes',
            descarga: 'fallida',
            reintentarEnSegundos: reintento.error.reintentarEnSegundos,
          };
        }
        if (reintento.error.clase === 'autenticacion') {
          return { estado: 'sesion', envio: 'sinPendientes', descarga: 'fallida' };
        }
        if (reintento.error.clase === 'red') {
          return { estado: 'sinConexion', envio: 'sinPendientes', descarga: 'fallida' };
        }
        return { estado: 'error', envio: 'sinPendientes', descarga: 'fallida' };
      }
      return {
        estado: 'limite',
        envio: 'sinPendientes',
        descarga: 'fallida',
        reintentarEnSegundos: segundos,
      };
    }
    case 'autenticacion':
      // El interceptor de sesión ya emite los eventos; aquí solo se informa.
      return { estado: 'sesion', envio: 'sinPendientes', descarga: 'fallida' };
    default:
      // validacion, cursor, servidor, desconocido
      return { estado: 'error', envio: 'sinPendientes', descarga: 'fallida' };
  }
}

// RF-49: único punto de entrada. Nunca lanza y no borra operaciones ni datos locales.
export async function sincronizarCuenta(): Promise<ResultadoSync> {
  let usuarioId: string;
  try {
    usuarioId = await obtenerUsuarioIdActivo();
  } catch {
    return { estado: 'error', envio: 'sinPendientes', descarga: 'fallida' };
  }

  const existente = enCurso.get(usuarioId);
  if (existente) return existente;

  let promesa: Promise<ResultadoSync>;
  promesa = ejecutarSync()
    .then(async (resultado) => {
      const activoAhora = await obtenerUsuarioIdActivo().catch(() => usuarioId);
      if (activoAhora === usuarioId && (resultado.estado === 'ok' || resultado.estado === 'parcial')) {
        escuchasCompletado.forEach((escucha) => escucha());
      }
      return resultado;
    })
    .finally(() => {
      // Solo se libera si sigue siendo el mismo ciclo; evita borrar uno más nuevo.
      if (enCurso.get(usuarioId) === promesa) enCurso.delete(usuarioId);
    });
  enCurso.set(usuarioId, promesa);
  return promesa;
}

// RF-49: disparo en segundo plano para flujos que no deben bloquear la interfaz.
export async function sincronizarCuentaEnSegundoPlano(): Promise<void> {
  void sincronizarCuenta().catch(() => undefined);
}
