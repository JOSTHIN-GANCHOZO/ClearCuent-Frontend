import { randomUUID } from 'expo-crypto';

import {
  conTransaccionLocal,
  obtenerBaseDatosLocal,
  obtenerUsuarioIdActivo,
} from '@/db/baseDatos';

export type EstadoSyncCliente = 'pendiente' | 'sincronizado' | 'error';

export type ClienteLocal = {
  id: string;
  usuarioId: string;
  nombre: string;
  telefono: string;
  direccion: string | null;
  notas: string | null;
  recordatoriosActivos: boolean;
  creadoEn: string;
  actualizadoEn: string;
  estadoSync: EstadoSyncCliente;
};

// RF-09/RF-24: resumen calculado para la lista; el saldo usa las ventas a crédito
// no anuladas y los abonos vigentes, igual que la lista de ventas.
export type ClienteResumen = ClienteLocal & {
  saldoPendiente: number;
  ultimaActividad: string | null;
};

type ClienteFilaResumen = ClienteFila & {
  saldo_pendiente: number | null;
  ultima_actividad: string | null;
};

type ClienteFila = {
  id: string; usuario_id: string; nombre: string; telefono: string; direccion: string | null;
  notas: string | null; recordatorios_activos: number; creado_en: string; actualizado_en: string;
  estado_sync: EstadoSyncCliente;
};

export type DatosCliente = { nombre: string; telefono: string; direccion?: string | null; notas?: string | null };

const convertir = (fila: ClienteFila): ClienteLocal => ({
  id: fila.id, usuarioId: fila.usuario_id, nombre: fila.nombre, telefono: fila.telefono,
  direccion: fila.direccion, notas: fila.notas, recordatoriosActivos: fila.recordatorios_activos === 1,
  creadoEn: fila.creado_en, actualizadoEn: fila.actualizado_en, estadoSync: fila.estado_sync,
});

export async function listarClientes(busqueda = ''): Promise<ClienteResumen[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const texto = busqueda.trim();
  const filas = await db.getAllAsync<ClienteFilaResumen>(
    `SELECT clientes.*,
       COALESCE((
         SELECT SUM(MAX(0, v.total - COALESCE((
           SELECT SUM(a.monto) FROM abonos a WHERE a.venta_id = v.id AND a.estado = 'vigente'
         ), 0)))
         FROM ventas v
         WHERE v.cliente_id = clientes.id AND v.modalidad = 'credito' AND v.estado <> 'anulada'
       ), 0) AS saldo_pendiente,
       (SELECT MAX(v.fecha) FROM ventas v WHERE v.cliente_id = clientes.id AND v.estado <> 'anulada') AS ultima_actividad
     FROM clientes
     WHERE usuario_id = ? AND (instr(lower(nombre), lower(?)) > 0 OR instr(telefono, ?) > 0)
     ORDER BY nombre COLLATE NOCASE ASC, id ASC`,
    usuarioId, texto, texto,
  );
  return filas.map((fila) => ({
    ...convertir(fila),
    saldoPendiente: Math.max(0, Number(fila.saldo_pendiente) || 0),
    ultimaActividad: fila.ultima_actividad ?? null,
  }));
}

export type ResumenCliente = {
  saldoPendiente: number;
  ultimaActividad: string | null;
  creditos: number;
};

// RF-09/RF-24: saldo y actividad del cliente para su detalle, con la misma
// regla de ventas a crédito no anuladas y abonos vigentes que la lista.
export async function obtenerResumenCliente(id: string): Promise<ResumenCliente> {
  const db = await obtenerBaseDatosLocal();
  const fila = await db.getFirstAsync<{
    saldo_pendiente: number | null;
    ultima_actividad: string | null;
    creditos: number | null;
  }>(
    `SELECT COALESCE((
       SELECT SUM(MAX(0, v.total - COALESCE((
         SELECT SUM(a.monto) FROM abonos a WHERE a.venta_id = v.id AND a.estado = 'vigente'
       ), 0)))
       FROM ventas v
       WHERE v.cliente_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada'
     ), 0) AS saldo_pendiente,
     (SELECT MAX(v.fecha) FROM ventas v WHERE v.cliente_id = ? AND v.estado <> 'anulada') AS ultima_actividad,
     (SELECT COUNT(*) FROM ventas v WHERE v.cliente_id = ? AND v.modalidad = 'credito' AND v.estado <> 'anulada') AS creditos`,
    id, id, id,
  );
  return {
    saldoPendiente: Math.max(0, Number(fila?.saldo_pendiente) || 0),
    ultimaActividad: fila?.ultima_actividad ?? null,
    creditos: Math.max(0, Number(fila?.creditos) || 0),
  };
}

export async function obtenerCliente(id: string): Promise<ClienteLocal | null> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<ClienteFila>('SELECT * FROM clientes WHERE id = ? AND usuario_id = ?', id, usuarioId);
  return fila ? convertir(fila) : null;
}

export async function buscarClientePorTelefono(telefono: string): Promise<ClienteLocal | null> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const fila = await db.getFirstAsync<ClienteFila>(
    'SELECT * FROM clientes WHERE usuario_id = ? AND telefono = ? ORDER BY creado_en ASC LIMIT 1', usuarioId, telefono,
  );
  return fila ? convertir(fila) : null;
}

// RF-09 CA4/RF-48: cliente y operación de cola se guardan en una sola transacción.
export async function crearClienteLocal(datos: DatosCliente): Promise<ClienteLocal> {
  const usuarioId = await obtenerUsuarioIdActivo();
  const id = randomUUID();
  const idOperacion = randomUUID();
  const ahora = new Date().toISOString();
  // RF-09 CA4/RNF-06: la transacción usa la conexión ya desbloqueada y se
  // serializa para no anidar `BEGIN` con otra escritura en curso.
  await conTransaccionLocal(async (db) => {
    await db.runAsync(
      `INSERT INTO clientes(id,usuario_id,nombre,telefono,direccion,notas,recordatorios_activos,creado_en,actualizado_en,estado_sync)
       VALUES(?,?,?,?,?,?,1,?,?, 'pendiente')`,
      id, usuarioId, datos.nombre, datos.telefono, datos.direccion ?? null, datos.notas ?? null, ahora, ahora,
    );
    await db.runAsync(
      `INSERT INTO cola_operaciones(id_operacion,tipo,entidad_id,datos,creado_en,estado)
       VALUES(?,?,?,?,?,'pendiente')`,
      idOperacion, 'cliente.crear', id, JSON.stringify(datos), ahora,
    );
  });
  const cliente = await obtenerCliente(id);
  if (!cliente) throw new Error('cliente_no_persistido');
  return cliente;
}

export async function aplicarClienteServidor(cliente: {
  id: string; usuario_id: string; nombre: string; telefono: string; direccion: string | null; notas: string | null;
  recordatorios_activos: boolean; creado_en: string; actualizado_en: string;
}): Promise<void> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  if (cliente.usuario_id !== usuarioId) throw new Error('cliente_ajeno');
  await db.runAsync(
    `INSERT INTO clientes(id,usuario_id,nombre,telefono,direccion,notas,recordatorios_activos,creado_en,actualizado_en,estado_sync)
     VALUES(?,?,?,?,?,?,?,?,?,'sincronizado')
     ON CONFLICT(id) DO UPDATE SET nombre=excluded.nombre,telefono=excluded.telefono,direccion=excluded.direccion,
       notas=excluded.notas,recordatorios_activos=excluded.recordatorios_activos,creado_en=excluded.creado_en,
       actualizado_en=excluded.actualizado_en,estado_sync='sincronizado'`,
    cliente.id, cliente.usuario_id, cliente.nombre, cliente.telefono, cliente.direccion, cliente.notas,
    cliente.recordatorios_activos ? 1 : 0, cliente.creado_en, cliente.actualizado_en,
  );
}
