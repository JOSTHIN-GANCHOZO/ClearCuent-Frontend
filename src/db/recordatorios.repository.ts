import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

export const PLANTILLA_RECORDATORIO_DEFECTO =
  '*{negocio}*\n*Recordatorio de pago*\n\nHola *{cliente}*, te recordamos tu cuota #{cuota}:\n\n• *Monto:* {saldo}\n• *Vencimiento:* {fecha}\n\n*Cuentas para transferir:*\n{cuentas}\n\n¡Muchas gracias!';

export type ConfiguracionRecordatorios = {
  id: string | null;
  diasAntes: number;
  avisoDiaVencimiento: boolean;
  frecuenciaMora: number;
  maxRecordatorios: number;
  horaEnvio: string;
  plantillaMensaje: string;
};

export type ConfigRecordatoriosServidor = {
  id: string;
  usuario_id: string;
  dias_antes: number;
  aviso_dia_vencimiento: boolean;
  frecuencia_mora: number;
  max_recordatorios: number;
  hora_envio: string;
  plantilla_mensaje: string;
  creado_en: string;
  actualizado_en: string;
};

export type RecordatorioServidor = {
  id: string;
  usuario_id: string;
  cuota_id: string;
  fecha_envio: string;
  canal: 'push' | 'whatsapp';
  estado: 'pendiente' | 'enviado' | 'iniciado' | 'cancelado';
  creado_en: string;
  actualizado_en: string;
};

export const CONFIG_RECORDATORIOS_DEFECTO: ConfiguracionRecordatorios = {
  id: null,
  diasAntes: 3,
  avisoDiaVencimiento: true,
  frecuenciaMora: 3,
  maxRecordatorios: 5,
  horaEnvio: '09:00',
  plantillaMensaje: PLANTILLA_RECORDATORIO_DEFECTO,
};

type FilaConfig = {
  id: string;
  dias_antes: number;
  aviso_dia_vencimiento: number;
  frecuencia_mora: number;
  max_recordatorios: number;
  hora_envio: string;
  plantilla_mensaje: string;
};

// RF-40 CA3: lectura local offline con valores por defecto si aún no se ha configurado.
export async function obtenerConfigRecordatoriosLocal(): Promise<ConfiguracionRecordatorios> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<FilaConfig>(
    `SELECT id, dias_antes, aviso_dia_vencimiento, frecuencia_mora, max_recordatorios, hora_envio, plantilla_mensaje
     FROM config_recordatorios
     WHERE usuario_id = ?`,
    usuarioId,
  );
  if (!fila) return CONFIG_RECORDATORIOS_DEFECTO;
  return {
    id: fila.id,
    diasAntes: Number(fila.dias_antes),
    avisoDiaVencimiento: fila.aviso_dia_vencimiento === 1,
    frecuenciaMora: Number(fila.frecuencia_mora),
    maxRecordatorios: Number(fila.max_recordatorios),
    horaEnvio: fila.hora_envio.slice(0, 5),
    plantillaMensaje: fila.plantilla_mensaje,
  };
}

export async function guardarConfigRecordatoriosLocal(
  config: ConfigRecordatoriosServidor,
): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  if (config.usuario_id !== usuarioId) throw new Error('registro_ajeno');
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO config_recordatorios(
         id, usuario_id, dias_antes, aviso_dia_vencimiento, frecuencia_mora,
         max_recordatorios, hora_envio, plantilla_mensaje, creado_en, actualizado_en
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(usuario_id) DO UPDATE SET
         id = excluded.id,
         dias_antes = excluded.dias_antes,
         aviso_dia_vencimiento = excluded.aviso_dia_vencimiento,
         frecuencia_mora = excluded.frecuencia_mora,
         max_recordatorios = excluded.max_recordatorios,
         hora_envio = excluded.hora_envio,
         plantilla_mensaje = excluded.plantilla_mensaje,
         actualizado_en = excluded.actualizado_en`,
      config.id,
      config.usuario_id,
      config.dias_antes,
      config.aviso_dia_vencimiento ? 1 : 0,
      config.frecuencia_mora,
      config.max_recordatorios,
      config.hora_envio.slice(0, 5),
      config.plantilla_mensaje,
      config.creado_en,
      config.actualizado_en,
    );
  });
}

export async function aplicarCambiosRecordatorios(
  db: Awaited<ReturnType<typeof obtenerBaseDatosLocal>>,
  usuarioId: string,
  configuraciones: ConfigRecordatoriosServidor[],
  recordatorios: RecordatorioServidor[],
): Promise<void> {
  for (const config of configuraciones) {
    if (config.usuario_id !== usuarioId) throw new Error('registro_ajeno');
    await db.runAsync(
      `INSERT INTO config_recordatorios(
         id, usuario_id, dias_antes, aviso_dia_vencimiento, frecuencia_mora,
         max_recordatorios, hora_envio, plantilla_mensaje, creado_en, actualizado_en
       ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(usuario_id) DO UPDATE SET
         id = excluded.id,
         dias_antes = excluded.dias_antes,
         aviso_dia_vencimiento = excluded.aviso_dia_vencimiento,
         frecuencia_mora = excluded.frecuencia_mora,
         max_recordatorios = excluded.max_recordatorios,
         hora_envio = excluded.hora_envio,
         plantilla_mensaje = excluded.plantilla_mensaje,
         actualizado_en = excluded.actualizado_en`,
      config.id,
      config.usuario_id,
      config.dias_antes,
      config.aviso_dia_vencimiento ? 1 : 0,
      config.frecuencia_mora,
      config.max_recordatorios,
      config.hora_envio.slice(0, 5),
      config.plantilla_mensaje,
      config.creado_en,
      config.actualizado_en,
    );
  }

  for (const rec of recordatorios) {
    if (rec.usuario_id !== usuarioId) throw new Error('registro_ajeno');
    await db.runAsync(
      `INSERT INTO recordatorios(id, usuario_id, cuota_id, fecha_envio, canal, estado, creado_en, actualizado_en)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         fecha_envio = excluded.fecha_envio,
         canal = excluded.canal,
         estado = excluded.estado,
         actualizado_en = excluded.actualizado_en`,
      rec.id,
      rec.usuario_id,
      rec.cuota_id,
      rec.fecha_envio,
      rec.canal,
      rec.estado,
      rec.creado_en,
      rec.actualizado_en,
    );
  }
}

export type RecordatorioItem = {
  id: string;
  cuotaId: string;
  fechaEnvio: string;
  canal: 'push' | 'whatsapp';
  estado: 'pendiente' | 'enviado' | 'iniciado' | 'cancelado';
};

export type RecordatorioHistorialDetalle = RecordatorioItem & {
  ventaId: string;
  clienteNombre: string;
  numeroCuota: number;
  fechaVencimiento: string;
};

// RF-43 CA1-CA2: historial global cronológico de recordatorios en el dispositivo.
export async function listarHistorialRecordatoriosLocal(): Promise<
  RecordatorioHistorialDetalle[]
> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<{
    id: string;
    cuota_id: string;
    venta_id: string;
    cliente_nombre: string | null;
    numero: number;
    fecha_vencimiento: string;
    fecha_envio: string;
    canal: 'push' | 'whatsapp';
    estado: 'pendiente' | 'enviado' | 'iniciado' | 'cancelado';
  }>(
    `SELECT r.id, r.cuota_id, q.venta_id, c.nombre AS cliente_nombre,
       q.numero, q.fecha_vencimiento, r.fecha_envio, r.canal, r.estado
     FROM recordatorios r
     JOIN cuotas q ON q.id = r.cuota_id AND q.usuario_id = r.usuario_id
     JOIN ventas v ON v.id = q.venta_id AND v.usuario_id = q.usuario_id
     LEFT JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
     WHERE r.usuario_id = ?
     ORDER BY r.fecha_envio DESC
     LIMIT 100`,
    usuarioId,
  );
  return filas.map((f) => ({
    id: f.id,
    cuotaId: f.cuota_id,
    ventaId: f.venta_id,
    clienteNombre: f.cliente_nombre ?? 'Cliente',
    numeroCuota: Number(f.numero),
    fechaVencimiento: f.fecha_vencimiento,
    fechaEnvio: f.fecha_envio,
    canal: f.canal,
    estado: f.estado,
  }));
}

export type DatosCuotaRecordatorio = {
  cuotaId: string;
  ventaId: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteTelefono: string | null;
  numeroCuota: number;
  fechaVencimiento: string;
  saldoCuota: number;
};

export async function guardarRecordatorioLocal(rec: RecordatorioServidor): Promise<void> {
  const usuarioId = await obtenerUsuarioIdActivo();
  if (rec.usuario_id !== usuarioId) throw new Error('registro_ajeno');
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO recordatorios(id, usuario_id, cuota_id, fecha_envio, canal, estado, creado_en, actualizado_en)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         fecha_envio = excluded.fecha_envio,
         canal = excluded.canal,
         estado = excluded.estado,
         actualizado_en = excluded.actualizado_en`,
      rec.id,
      rec.usuario_id,
      rec.cuota_id,
      rec.fecha_envio,
      rec.canal,
      rec.estado,
      rec.creado_en,
      rec.actualizado_en,
    );
  });
}

// RF-43 CA1-CA2: historial cronológico local de recordatorios de una cuota.
export async function listarRecordatoriosPorCuotaLocal(
  cuotaId: string,
): Promise<RecordatorioItem[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<{
    id: string;
    cuota_id: string;
    fecha_envio: string;
    canal: 'push' | 'whatsapp';
    estado: 'pendiente' | 'enviado' | 'iniciado' | 'cancelado';
  }>(
    `SELECT id, cuota_id, fecha_envio, canal, estado
     FROM recordatorios
     WHERE usuario_id = ? AND cuota_id = ?
     ORDER BY fecha_envio DESC`,
    usuarioId,
    cuotaId,
  );
  return filas.map((f) => ({
    id: f.id,
    cuotaId: f.cuota_id,
    fechaEnvio: f.fecha_envio,
    canal: f.canal,
    estado: f.estado,
  }));
}

// RF-42 CA1/CA4: datos del cliente y la cuota para construir el mensaje de WhatsApp.
export async function obtenerDatosCuotaParaRecordatorio(
  cuotaId: string,
): Promise<DatosCuotaRecordatorio | null> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<{
    cuota_id: string;
    venta_id: string;
    cliente_id: string | null;
    cliente_nombre: string | null;
    cliente_telefono: string | null;
    numero: number;
    fecha_vencimiento: string;
    monto: number;
    monto_pagado: number;
  }>(
    `SELECT q.id AS cuota_id, q.venta_id, v.cliente_id,
       c.nombre AS cliente_nombre, c.telefono AS cliente_telefono,
       q.numero, q.fecha_vencimiento, q.monto, q.monto_pagado
     FROM cuotas q
     JOIN ventas v ON v.id = q.venta_id AND v.usuario_id = q.usuario_id
     LEFT JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
     WHERE q.id = ? AND q.usuario_id = ?`,
    cuotaId,
    usuarioId,
  );
  if (!fila) return null;
  return {
    cuotaId: fila.cuota_id,
    ventaId: fila.venta_id,
    clienteId: fila.cliente_id,
    clienteNombre: fila.cliente_nombre ?? 'Cliente',
    clienteTelefono: fila.cliente_telefono,
    numeroCuota: Number(fila.numero),
    fechaVencimiento: fila.fecha_vencimiento,
    saldoCuota: Math.max(0, Number(fila.monto) - Number(fila.monto_pagado)),
  };
}
