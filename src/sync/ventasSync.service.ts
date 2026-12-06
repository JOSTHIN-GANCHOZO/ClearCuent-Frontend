import { randomUUID } from 'expo-crypto';
import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { aplicarClienteServidor } from '@/db/clientes.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';

const fila = z.object({ id: z.string().uuid(), usuario_id: z.string().uuid(), creado_en: z.string(), actualizado_en: z.string() }).passthrough();
const registros = z.object({ venta: fila, items: z.array(fila).default([]), cuotas: z.array(fila), abonos: z.array(fila).default([]), abono: fila.optional(), abonos_cuotas: z.array(fila) });
const resultado = z.object({ id_operacion: z.string().uuid(), resultado: z.enum(['aceptada','duplicada','rechazada','reintentar']), resultado_original: z.enum(['aceptada','rechazada']).nullable(), codigo: z.string().nullable(), motivo: z.string().nullable(), registros: registros.nullable(), diferencias: z.array(z.object({ entidad: z.string(), entidad_id: z.string().uuid(), campos: z.array(z.object({ campo: z.string(), valor_local: z.union([z.string(),z.number(),z.boolean(),z.null()]), valor_servidor: z.union([z.string(),z.number(),z.boolean(),z.null()]) })) })) }).passthrough();
const clienteCambio = z.object({ id: z.string().uuid(), usuario_id: z.string().uuid(), nombre: z.string(), telefono: z.string(), direccion: z.string().nullable(), notas: z.string().nullable(), recordatorios_activos: z.boolean(), creado_en: z.string(), actualizado_en: z.string() }).strict();
const cambios = z.object({ version_contrato: z.literal(1), cambios: z.object({ clientes: z.array(clienteCambio).default([]), ventas: z.array(fila), items: z.array(fila), cuotas: z.array(fila), abonos: z.array(fila), abonos_cuotas: z.array(fila) }).passthrough(), siguiente_cursor: z.string(), hay_mas: z.boolean() });
type Objeto = Record<string, unknown>;
type Cola = { id_operacion: string; tipo: string; entidad_id: string; datos: string; creado_en: string };

const mapaTabla: Record<string, string> = { ventas: 'ventas', items: 'venta_items', cuotas: 'cuotas', abonos: 'abonos', abonos_cuotas: 'abonos_cuotas' };
async function aplicarFila(db: Awaited<ReturnType<typeof obtenerBaseDatosLocal>>, tabla: string, dato: Objeto, usuarioId: string) {
  if (dato.usuario_id !== usuarioId) throw new Error('registro_ajeno');
  const columnas = Object.keys(dato).filter((columna) => columna !== 'estado_sync');
  const valores = columnas.map((columna) => typeof dato[columna] === 'boolean' ? (dato[columna] ? 1 : 0) : dato[columna] as string | number | null);
  const actualizaciones = columnas.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(',');
  // RF-49: la distribución de un abono se crea en el móvil con un UUID local y el
  // servidor devuelve otro UUID para la misma pareja (abono, cuota). Se concilia por
  // esa clave natural para no romper la sincronización con un choque de unicidad.
  const conflicto = tabla === 'abonos_cuotas' ? '(abono_id,cuota_id)' : '(id)';
  const actualizar = actualizaciones ? `${actualizaciones},estado_sync='sincronizado'` : "estado_sync='sincronizado'";
  await db.runAsync(`INSERT INTO ${tabla}(${columnas.join(',')},estado_sync) VALUES(${columnas.map(() => '?').join(',')},'sincronizado') ON CONFLICT${conflicto} DO UPDATE SET ${actualizar}`, ...valores);
}

export async function sincronizarVentas(): Promise<void> {
  const db = await obtenerBaseDatosLocal(); const usuarioId = await obtenerUsuarioIdActivo();
  const estado = await db.getFirstAsync<{ dispositivo_id: string; siguiente_cursor: string | null }>('SELECT dispositivo_id,siguiente_cursor FROM estado_sync WHERE id=1');
  if (!estado) throw new Error('estado_sync_no_disponible');
  const api = crearClienteAutenticado();
  const cola = await db.getAllAsync<Cola>(`SELECT id_operacion,tipo,entidad_id,datos,creado_en FROM cola_operaciones WHERE estado='pendiente' AND tipo IN ('venta.crear','abono.crear') ORDER BY orden_local LIMIT 100`);
  if (cola.length) {
    const respuesta = await api.post('/api/v1/sync/push', { version_contrato: 1, dispositivo_id: estado.dispositivo_id, operaciones: cola.map((o) => ({ ...o, datos: JSON.parse(o.datos) as unknown })) }, { reintentoSesionAutorizado: true });
    const resultados = z.object({ resultados: z.array(resultado) }).parse(respuesta.data).resultados;
    for (const item of resultados) {
      const aceptada = item.resultado === 'aceptada' || (item.resultado === 'duplicada' && item.resultado_original === 'aceptada');
      if (aceptada && item.registros) await conTransaccionLocal(async (tx) => {
        await aplicarFila(tx, 'ventas', item.registros!.venta, usuarioId);
        for (const [clave, tabla] of Object.entries(mapaTabla).filter(([clave]) => clave !== 'ventas')) for (const registro of item.registros![clave as 'items'|'cuotas'|'abonos'|'abonos_cuotas']) await aplicarFila(tx, tabla, registro, usuarioId);
        if (item.registros!.abono) await aplicarFila(tx, 'abonos', item.registros!.abono, usuarioId);
        for (const diferencia of item.diferencias) await tx.runAsync(`INSERT INTO diferencias_sync(id,id_operacion,entidad,entidad_id,campos,creado_en,estado) VALUES(?,?,?,?,?,?,'pendiente_revision')`, randomUUID(), item.id_operacion, diferencia.entidad, diferencia.entidad_id, JSON.stringify(diferencia.campos), new Date().toISOString());
        await tx.runAsync('DELETE FROM cola_operaciones WHERE id_operacion=?', item.id_operacion);
      });
      else if (item.resultado === 'rechazada' || item.resultado_original === 'rechazada') await conTransaccionLocal(async (tx) => { const operacion=cola.find(({id_operacion})=>id_operacion===item.id_operacion); await tx.runAsync(`UPDATE cola_operaciones SET estado='error',codigo_error=?,motivo_error=? WHERE id_operacion=?`, item.codigo, item.motivo, item.id_operacion); if(operacion) await tx.runAsync(`UPDATE ${operacion.tipo==='abono.crear'?'abonos':'ventas'} SET estado_sync='error' WHERE id=?`,operacion.entidad_id); });
    }
  }
  let cursor = estado.siguiente_cursor; let hayMas = true;
  while (hayMas) {
    const respuesta = await api.get('/api/v1/sync/cambios', { params: { version_contrato: 1, limite: 500, ...(cursor ? { desde: cursor } : {}) } });
    const pagina = cambios.parse(respuesta.data);
    for (const cliente of pagina.cambios.clientes) await aplicarClienteServidor(cliente);
    await conTransaccionLocal(async (tx) => { for (const [clave, tabla] of Object.entries(mapaTabla)) for (const registro of pagina.cambios[clave as keyof typeof pagina.cambios] as Objeto[]) await aplicarFila(tx, tabla, registro, usuarioId); });
    cursor = pagina.siguiente_cursor; hayMas = pagina.hay_mas;
  }
  await db.runAsync('UPDATE estado_sync SET siguiente_cursor=?,ultima_sincronizacion=? WHERE id=1', cursor, new Date().toISOString());
}
