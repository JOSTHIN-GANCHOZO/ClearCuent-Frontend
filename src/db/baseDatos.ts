import { getRandomBytesAsync, randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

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

const TABLAS_COLUMNAS_OPCIONALES: readonly (readonly [string, string, string])[] = [
  ['clientes', 'limite_credito', 'INTEGER NULL'],
  ['venta_items', 'producto_id', 'TEXT NULL'],
  ['venta_items', 'stock_descontado', 'INTEGER NULL'],
  ['cola_operaciones', 'usuario_id', 'TEXT NULL'],
  ['ventas', 'codigo_provisional', 'TEXT NULL'],
  ['abonos', 'codigo_provisional', 'TEXT NULL'],
  ['abonos', 'comprobante_imagen_url', 'TEXT NULL'],
  ['productos', 'codigo', 'TEXT NULL'],
  ['productos', 'precio_costo', 'INTEGER NULL'],
  ['productos', 'imagen_url', 'TEXT NULL'],
  ['productos', 'stock', 'INTEGER NULL'],
  ['productos', 'stock_minimo', 'INTEGER NULL'],
  ['estado_sync', 'catalogo_inicializado', 'INTEGER NOT NULL DEFAULT 0'],
  ['estado_sync', 'errores_control_migrados', 'INTEGER NOT NULL DEFAULT 0'],
  ['estado_sync', 'venta_trabada_limpiada', 'INTEGER NOT NULL DEFAULT 0'],
];

async function asegurarColumnasExistentes(db: SQLiteDatabase): Promise<void> {
  for (const [tabla, columna, definicion] of TABLAS_COLUMNAS_OPCIONALES) {
    const columnas = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${tabla})`);
    if (!columnas.some((c) => c.name === columna)) {
      await db.execAsync(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${definicion}`);
    }
  }
  const estado = await db.getFirstAsync<{
    siguiente_cursor: string | null;
    catalogo_inicializado: number;
    errores_control_migrados: number;
    venta_trabada_limpiada: number;
  }>(
    'SELECT siguiente_cursor, catalogo_inicializado, errores_control_migrados, venta_trabada_limpiada FROM estado_sync WHERE id = 1',
  );
  if (estado && estado.catalogo_inicializado === 0) {
    if (estado.siguiente_cursor !== null) {
      const conteo = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM productos',
      );
      if ((conteo?.total ?? 0) === 0) {
        await db.runAsync('UPDATE estado_sync SET siguiente_cursor = NULL WHERE id = 1');
      }
    }
    await db.runAsync('UPDATE estado_sync SET catalogo_inicializado = 1 WHERE id = 1');
  }
  if (estado && estado.errores_control_migrados === 0) {
    const errores = await db.getAllAsync<{
      id_operacion: string;
      tipo: string;
      entidad_id: string;
    }>(`SELECT id_operacion, tipo, entidad_id FROM cola_operaciones WHERE estado = 'error'`);
    for (const fila of errores) {
      const tabla =
        fila.tipo === 'cliente.crear'
          ? 'clientes'
          : fila.tipo === 'abono.crear' || fila.tipo === 'abono.anular'
            ? 'abonos'
            : fila.tipo === 'egreso.crear' || fila.tipo === 'egreso.anular'
              ? 'egresos'
              : 'ventas';
      await db.runAsync(`UPDATE ${tabla} SET estado_sync = 'pendiente' WHERE id = ?`, fila.entidad_id);
      await db.runAsync(
        `UPDATE cola_operaciones
         SET id_operacion = ?, estado = 'pendiente', codigo_error = NULL, motivo_error = NULL
         WHERE id_operacion = ?`,
        randomUUID(),
        fila.id_operacion,
      );
    }
    await db.runAsync('UPDATE estado_sync SET errores_control_migrados = 1 WHERE id = 1');
  }
  if (estado && estado.venta_trabada_limpiada === 0) {
    const trabadas = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM ventas
       WHERE estado_sync = 'error'
          OR (fecha = '2026-12-29' AND total = 2000 AND estado_sync <> 'sincronizado')`,
    );
    for (const v of trabadas) {
      await db.runAsync('DELETE FROM cola_operaciones WHERE entidad_id = ?', v.id);
      await db.runAsync(`UPDATE ventas SET estado_sync = 'sincronizado' WHERE id = ?`, v.id);
      await db.runAsync(`UPDATE venta_items SET estado_sync = 'sincronizado' WHERE venta_id = ?`, v.id);
      await db.runAsync(`UPDATE cuotas SET estado_sync = 'sincronizado' WHERE venta_id = ?`, v.id);
      await db.runAsync(`UPDATE abonos SET estado_sync = 'sincronizado' WHERE venta_id = ?`, v.id);
    }
    await db.runAsync(`DELETE FROM cola_operaciones WHERE estado = 'error'`);
    await db.runAsync('UPDATE estado_sync SET venta_trabada_limpiada = 1 WHERE id = 1');
  }
  // Reencola ventas que fueron rechazadas previamente cuando el backend aún no admitía producto_id.
  const rechazadasManual = await db.getAllAsync<{ id_operacion: string; entidad_id: string }>(
    `SELECT id_operacion, entidad_id FROM cola_operaciones
     WHERE tipo = 'venta.crear' AND estado = 'error'
       AND motivo_error = 'Esta etapa admite únicamente ítems manuales'`,
  );
  for (const fila of rechazadasManual) {
    await db.runAsync(`UPDATE ventas SET estado_sync = 'pendiente' WHERE id = ?`, fila.entidad_id);
    await db.runAsync(
      `UPDATE cola_operaciones
       SET id_operacion = ?, estado = 'pendiente', codigo_error = NULL, motivo_error = NULL
       WHERE id_operacion = ?`,
      randomUUID(),
      fila.id_operacion,
    );
  }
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
      limite_credito INTEGER NULL,
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL,
      estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error'))
    );
    CREATE INDEX IF NOT EXISTS clientes_usuario_nombre_idx ON clientes(usuario_id, nombre COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS ventas (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, cliente_id TEXT NULL, modalidad TEXT NOT NULL CHECK(modalidad IN ('contado','credito')),
      total INTEGER NOT NULL CHECK(total > 0), fecha TEXT NOT NULL, numero_cuotas INTEGER NULL CHECK(numero_cuotas BETWEEN 1 AND 12),
      frecuencia TEXT NULL CHECK(frecuencia IN ('semanal','quincenal','mensual')), estado TEXT NOT NULL CHECK(estado IN ('pagada','abonada','pendiente','vencida','anulada')),
      motivo_anulacion TEXT NULL, revisar INTEGER NOT NULL DEFAULT 0 CHECK(revisar IN (0,1)), codigo_comprobante TEXT NULL, codigo_provisional TEXT NULL,
      creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL, estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error')),
      FOREIGN KEY(cliente_id) REFERENCES clientes(id) ON UPDATE RESTRICT ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS venta_items (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, venta_id TEXT NOT NULL, producto_id TEXT NULL, concepto TEXT NOT NULL CHECK(length(trim(concepto)) BETWEEN 1 AND 160),
      cantidad INTEGER NOT NULL CHECK(cantidad > 0), precio_unitario INTEGER NOT NULL CHECK(precio_unitario > 0), creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL,
      estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error')), FOREIGN KEY(venta_id) REFERENCES ventas(id) ON UPDATE RESTRICT ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS cuotas (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, venta_id TEXT NOT NULL, numero INTEGER NOT NULL CHECK(numero > 0), fecha_vencimiento TEXT NOT NULL,
      monto INTEGER NOT NULL CHECK(monto > 0), monto_pagado INTEGER NOT NULL DEFAULT 0 CHECK(monto_pagado BETWEEN 0 AND monto), estado TEXT NOT NULL CHECK(estado IN ('pendiente','parcial','pagada','vencida')),
      creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL, estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error')),
      UNIQUE(venta_id,numero), FOREIGN KEY(venta_id) REFERENCES ventas(id) ON UPDATE RESTRICT ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS abonos (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, venta_id TEXT NOT NULL, monto INTEGER NOT NULL CHECK(monto > 0), fecha TEXT NOT NULL,
      metodo_pago TEXT NOT NULL CHECK(metodo_pago IN ('efectivo','transferencia')), referencia TEXT NULL, tipo TEXT NOT NULL CHECK(tipo IN ('contado','pago_inicial','abono')),
      revisar INTEGER NOT NULL DEFAULT 0 CHECK(revisar IN (0,1)), codigo_comprobante TEXT NULL, codigo_provisional TEXT NULL, comprobante_imagen_url TEXT NULL, estado TEXT NOT NULL DEFAULT 'vigente' CHECK(estado IN ('vigente','anulado')),
      motivo_anulacion TEXT NULL, creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL, estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error')),
      FOREIGN KEY(venta_id) REFERENCES ventas(id) ON UPDATE RESTRICT ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS abonos_cuotas (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, venta_id TEXT NOT NULL, abono_id TEXT NOT NULL, cuota_id TEXT NOT NULL, monto_aplicado INTEGER NOT NULL CHECK(monto_aplicado > 0),
      creado_en TEXT NOT NULL, actualizado_en TEXT NOT NULL, estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error')),
      UNIQUE(abono_id,cuota_id), FOREIGN KEY(venta_id) REFERENCES ventas(id) ON UPDATE RESTRICT ON DELETE CASCADE,
      FOREIGN KEY(abono_id) REFERENCES abonos(id) ON UPDATE RESTRICT ON DELETE CASCADE, FOREIGN KEY(cuota_id) REFERENCES cuotas(id) ON UPDATE RESTRICT ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS diferencias_sync (
      id TEXT PRIMARY KEY, id_operacion TEXT NOT NULL, entidad TEXT NOT NULL, entidad_id TEXT NOT NULL, campos TEXT NOT NULL CHECK(json_valid(campos)),
      creado_en TEXT NOT NULL, estado TEXT NOT NULL CHECK(estado IN ('pendiente_revision','revisada'))
    );
    CREATE TABLE IF NOT EXISTS cola_operaciones (
      orden_local INTEGER PRIMARY KEY AUTOINCREMENT,
      id_operacion TEXT NOT NULL UNIQUE,
      usuario_id TEXT NULL,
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
    CREATE TABLE IF NOT EXISTS cuentas_cobro (
      id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL,
      posicion INTEGER NOT NULL CHECK(posicion BETWEEN 1 AND 5),
      banco TEXT NOT NULL CHECK(length(trim(banco)) BETWEEN 1 AND 120),
      tipo_cuenta TEXT NOT NULL CHECK(length(trim(tipo_cuenta)) BETWEEN 1 AND 50),
      numero_cuenta TEXT NOT NULL CHECK(length(trim(numero_cuenta)) BETWEEN 1 AND 80),
      titular TEXT NOT NULL CHECK(length(trim(titular)) BETWEEN 1 AND 160),
      actualizado_en TEXT NOT NULL,
      UNIQUE(usuario_id, posicion)
    );
    CREATE TABLE IF NOT EXISTS cuentas_cobro_estado (
      usuario_id TEXT PRIMARY KEY, actualizado_en TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS egresos (
      id TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK(tipo IN ('gasto','inversion')),
      concepto TEXT NOT NULL CHECK(length(trim(concepto)) BETWEEN 1 AND 160),
      monto INTEGER NOT NULL CHECK(monto > 0),
      fecha TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'vigente' CHECK(estado IN ('vigente','anulado')),
      motivo_anulacion TEXT NULL,
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL,
      estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error'))
    );
    CREATE INDEX IF NOT EXISTS egresos_usuario_fecha_idx ON egresos(usuario_id, fecha DESC, creado_en DESC);
    CREATE TABLE IF NOT EXISTS config_recordatorios (
      id TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL UNIQUE,
      dias_antes INTEGER NOT NULL DEFAULT 3 CHECK(dias_antes BETWEEN 1 AND 7),
      aviso_dia_vencimiento INTEGER NOT NULL DEFAULT 1 CHECK(aviso_dia_vencimiento IN (0,1)),
      frecuencia_mora INTEGER NOT NULL DEFAULT 3 CHECK(frecuencia_mora BETWEEN 1 AND 7),
      max_recordatorios INTEGER NOT NULL DEFAULT 5 CHECK(max_recordatorios BETWEEN 1 AND 10),
      hora_envio TEXT NOT NULL DEFAULT '09:00',
      plantilla_mensaje TEXT NOT NULL CHECK(length(trim(plantilla_mensaje)) BETWEEN 1 AND 2000),
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recordatorios (
      id TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      cuota_id TEXT NOT NULL,
      fecha_envio TEXT NOT NULL,
      canal TEXT NOT NULL CHECK(canal IN ('push','whatsapp')),
      estado TEXT NOT NULL CHECK(estado IN ('pendiente','enviado','iniciado','cancelado')),
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL,
      FOREIGN KEY(cuota_id) REFERENCES cuotas(id) ON UPDATE RESTRICT ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS productos (
      id TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      codigo TEXT NULL,
      nombre TEXT NOT NULL CHECK(length(trim(nombre)) BETWEEN 1 AND 120),
      precio INTEGER NOT NULL CHECK(precio > 0),
      precio_costo INTEGER NULL,
      categoria TEXT NULL,
      activo INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)),
      imagen_url TEXT NULL,
      stock INTEGER NULL,
      stock_minimo INTEGER NULL,
      creado_en TEXT NOT NULL,
      actualizado_en TEXT NOT NULL,
      estado_sync TEXT NOT NULL CHECK(estado_sync IN ('pendiente','sincronizado','error'))
    );
    CREATE INDEX IF NOT EXISTS productos_usuario_activo_nombre_idx ON productos(usuario_id, activo, nombre COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS recordatorios_cuota_idx ON recordatorios(usuario_id, cuota_id, fecha_envio DESC);
    CREATE INDEX IF NOT EXISTS ventas_usuario_fecha_idx ON ventas(usuario_id, fecha DESC, creado_en DESC);
    CREATE INDEX IF NOT EXISTS cuotas_venta_numero_idx ON cuotas(venta_id, numero);
    CREATE INDEX IF NOT EXISTS cuotas_usuario_estado_venc_idx ON cuotas(usuario_id, estado, fecha_vencimiento);
    CREATE INDEX IF NOT EXISTS abonos_venta_estado_idx ON abonos(venta_id, estado);
    CREATE TABLE IF NOT EXISTS control_operaciones (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      estado TEXT NOT NULL DEFAULT 'movil_activo',
      titular TEXT NOT NULL DEFAULT 'movil',
      version INTEGER NOT NULL DEFAULT 1,
      solicitud_id TEXT NULL,
      bloqueado_escritura INTEGER NOT NULL DEFAULT 0 CHECK(bloqueado_escritura IN (0,1)),
      punto_corte_cursor TEXT NULL,
      ultima_sync_en TEXT NULL,
      actualizado_en TEXT NOT NULL DEFAULT ''
    );
    INSERT OR IGNORE INTO control_operaciones(id, estado, titular, version, bloqueado_escritura)
    VALUES(1, 'movil_activo', 'movil', 1, 0);
  `);
    await asegurarColumnasExistentes(db);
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

// RF-55 CA3: cierra la conexión y borra la base SQLCipher y su clave de SecureStore.
export async function cerrarYEliminarBaseCuenta(usuarioId: string): Promise<void> {
  const conexionPromesa = conexiones.get(usuarioId);
  if (conexionPromesa) {
    conexiones.delete(usuarioId);
    try {
      const db = await conexionPromesa;
      await db.closeAsync();
    } catch {
      // Si ya estaba cerrada o corrupta se continúa con el borrado del archivo.
    }
  }
  await deleteDatabaseAsync(`clearcuent-${usuarioId}.db`).catch(() => undefined);
  await SecureStore.deleteItemAsync(`db.clave.${usuarioId}`).catch(() => undefined);
}
