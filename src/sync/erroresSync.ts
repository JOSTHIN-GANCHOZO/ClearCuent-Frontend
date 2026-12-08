import { isAxiosError } from 'axios';

// RF-48/RF-49: clasificación de errores de sincronización en funciones puras para
// que el coordinador decida reintentos, bloqueos o avisos sin acoplarse al transporte.
export type ClaseErrorSync =
  | 'red'
  | 'timeout'
  | 'limite'
  | 'autenticacion'
  | 'cursor'
  | 'validacion'
  | 'servidor'
  | 'desconocido';

export type ErrorSyncClasificado = {
  clase: ClaseErrorSync;
  codigo?: string;
  reintentarEnSegundos?: number;
};

function codigoDeRespuesta(datos: unknown): string | undefined {
  if (typeof datos !== 'object' || datos === null) return undefined;
  const error = (datos as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return undefined;
  const codigo = (error as { codigo?: unknown }).codigo;
  return typeof codigo === 'string' ? codigo : undefined;
}

// Retry-After puede llegar como cabecera numérica o de texto; solo se usa si es numérico.
function leerRetryAfter(cabeceras: unknown): number | undefined {
  if (!cabeceras || typeof cabeceras !== 'object') return undefined;
  const registro = cabeceras as Record<string, unknown>;
  const valor = registro['retry-after'] ?? registro['Retry-After'];
  const numero =
    typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor) : Number.NaN;
  return Number.isFinite(numero) ? numero : undefined;
}

function esMensajeTimeout(mensaje: string | undefined): boolean {
  return typeof mensaje === 'string' && /timeout/i.test(mensaje);
}

export function clasificarErrorSync(error: unknown): ErrorSyncClasificado {
  if (!isAxiosError(error)) {
    // Algunas capas envuelven el timeout en un Error nativo sin `response`.
    if (error instanceof Error && esMensajeTimeout(error.message)) return { clase: 'timeout' };
    return { clase: 'desconocido' };
  }

  // Timeout explícito del transporte (Axios lo marca aunque no haya respuesta).
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return { clase: 'timeout' };
  if (esMensajeTimeout(error.message)) return { clase: 'timeout' };

  const respuesta = error.response;
  // Sin respuesta o petición de red fallida: el dispositivo quedó sin conexión real.
  if (!respuesta || error.code === 'ERR_NETWORK') return { clase: 'red' };

  const estado = respuesta.status;
  if (estado === 429) {
    return { clase: 'limite', reintentarEnSegundos: leerRetryAfter(respuesta.headers) };
  }

  const codigo = codigoDeRespuesta(respuesta.data);
  if (estado === 401) return { clase: 'autenticacion', codigo };
  if (estado === 400) {
    if (codigo === 'cursor_invalido') return { clase: 'cursor', codigo };
    if (codigo === 'lote_invalido' || codigo === 'version_no_soportada' || codigo === 'datos_invalidos') {
      return { clase: 'validacion', codigo };
    }
    return { clase: 'validacion', codigo };
  }
  if (estado >= 500) return { clase: 'servidor' };
  return { clase: 'desconocido' };
}

// RF-49: solo los fallos de red o de timeout merecen reintento automático.
export function esRecuperablePorRed(error: ErrorSyncClasificado): boolean {
  return error.clase === 'red' || error.clase === 'timeout';
}
