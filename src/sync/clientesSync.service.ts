import { z } from 'zod';

import { aplicarClienteServidor } from '@/db/clientes.repository';
import { conTransaccionLocal, obtenerBaseDatosLocal } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';

const clienteServidorSchema = z.object({
  id: z.string().uuid(), usuario_id: z.string().uuid(), nombre: z.string(), telefono: z.string(),
  direccion: z.string().nullable(), notas: z.string().nullable(), recordatorios_activos: z.boolean(),
  creado_en: z.string(), actualizado_en: z.string(),
}).strict();

const resultadoSchema = z.object({
  id_operacion: z.string().uuid(), resultado: z.enum(['aceptada', 'duplicada', 'rechazada', 'reintentar']),
  resultado_original: z.enum(['aceptada', 'rechazada']).nullable(), codigo: z.string().nullable(), motivo: z.string().nullable(),
  registros: z.object({ cliente: clienteServidorSchema }).nullable(),
}).passthrough();

const pushSchema = z.object({ resultados: z.array(resultadoSchema) }).strict();
const cambiosSchema = z.object({
  version_contrato: z.literal(1), cambios: z.object({ clientes: z.array(clienteServidorSchema) }).passthrough(),
  siguiente_cursor: z.string().min(1), hay_mas: z.boolean(),
}).strict();

type ColaFila = { orden_local: number; id_operacion: string; tipo: string; entidad_id: string; datos: string; creado_en: string };

export type ResultadoSincronizacionClientes = {
  envio: 'sinPendientes' | 'procesado';
  descarga: 'completa' | 'fallida';
};

export async function sincronizarClientes(): Promise<ResultadoSincronizacionClientes | void> {
  const db = await obtenerBaseDatosLocal();
  const estado = await db.getFirstAsync<{ dispositivo_id: string; siguiente_cursor: string | null }>('SELECT dispositivo_id,siguiente_cursor FROM estado_sync WHERE id=1');
  if (!estado) throw new Error('estado_sync_no_disponible');
  const clienteApi = crearClienteAutenticado();
  const cola = await db.getAllAsync<ColaFila>(
    `SELECT orden_local,id_operacion,tipo,entidad_id,datos,creado_en FROM cola_operaciones
     WHERE estado='pendiente' AND tipo='cliente.crear' ORDER BY orden_local ASC LIMIT 100`,
  );
  if (cola.length > 0) {
    const respuesta = await clienteApi.post('/api/v1/sync/push', {
      version_contrato: 1, dispositivo_id: estado.dispositivo_id,
      operaciones: cola.map((operacion) => ({
        id_operacion: operacion.id_operacion, tipo: operacion.tipo, entidad_id: operacion.entidad_id,
        creado_en: operacion.creado_en, datos: JSON.parse(operacion.datos) as unknown,
      })),
    }, { reintentoSesionAutorizado: true });
    const datos = pushSchema.parse(respuesta.data);
    for (const resultado of datos.resultados) {
      if ((resultado.resultado === 'aceptada' || (resultado.resultado === 'duplicada' && resultado.resultado_original === 'aceptada')) && resultado.registros) {
        // RF-48/RNF-06: misma conexión con `PRAGMA key`, serializada contra otras escrituras.
        await conTransaccionLocal(async (db) => {
          const cliente = resultado.registros?.cliente;
          if (!cliente) return;
          await db.runAsync(
            `UPDATE clientes SET nombre=?,telefono=?,direccion=?,notas=?,recordatorios_activos=?,creado_en=?,actualizado_en=?,estado_sync='sincronizado' WHERE id=?`,
            cliente.nombre, cliente.telefono, cliente.direccion, cliente.notas, cliente.recordatorios_activos ? 1 : 0,
            cliente.creado_en, cliente.actualizado_en, cliente.id,
          );
          await db.runAsync('DELETE FROM cola_operaciones WHERE id_operacion=?', resultado.id_operacion);
        });
      } else if (resultado.resultado === 'rechazada' || resultado.resultado_original === 'rechazada') {
        await db.runAsync(
          `UPDATE cola_operaciones SET estado='error',codigo_error=?,motivo_error=? WHERE id_operacion=?`,
          resultado.codigo, resultado.motivo, resultado.id_operacion,
        );
        await db.runAsync(`UPDATE clientes SET estado_sync='error' WHERE id=(SELECT entidad_id FROM cola_operaciones WHERE id_operacion=?)`, resultado.id_operacion);
      }
    }
  }

  try {
    let cursor = estado.siguiente_cursor;
    let hayMas = true;
    while (hayMas) {
      const respuesta = await clienteApi.get('/api/v1/sync/cambios', {
        params: { version_contrato: 1, limite: 500, ...(cursor ? { desde: cursor } : {}) },
      });
      const datos = cambiosSchema.parse(respuesta.data);
      for (const cliente of datos.cambios.clientes) await aplicarClienteServidor(cliente);
      cursor = datos.siguiente_cursor;
      hayMas = datos.hay_mas;
    }
    await db.runAsync('UPDATE estado_sync SET siguiente_cursor=?,ultima_sincronizacion=? WHERE id=1', cursor, new Date().toISOString());
    return { envio: cola.length > 0 ? 'procesado' : 'sinPendientes', descarga: 'completa' };
  } catch {
    // RF-49: un push ya confirmado no vuelve a pendiente porque falle el pull posterior.
    return { envio: cola.length > 0 ? 'procesado' : 'sinPendientes', descarga: 'fallida' };
  }
}
