import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

export const MINUTOS_INACTIVIDAD_DEFECTO = 5;
export const OPCIONES_INACTIVIDAD_MINUTOS = [1, 5, 15, 30] as const;

export type ConfigBloqueoLocal = {
  habilitado: boolean;
  minutosInactividad: number;
};

export type DisponibilidadBloqueo = {
  disponible: boolean;
  motivo: 'ok' | 'sin_hardware' | 'sin_registro';
};

const CONFIG_DEFECTO: ConfigBloqueoLocal = {
  habilitado: false,
  minutosInactividad: MINUTOS_INACTIVIDAD_DEFECTO,
};

let autenticacionEnCurso: Promise<boolean> | null = null;
const suscriptoresConfig = new Set<() => void>();

const claveConfig = (usuarioId: string) => `clearcuent.bloqueo_local.${usuarioId}`;

export function suscribirCambioConfigBloqueo(listener: () => void): () => void {
  suscriptoresConfig.add(listener);
  return () => suscriptoresConfig.delete(listener);
}

function notificarCambioConfig(): void {
  suscriptoresConfig.forEach((listener) => listener());
}

export async function consultarDisponibilidadBloqueo(): Promise<DisponibilidadBloqueo> {
  try {
    const hardware = await LocalAuthentication.hasHardwareAsync();
    if (!hardware) return { disponible: false, motivo: 'sin_hardware' };
    const registrado = await LocalAuthentication.isEnrolledAsync();
    if (!registrado) return { disponible: false, motivo: 'sin_registro' };
    return { disponible: true, motivo: 'ok' };
  } catch {
    return { disponible: false, motivo: 'sin_hardware' };
  }
}

export async function leerConfigBloqueoLocal(usuarioId: string): Promise<ConfigBloqueoLocal> {
  try {
    const bruto = await SecureStore.getItemAsync(claveConfig(usuarioId));
    if (!bruto) return { ...CONFIG_DEFECTO };
    const parsed = JSON.parse(bruto) as Partial<ConfigBloqueoLocal>;
    const minutos =
      typeof parsed.minutosInactividad === 'number' &&
      Number.isFinite(parsed.minutosInactividad) &&
      parsed.minutosInactividad >= 1 &&
      parsed.minutosInactividad <= 60
        ? Math.floor(parsed.minutosInactividad)
        : MINUTOS_INACTIVIDAD_DEFECTO;
    return {
      habilitado: parsed.habilitado === true,
      minutosInactividad: minutos,
    };
  } catch {
    return { ...CONFIG_DEFECTO };
  }
}

export async function guardarConfigBloqueoLocal(
  usuarioId: string,
  config: ConfigBloqueoLocal,
): Promise<void> {
  const normalizada: ConfigBloqueoLocal = {
    habilitado: config.habilitado,
    minutosInactividad:
      config.minutosInactividad >= 1 && config.minutosInactividad <= 60
        ? Math.floor(config.minutosInactividad)
        : MINUTOS_INACTIVIDAD_DEFECTO,
  };
  await SecureStore.setItemAsync(claveConfig(usuarioId), JSON.stringify(normalizada));
  notificarCambioConfig();
}

export function debeBloquearPorInactividad(
  ultimoUsoMs: number,
  ahoraMs: number,
  minutosInactividad: number,
): boolean {
  const limiteMs = Math.max(1, minutosInactividad) * 60_000;
  return ahoraMs - ultimoUsoMs >= limiteMs;
}

// P2-04/P2-05: single-flight evita múltiples prompts biométricos simultáneos.
// disableDeviceFallback: false permite PIN/patrón del sistema si cambia la biometría.
export function autenticarDesbloqueoLocal(
  motivo = 'Desbloquea ClearCuent para ver tus saldos y movimientos',
): Promise<boolean> {
  if (!autenticacionEnCurso) {
    autenticacionEnCurso = LocalAuthentication.authenticateAsync({
      promptMessage: motivo,
      cancelLabel: 'Cancelar',
      disableDeviceFallback: false,
    })
      .then((res) => res.success === true)
      .catch(() => false)
      .finally(() => {
        autenticacionEnCurso = null;
      });
  }
  return autenticacionEnCurso;
}
