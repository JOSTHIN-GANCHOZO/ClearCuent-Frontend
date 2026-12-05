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

export async function listarClientes(busqueda = ''): Promise<ClienteLocal[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<ClienteFila>(
    `SELECT * FROM clientes WHERE usuario_id = ? AND instr(lower(nombre), lower(?)) > 0
     ORDER BY nombre COLLATE NOCASE ASC, id ASC`, usuarioId, busqueda.trim(),
  );
  return filas.map(convertir);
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
