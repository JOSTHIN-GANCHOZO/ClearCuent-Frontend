import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { clasificarErrorSync } from '@/sync/erroresSync';
import { validarOperacionLocal, validarSobreOperacion } from '@/sync/esquemasOperacion';
import { sincronizarVentas } from '@/sync/ventasSync.service';

const clienteServidorSchema = z.object({
  id: z.string().uuid(), usuario_id: z.string().uuid(), nombre: z.string(), telefono: z.string(),
  direccion: z.string().nullable(), notas: z.string().nullable(), recordatorios_activos: z.boolean(),
  limite_credito: z.number().int().min(0).nullable().optional(),
  creado_en: z.string(), actualizado_en: z.string(),
}).strict();

const resultadoSchema = z.object({
  id_operacion: z.string().uuid(), resultado: z.enum(['aceptada', 'duplicada', 'rechazada', 'reintentar']),
  resultado_original: z.enum(['aceptada', 'rechazada']).nullable(), codigo: z.string().nullable(), motivo: z.string().nullable(),
  registros: z.object({ cliente: clienteServidorSchema }).nullable(),
}).passthrough();

const pushSchema = z.object({ resultados: z.array(resultadoSchema) }).strict();
type ColaFila = { orden_local: number; id_operacion: string; tipo: string; entidad_id: string; datos: string; creado_en: string; intentos: number };

export type ResultadoSincronizacionClientes = {
  envio: 'sinPendientes' | 'procesado';
  descarga: 'completa' | 'fallida';
};

export async function sincronizarClientes(): Promise<ResultadoSincronizacionClientes | void> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId =
    typeof obtenerUsuarioIdActivo === 'function'
      ? await obtenerUsuarioIdActivo().catch(() => null)
      : null;
  const estado = await db.getFirstAsync<{ dispositivo_id: string; siguiente_cursor: string | null }>('SELECT dispositivo_id,siguiente_cursor FROM estado_sync WHERE id=1');
  if (!estado) throw new Error('estado_sync_no_disponible');
  const clienteApi = crearClienteAutenticado();
  const cola = usuarioId
    ? await db.getAllAsync<ColaFila>(
        `SELECT orden_local,id_operacion,tipo,entidad_id,datos,creado_en,intentos FROM cola_operaciones
         WHERE estado='pendiente' AND tipo='cliente.crear'
           AND (usuario_id = ? OR (usuario_id IS NULL AND EXISTS (SELECT 1 FROM clientes cl WHERE cl.id = entidad_id AND cl.usuario_id = ?)))
         ORDER BY orden_local ASC LIMIT 100`,
        usuarioId,
        usuarioId,
      )
    : await db.getAllAsync<ColaFila>(
        `SELECT orden_local,id_operacion,tipo,entidad_id,datos,creado_en,intentos FROM cola_operaciones
         WHERE estado='pendiente' AND tipo='cliente.crear' ORDER BY orden_local ASC LIMIT 100`,
      );

  // RF-48: validación local del alta de cliente. Una operación inválida no entra en el
  // lote: se marca en error y se continúa con las demás sin reescribir sus datos.
  const validas: { operacion: ColaFila; datosParseados: unknown }[] = [];
  const invalidas: { operacion: ColaFila; motivo: string }[] = [];
  for (const operacion of cola) {
    const sobre = validarSobreOperacion(operacion);
    if (!sobre.valida) {
      invalidas.push({ operacion, motivo: sobre.motivo });
      continue;
    }
    let datosParseados: unknown;
    try {
      datosParseados = JSON.parse(operacion.datos) as unknown;
    } catch {
      invalidas.push({ operacion, motivo: 'json_invalido' });
      continue;
    }
    const validacion = validarOperacionLocal(operacion.tipo, datosParseados);
    if (validacion.valida) validas.push({ operacion, datosParseados });
    else invalidas.push({ operacion, motivo: validacion.motivo });
  }
  if (invalidas.length > 0) {
    await conTransaccionLocal(async (tx) => {
      for (const { operacion, motivo } of invalidas) {
        await tx.runAsync(
          `UPDATE cola_operaciones SET estado='error',codigo_error='operacion_invalida',motivo_error=? WHERE id_operacion=?`,
          motivo, operacion.id_operacion,
        );
        await tx.runAsync(`UPDATE clientes SET estado_sync='error' WHERE id=?`, operacion.entidad_id);
      }
    });
  }

  if (validas.length > 0) {
    const filaControl = await db.getFirstAsync<{ estado: string }>(
      'SELECT estado FROM control_operaciones WHERE id = 1',
    );
    const respuesta = await clienteApi.post('/api/v1/sync/push', {
      version_contrato: 1,
      dispositivo_id: estado.dispositivo_id,
      ...(filaControl?.estado === 'cesion_en_curso' ? { pre_corte_cesion: true } : {}),
      operaciones: validas.map(({ operacion, datosParseados }) => ({
        id_operacion: operacion.id_operacion, tipo: operacion.tipo, entidad_id: operacion.entidad_id,
        creado_en: operacion.creado_en, datos: datosParseados,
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
            `UPDATE clientes SET nombre=?,telefono=?,direccion=?,notas=?,recordatorios_activos=?,limite_credito=?,creado_en=?,actualizado_en=?,estado_sync='sincronizado' WHERE id=?`,
            cliente.nombre, cliente.telefono, cliente.direccion, cliente.notas, cliente.recordatorios_activos ? 1 : 0,
            cliente.limite_credito ?? null, cliente.creado_en, cliente.actualizado_en, cliente.id,
          );
          await db.runAsync('DELETE FROM cola_operaciones WHERE id_operacion=?', resultado.id_operacion);
        });
      } else if (resultado.resultado === 'rechazada' || resultado.resultado_original === 'rechazada') {
        await db.runAsync(
          `UPDATE cola_operaciones SET estado='error',codigo_error=?,motivo_error=?,intentos=COALESCE(intentos,0)+1 WHERE id_operacion=?`,
          resultado.codigo, resultado.motivo, resultado.id_operacion,
        );
        await db.runAsync(`UPDATE clientes SET estado_sync='error' WHERE id=(SELECT entidad_id FROM cola_operaciones WHERE id_operacion=?)`, resultado.id_operacion);
      }
    }
  }

  try {
    // RF-49: clientes y ventas comparten un solo cursor. La descarga comercial
    // aplica todas las colecciones antes de confirmar ese cursor.
    await sincronizarVentas();
    return { envio: validas.length > 0 ? 'procesado' : 'sinPendientes', descarga: 'completa' };
  } catch (error) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[sync] Error en sincronizarVentas (descarga/push):', error);
    }
    // RF-49: un push ya confirmado no vuelve a pendiente porque falle el pull posterior.
    // Los fallos de transporte, límite o sesión se propagan para que el coordinador los
    // clasifique y no se confundan con una descarga incompleta cualquiera.
    const clase = clasificarErrorSync(error).clase;
    // RF-05/RF-49: una fila de otro usuario es una violación de aislamiento, no una
    // descarga incompleta; no se debe silenciar como «parcial».
    if (error instanceof Error && /ajeno/.test(error.message)) throw error;
    if (clase === 'red' || clase === 'timeout' || clase === 'limite' || clase === 'autenticacion') {
      throw error;
    }
    return { envio: validas.length > 0 ? 'procesado' : 'sinPendientes', descarga: 'fallida' };
  }
}
