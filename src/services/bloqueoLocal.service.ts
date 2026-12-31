import type * as LocalAuthenticationType from 'expo-local-authentication';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as SecureStore from 'expo-secure-store';

function obtenerLocalAuthentication(): typeof LocalAuthenticationType | null {
  try {
    // Verifica sin lanzar error ni activar LogBox si el APK nativo aun no incluye ExpoLocalAuthentication
    if (
      typeof process !== 'undefined' &&
      process.env?.JEST_WORKER_ID === undefined &&
      !requireOptionalNativeModule('ExpoLocalAuthentication')
    ) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-local-authentication') as typeof LocalAuthenticationType;
  } catch {
    return null;
  }
}

export const MINUTOS_INACTIVIDAD_DEFECTO = 5;
export const OPCIONES_INACTIVIDAD_MINUTOS = [1, 5, 15, 30] as const;

export type ConfigBloqueoLocal = {
  habilitado: boolean;
  minutosInactividad: number;
};

export type MotivoNoDisponibleBloqueo =
  | 'ok'
  | 'sin_modulo_nativo'
  | 'sin_hardware'
  | 'sin_registro';

export type DisponibilidadBloqueo = {
  disponible: boolean;
  motivo: MotivoNoDisponibleBloqueo;
  nivelSeguridad?: number;
  tiposSoportados?: number[];
};

const CONFIG_DEFECTO: ConfigBloqueoLocal = {
  habilitado: false,
  minutosInactividad: MINUTOS_INACTIVIDAD_DEFECTO,
};

let autenticacionEnCurso: Promise<boolean> | null = null;
const suscriptoresConfig = new Set<() => void>();

export function estaAutenticandoBloqueoLocal(): boolean {
  return autenticacionEnCurso !== null;
}

const claveConfig = (usuarioId: string) => `clearcuent.bloqueo_local.${usuarioId}`;
const claveOnboarding = (usuarioId: string) => `clearcuent.bloqueo_onboarding.${usuarioId}`;

export function suscribirCambioConfigBloqueo(listener: () => void): () => void {
  suscriptoresConfig.add(listener);
  return () => suscriptoresConfig.delete(listener);
}

function notificarCambioConfig(): void {
  suscriptoresConfig.forEach((listener) => listener());
}

export async function consultarDisponibilidadBloqueo(): Promise<DisponibilidadBloqueo> {
  try {
    const localAuth = obtenerLocalAuthentication();
    if (!localAuth) return { disponible: false, motivo: 'sin_modulo_nativo' };
    const [hardware, registrado, tiposSoportados, nivelSeguridad] = await Promise.all([
      localAuth.hasHardwareAsync(),
      localAuth.isEnrolledAsync(),
      typeof localAuth.supportedAuthenticationTypesAsync === 'function'
        ? localAuth.supportedAuthenticationTypesAsync().catch(() => [] as number[])
        : Promise.resolve([] as number[]),
      typeof localAuth.getEnrolledLevelAsync === 'function'
        ? localAuth.getEnrolledLevelAsync().catch(() => 0)
        : Promise.resolve(0),
    ]);
    // SecurityLevel.NONE = 0; SECRET (PIN/patron) = 1; BIOMETRIC_WEAK = 2; BIOMETRIC_STRONG = 3.
    if (registrado || nivelSeguridad > 0) {
      return { disponible: true, motivo: 'ok', nivelSeguridad, tiposSoportados };
    }
    if (!hardware) {
      return { disponible: false, motivo: 'sin_hardware', nivelSeguridad, tiposSoportados };
    }
    return { disponible: false, motivo: 'sin_registro', nivelSeguridad, tiposSoportados };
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

export async function leerOnboardingBloqueoVisto(usuarioId: string): Promise<boolean> {
  try {
    const valor = await SecureStore.getItemAsync(claveOnboarding(usuarioId));
    return valor === '1';
  } catch {
    return false;
  }
}

export async function marcarOnboardingBloqueoVisto(usuarioId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(claveOnboarding(usuarioId), '1');
  } catch {
    // No bloquear el flujo si SecureStore falla al guardar la preferencia de aviso.
  }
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
    const localAuth = obtenerLocalAuthentication();
    if (!localAuth) {
      return Promise.resolve(false);
    }
    autenticacionEnCurso = localAuth
      .authenticateAsync({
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
