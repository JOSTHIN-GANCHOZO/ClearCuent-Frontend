import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

const CLAVE_DISPOSITIVO = 'dispositivoId';
const CLAVE_DISPOSITIVO_LEGADO_RECLAMADO = 'dispositivoId.legadoReclamado';
const PREFIJO_CUENTA = 'dispositivoId.cuenta.';
const uuidSchema = z.string().uuid();

let solicitudDispositivo: Promise<string> | undefined;

async function resolverDispositivoId(): Promise<string> {
  const existente = await SecureStore.getItemAsync(CLAVE_DISPOSITIVO);
  if (existente !== null) {
    const validacion = uuidSchema.safeParse(existente);
    if (!validacion.success) {
      throw new Error('identificador_dispositivo_invalido');
    }
    return validacion.data;
  }

  // RF-07 / RN 5.6.6: el UUID identifica esta instalación y no cada intento de login.
  const nuevo = randomUUID();
  await SecureStore.setItemAsync(CLAVE_DISPOSITIVO, nuevo);
  return nuevo;
}

export function obtenerDispositivoId(): Promise<string> {
  solicitudDispositivo ??= resolverDispositivoId().catch((error: unknown) => {
    solicitudDispositivo = undefined;
    throw error;
  });
  return solicitudDispositivo;
}

async function obtenerClaveCuenta(correo: string): Promise<string> {
  const correoNormalizado = correo.trim().toLowerCase();
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, correoNormalizado);
  return `${PREFIJO_CUENTA}${hash}`;
}

async function leerUuid(clave: string): Promise<string | null> {
  const valor = await SecureStore.getItemAsync(clave);
  if (valor === null) return null;
  const validacion = uuidSchema.safeParse(valor);
  if (!validacion.success) throw new Error('identificador_dispositivo_invalido');
  return validacion.data;
}

// Mejora multicuenta: una misma instalación conserva un UUID distinto para cada cuenta.
export async function obtenerDispositivoIdRegistro(correo: string): Promise<string> {
  const claveCuenta = await obtenerClaveCuenta(correo);
  return (await leerUuid(claveCuenta)) ?? randomUUID();
}

// Compatibilidad: el primer login de una cuenta existente puede reclamar el UUID legado.
export async function obtenerDispositivoIdLogin(correo: string): Promise<string> {
  const claveCuenta = await obtenerClaveCuenta(correo);
  const vinculado = await leerUuid(claveCuenta);
  if (vinculado !== null) {
    const legado = await leerUuid(CLAVE_DISPOSITIVO);
    if (vinculado === legado) {
      await SecureStore.setItemAsync(CLAVE_DISPOSITIVO_LEGADO_RECLAMADO, '1');
    }
    return vinculado;
  }

  const legadoReclamado = await SecureStore.getItemAsync(CLAVE_DISPOSITIVO_LEGADO_RECLAMADO);
  if (legadoReclamado !== null) return randomUUID();
  return (await leerUuid(CLAVE_DISPOSITIVO)) ?? randomUUID();
}

export async function guardarDispositivoIdCuenta(correo: string, dispositivoId: string): Promise<void> {
  const validacion = uuidSchema.safeParse(dispositivoId);
  if (!validacion.success) throw new Error('identificador_dispositivo_invalido');
  const claveCuenta = await obtenerClaveCuenta(correo);
  await SecureStore.setItemAsync(claveCuenta, validacion.data);

  const legado = await leerUuid(CLAVE_DISPOSITIVO);
  if (legado === validacion.data) {
    // La compatibilidad se consume solo después de una autenticación válida.
    await SecureStore.setItemAsync(CLAVE_DISPOSITIVO_LEGADO_RECLAMADO, '1');
  }
}
