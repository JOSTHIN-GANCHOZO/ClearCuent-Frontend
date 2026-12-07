import {
  conTransaccionLocal,
  obtenerBaseDatosLocal,
  obtenerUsuarioIdActivo,
} from '@/db/baseDatos';

// RF-06/RF-46: copia local de las cuentas de cobro del comerciante para lectura
// offline (comprobantes y plantillas). La gestión (alta/edición/borrado) exige
// conexión (RN 5.6.7) y la lista completa se refresca desde GET /cuentas-cobro.
export type CuentaCobroLocal = {
  id: string;
  posicion: number;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  titular: string;
  actualizadoEn: string;
};

// Datos que llegan del servidor ya normalizados a camelCase por el servicio.
export type CuentaCobroEntrante = {
  id: string;
  posicion: number;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  titular: string;
};

type CuentaCobroFila = {
  id: string;
  usuario_id: string;
  posicion: number;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  actualizado_en: string;
};

const convertir = (fila: CuentaCobroFila): CuentaCobroLocal => ({
  id: fila.id,
  posicion: fila.posicion,
  banco: fila.banco,
  tipoCuenta: fila.tipo_cuenta,
  numeroCuenta: fila.numero_cuenta,
  titular: fila.titular,
  actualizadoEn: fila.actualizado_en,
});

// RF-06: la copia se aísla por usuario activo; nunca se comparte entre cuentas.
export async function listarCuentasCobroLocal(): Promise<CuentaCobroLocal[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<CuentaCobroFila>(
    'SELECT * FROM cuentas_cobro WHERE usuario_id = ? ORDER BY posicion ASC',
    usuarioId,
  );
  return filas.map(convertir);
}

// Distingue «aún no hay copia descargada» de «lista vacía ya confirmada».
export type EstadoCopiaCuentasCobro =
  | { tipo: 'sinCopia' }
  | { tipo: 'copia'; actualizadoEn: string };

export async function obtenerEstadoCopiaCuentasCobro(): Promise<EstadoCopiaCuentasCobro> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<{ actualizado_en: string }>(
    'SELECT actualizado_en FROM cuentas_cobro_estado WHERE usuario_id = ?',
    usuarioId,
  );
  return fila ? { tipo: 'copia', actualizadoEn: fila.actualizado_en } : { tipo: 'sinCopia' };
}

// RF-06: la lista completa del servidor es autoritativa. Se sustituye la copia
// del usuario activo y se marca el estado en una sola transacción cifrada. Un
// éxito con lista vacía limpia las filas pero deja el estado confirmado.
export async function reemplazarCuentasCobroLocal(
  cuentas: readonly CuentaCobroEntrante[],
  actualizadoEn: string,
): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  await conTransaccionLocal(async (db) => {
    // RF-06/RN 5.5.1: el propietario se confirma dentro de la transacción para no
    // escribir bajo otra cuenta si el contexto cambia entre ambos awaits.
    if ((await obtenerUsuarioIdActivo()) !== usuarioId) throw new Error('cuenta_cambiada');
    await db.runAsync('DELETE FROM cuentas_cobro WHERE usuario_id = ?', usuarioId);
    for (const cuenta of cuentas) {
      await db.runAsync(
        `INSERT INTO cuentas_cobro(id,usuario_id,posicion,banco,tipo_cuenta,numero_cuenta,titular,actualizado_en)
         VALUES(?,?,?,?,?,?,?,?)`,
        cuenta.id,
        usuarioId,
        cuenta.posicion,
        cuenta.banco,
        cuenta.tipoCuenta,
        cuenta.numeroCuenta,
        cuenta.titular,
        actualizadoEn,
      );
    }
    await db.runAsync(
      `INSERT INTO cuentas_cobro_estado(usuario_id,actualizado_en) VALUES(?,?)
       ON CONFLICT(usuario_id) DO UPDATE SET actualizado_en = excluded.actualizado_en`,
      usuarioId,
      actualizadoEn,
    );
  });
}

// RF-06: utilidad para pruebas de cambio de cuenta. No se invoca al cerrar
// sesión: el archivo SQLite ya es independiente por usuario.
export async function limpiarCuentasCobroLocal(): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  await conTransaccionLocal(async (db) => {
    await db.runAsync('DELETE FROM cuentas_cobro WHERE usuario_id = ?', usuarioId);
    await db.runAsync('DELETE FROM cuentas_cobro_estado WHERE usuario_id = ?', usuarioId);
  });
}
