import { randomUUID } from 'expo-crypto';
import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import {
  anularEgresoSchema,
  egresoSchema,
  type EgresoFormulario,
  type TipoEgreso,
} from '@/features/egresos/schemas/egreso.schema';
import { exigirRegistroOfflinePermitido } from '@/sync/estadoOffline.service';

export type EgresoItem = {
  id: string;
  tipo: TipoEgreso;
  concepto: string;
  monto: number;
  fecha: string;
  estado: 'vigente' | 'anulado';
  motivoAnulacion: string | null;
  creadoEn: string;
  actualizadoEn: string;
  estadoSync: 'pendiente' | 'sincronizado' | 'error';
};

export type FiltrosEgresos = {
  tipo?: 'todos' | TipoEgreso;
  desde?: string;
  hasta?: string;
};

export type EgresoServidor = {
  id: string;
  usuario_id: string;
  tipo: TipoEgreso;
  concepto: string;
  monto: number;
  fecha: string;
  estado: 'vigente' | 'anulado';
  motivo_anulacion: string | null;
  creado_en: string;
  actualizado_en: string;
};

type FilaEgreso = {
  id: string;
  tipo: TipoEgreso;
  concepto: string;
  monto: number;
  fecha: string;
  estado: 'vigente' | 'anulado';
  motivo_anulacion: string | null;
  creado_en: string;
  actualizado_en: string;
  estado_sync: 'pendiente' | 'sincronizado' | 'error';
};

const mapearFila = (fila: FilaEgreso): EgresoItem => ({
  id: fila.id,
  tipo: fila.tipo,
  concepto: fila.concepto,
  monto: Number(fila.monto),
  fecha: fila.fecha,
  estado: fila.estado,
  motivoAnulacion: fila.motivo_anulacion,
  creadoEn: fila.creado_en,
  actualizadoEn: fila.actualizado_en,
  estadoSync: fila.estado_sync,
});

// RF-29 CA1-CA3: listado cronológico con filtros por tipo y rango de fechas;
// el total del periodo excluye egresos anulados (RF-31 CA2).
export async function listarEgresos(
  filtros: FiltrosEgresos = {},
): Promise<{ egresos: EgresoItem[]; totalPeriodo: number }> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();

  const condiciones = ['usuario_id = ?'];
  const parametros: (string | number)[] = [usuarioId];

  if (filtros.tipo && filtros.tipo !== 'todos') {
    condiciones.push('tipo = ?');
    parametros.push(filtros.tipo);
  }
  if (filtros.desde) {
    condiciones.push('fecha >= ?');
    parametros.push(filtros.desde);
  }
  if (filtros.hasta) {
    condiciones.push('fecha <= ?');
    parametros.push(filtros.hasta);
  }

  const where = condiciones.join(' AND ');
  const filas = await db.getAllAsync<FilaEgreso>(
    `SELECT id, tipo, concepto, monto, fecha, estado, motivo_anulacion, creado_en, actualizado_en, estado_sync
     FROM egresos
     WHERE ${where}
     ORDER BY fecha DESC, creado_en DESC`,
    ...parametros,
  );

  const egresos = filas.map(mapearFila);
  const totalPeriodo = egresos
    .filter((item) => item.estado === 'vigente')
    .reduce((suma, item) => suma + item.monto, 0);

  return { egresos, totalPeriodo };
}

export async function obtenerEgreso(id: string): Promise<EgresoItem | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<FilaEgreso>(
    `SELECT id, tipo, concepto, monto, fecha, estado, motivo_anulacion, creado_en, actualizado_en, estado_sync
     FROM egresos
     WHERE id = ? AND usuario_id = ?`,
    id,
    usuarioId,
  );
  return fila ? mapearFila(fila) : null;
}

// RF-28 CA1-CA4: registro atómico local + cola `egreso.crear` offline-first.
export async function crearEgresoLocal(
  datos: EgresoFormulario,
): Promise<{ id: string; idOperacion: string }> {
  await exigirRegistroOfflinePermitido();
  const valido = egresoSchema.parse(datos);
  const usuarioId = await obtenerUsuarioIdActivo();
  const egresoId = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();

  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO egresos(id, usuario_id, tipo, concepto, monto, fecha, estado, motivo_anulacion, creado_en, actualizado_en, estado_sync)
       VALUES(?, ?, ?, ?, ?, ?, 'vigente', NULL, ?, ?, 'pendiente')`,
      egresoId,
      usuarioId,
      valido.tipo,
      valido.concepto,
      valido.monto,
      valido.fecha,
      ahora,
      ahora,
    );
    const operacion = {
      tipo: valido.tipo,
      concepto: valido.concepto,
      monto: valido.monto,
      fecha: valido.fecha,
    };
    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion, tipo, entidad_id, datos, creado_en, estado, usuario_id)
       VALUES(?, 'egreso.crear', ?, ?, ?, 'pendiente', ?)`,
      idOperacion,
      egresoId,
      JSON.stringify(operacion),
      ahora,
      usuarioId,
    );
  });

  return { id: egresoId, idOperacion };
}

// RF-30 CA1-CA2: refleja localmente la edición confirmada por el servidor.
export async function actualizarEgresoDesdeServidor(egreso: EgresoServidor): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  if (egreso.usuario_id !== usuarioId) throw new Error('registro_ajeno');
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO egresos(id, usuario_id, tipo, concepto, monto, fecha, estado, motivo_anulacion, creado_en, actualizado_en, estado_sync)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sincronizado')
       ON CONFLICT(id) DO UPDATE SET
         tipo = excluded.tipo,
         concepto = excluded.concepto,
         monto = excluded.monto,
         fecha = excluded.fecha,
         estado = excluded.estado,
         motivo_anulacion = excluded.motivo_anulacion,
         actualizado_en = excluded.actualizado_en,
         estado_sync = 'sincronizado'`,
      egreso.id,
      egreso.usuario_id,
      egreso.tipo,
      egreso.concepto,
      egreso.monto,
      egreso.fecha,
      egreso.estado,
      egreso.motivo_anulacion,
      egreso.creado_en,
      egreso.actualizado_en,
    );
  });
}

// RF-31 CA1-CA2: anulación offline con motivo obligatorio; conserva el registro y encola `egreso.anular`.
export async function anularEgresoLocal(
  id: string,
  motivo: string,
): Promise<{ idOperacion: string }> {
  const { motivo: motivoValido } = anularEgresoSchema.parse({ motivo });
  const usuarioId = await obtenerUsuarioIdActivo();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();

  await conTransaccionLocal(async (db) => {
    const actual = await db.getFirstAsync<{ estado: string }>(
      `SELECT estado FROM egresos WHERE id = ? AND usuario_id = ?`,
      id,
      usuarioId,
    );
    if (!actual) throw new Error('egreso_no_encontrado');
    if (actual.estado === 'anulado') throw new Error('egreso_ya_anulado');

    await db.runAsync(
      `UPDATE egresos
       SET estado = 'anulado', motivo_anulacion = ?, actualizado_en = ?, estado_sync = 'pendiente'
       WHERE id = ? AND usuario_id = ?`,
      motivoValido,
      ahora,
      id,
      usuarioId,
    );

    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion, tipo, entidad_id, datos, creado_en, estado, usuario_id)
       VALUES(?, 'egreso.anular', ?, ?, ?, 'pendiente', ?)`,
      idOperacion,
      id,
      JSON.stringify({ motivo: motivoValido }),
      ahora,
      usuarioId,
    );
  });

  return { idOperacion };
}
