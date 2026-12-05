import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { obtenerDispositivoIdLogin } from '@/services/dispositivo.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

const conexiones = new Map<string, Promise<SQLiteDatabase>>();

const bytesAHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

async function obtenerContextoCuenta(): Promise<{ usuarioId: string; correo: string }> {
  const resultado = await obtenerPerfilSeguro();
  if (resultado.tipo !== 'perfil') throw new Error('perfil_no_disponible');
  return { usuarioId: resultado.perfil.id, correo: resultado.perfil.correo };
}

async function abrirBase(usuarioId: string, correo: string): Promise<SQLiteDatabase> {
  const claveSecureStore = `db.clave.${usuarioId}`;
  let clave = await SecureStore.getItemAsync(claveSecureStore);
  if (!clave) {
    clave = bytesAHex(await getRandomBytesAsync(32));
    await SecureStore.setItemAsync(claveSecureStore, clave);
  }

  const db = await openDatabaseAsync(`clearcuent-${usuarioId}.db`);
  await db.execAsync(`PRAGMA key = "x'${clave}'"; PRAGMA foreign_keys = ON;`);
  const cifrado = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!cifrado?.cipher_version) {
    await db.closeAsync();
    // RNF-06: Expo Go o un development build anterior no incluyen SQLCipher.
    throw new Error('sqlcipher_no_disponible');
  }
  // RNF-06/D-12: una base plana creada por un build anterior, o una clave distinta,
  // no se descarta automáticamente: se informa para que la persona decida el reinicio.
  try {
    await db.execAsync(`
    CREATE TABLE IF NOT EXISTS clientes (
      id TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      nombre TEXT NOT NULL CHECK(length(trim(nombre)) BETWEEN 1 AND 120),
      telefono TEXT NOT NULL CHECK(length(trim(telefono)) BETWEEN 1 AND 32),
      direccion TEXT NULL CHECK(direccion IS NULL OR length(trim(direccion)) BETWEEN 1 AND 300),
      notas TEXT NULL CHECK(notas IS NULL OR length(trim(notas)) BETWEEN 1 AND 1000),
      recordatorios_activos INTEGER NOT NULL DEFAULT 1 CHECK(recordatorios_activos IN (0,1)),
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL,
      estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error'))
    );
    CREATE INDEX IF NOT EXISTS clientes_usuario_nombre_idx ON clientes(usuario_id, nombre COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS cola_operaciones (
      orden_local INTEGER PRIMARY KEY AUTOINCREMENT,
      id_operacion TEXT NOT NULL UNIQUE,
      tipo TEXT NOT NULL,
      entidad_id TEXT NOT NULL,
      datos TEXT NOT NULL CHECK(json_valid(datos)),
      creado_en TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('pendiente','error')),
      codigo_error TEXT NULL,
      motivo_error TEXT NULL,
      intentos INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS cola_estado_orden_idx ON cola_operaciones(estado, orden_local);
    CREATE TABLE IF NOT EXISTS estado_sync (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      dispositivo_id TEXT NOT NULL,
      siguiente_cursor TEXT NULL,
      ultima_sincronizacion TEXT NULL
    );
  `);
  } catch (error) {
    await db.closeAsync();
    const mensaje = error instanceof Error ? error.message : '';
    if (/not a database|file is encrypted/i.test(mensaje)) {
      throw new Error('base_local_incompatible');
    }
    throw error;
  }
  const dispositivoId = await obtenerDispositivoIdLogin(correo);
  await db.runAsync(
    `INSERT INTO estado_sync(id, dispositivo_id) VALUES(1, ?)
     ON CONFLICT(id) DO UPDATE SET dispositivo_id = excluded.dispositivo_id`,
    dispositivoId,
  );
  return db;
}

// RF-09/RF-10: una base SQLCipher por cuenta activa, abierta solo con perfil autenticado.
export async function obtenerBaseDatosLocal(): Promise<SQLiteDatabase> {
  const contexto = await obtenerContextoCuenta();
  let conexion = conexiones.get(contexto.usuarioId);
  if (!conexion) {
    conexion = abrirBase(contexto.usuarioId, contexto.correo).catch((error: unknown) => {
      conexiones.delete(contexto.usuarioId);
      throw error;
    });
    conexiones.set(contexto.usuarioId, conexion);
  }
  return conexion;
}

export async function obtenerUsuarioIdActivo(): Promise<string> {
  return (await obtenerContextoCuenta()).usuarioId;
}

const turnosTransaccion = new Map<string, Promise<void>>();

/**
 * RF-09 CA4/RNF-06: serializa las transacciones de una cuenta sobre la conexión
 * que ya recibió `PRAGMA key`. `withTransactionAsync` no es exclusivo y un
 * `BEGIN` concurrente haría fallar o revertir la transacción en curso.
 */
export async function conTransaccionLocal<T>(
  tarea: (db: SQLiteDatabase) => Promise<T>,
): Promise<T> {
  const { usuarioId } = await obtenerContextoCuenta();
  let liberar!: () => void;
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const anterior = turnosTransaccion.get(usuarioId) ?? Promise.resolve();
  const propio = anterior.then(() => espera);
  turnosTransaccion.set(usuarioId, propio);
  await anterior;
  try {
    const db = await obtenerBaseDatosLocal();
    let resultado!: T;
    await db.withTransactionAsync(async () => {
      resultado = await tarea(db);
    });
    return resultado;
  } finally {
    liberar();
    if (turnosTransaccion.get(usuarioId) === propio) turnosTransaccion.delete(usuarioId);
  }
}
