import { randomUUID } from 'expo-crypto';
import { z } from 'zod';

import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { aplicarClienteServidor } from '@/db/clientes.repository';
import {
  aplicarCambiosRecordatorios,
  type ConfigRecordatoriosServidor,
  type RecordatorioServidor,
} from '@/db/recordatorios.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { subirComprobantesPendientes } from '@/services/comprobanteImagen.service';
import { clasificarErrorSync } from '@/sync/erroresSync';
import { validarOperacionLocal, validarSobreOperacion } from '@/sync/esquemasOperacion';

const fila = z.object({ id: z.string().uuid(), usuario_id: z.string().uuid(), creado_en: z.string(), actualizado_en: z.string() }).passthrough();
const registros = z.object({ venta: fila.optional(), items: z.array(fila).default([]), cuotas: z.array(fila).default([]), abonos: z.array(fila).default([]), abono: fila.optional(), abonos_cuotas: z.array(fila).default([]), egreso: fila.optional(), recordatorios: z.array(fila).default([]) });
const resultado = z.object({ id_operacion: z.string().uuid(), resultado: z.enum(['aceptada','duplicada','rechazada','reintentar']), resultado_original: z.enum(['aceptada','rechazada']).nullable(), codigo: z.string().nullable(), motivo: z.string().nullable(), registros: registros.nullable(), diferencias: z.array(z.object({ entidad: z.string(), entidad_id: z.string().uuid(), campos: z.array(z.object({ campo: z.string(), valor_local: z.union([z.string(),z.number(),z.boolean(),z.null()]), valor_servidor: z.union([z.string(),z.number(),z.boolean(),z.null()]) })) })) }).passthrough();
const clienteCambio = z.object({ id: z.string().uuid(), usuario_id: z.string().uuid(), nombre: z.string(), telefono: z.string(), direccion: z.string().nullable(), notas: z.string().nullable(), recordatorios_activos: z.boolean(), limite_credito: z.number().int().min(0).nullable().optional(), creado_en: z.string(), actualizado_en: z.string() }).strict();
const cambios = z.object({ version_contrato: z.literal(1), cambios: z.object({ clientes: z.array(clienteCambio).default([]), productos: z.array(fila).default([]), ventas: z.array(fila), items: z.array(fila), cuotas: z.array(fila), abonos: z.array(fila), abonos_cuotas: z.array(fila), egresos: z.array(fila).default([]), recordatorios: z.array(fila).default([]), configuracion_recordatorios: z.array(fila).default([]) }).passthrough(), siguiente_cursor: z.string(), hay_mas: z.boolean() });
type Objeto = Record<string, unknown>;
type Cola = { id_operacion: string; tipo: string; entidad_id: string; datos: string; creado_en: string; intentos: number };
type DB = Awaited<ReturnType<typeof obtenerBaseDatosLocal>>;
type Api = ReturnType<typeof crearClienteAutenticado>;

const mapaTabla: Record<string, string> = { productos: 'productos', ventas: 'ventas', items: 'venta_items', cuotas: 'cuotas', abonos: 'abonos', abonos_cuotas: 'abonos_cuotas', egresos: 'egresos' };
// RF-48: la entidad local asociada a una operación de negocio de este servicio.
const tablaEntidad = (tipo: string): string =>
  tipo === 'abono.crear' || tipo === 'abono.anular'
    ? 'abonos'
    : tipo === 'egreso.crear' || tipo === 'egreso.anular'
      ? 'egresos'
      : 'ventas';

async function aplicarFila(
  db: DB,
  tabla: string,
  dato: Objeto,
  usuarioId: string,
  opciones: { protegerPendientes?: boolean } = {},
) {
  if (dato.usuario_id !== usuarioId) throw new Error('registro_ajeno');
  const columnas = Object.keys(dato).filter((columna) => columna !== 'estado_sync');
  const valores = columnas.map((columna) => typeof dato[columna] === 'boolean' ? (dato[columna] ? 1 : 0) : dato[columna] as string | number | null);
  const actualizaciones = columnas
    .filter((c) => c !== 'id')
    .map((c) =>
      tabla === 'abonos' && c === 'comprobante_imagen_url'
        ? `comprobante_imagen_url=CASE WHEN abonos.comprobante_imagen_url LIKE 'file://%' AND excluded.comprobante_imagen_url IS NULL THEN abonos.comprobante_imagen_url ELSE excluded.comprobante_imagen_url END`
        : `${c}=excluded.${c}`,
    )
    .join(',');
  // RF-49: la distribución de un abono se crea en el móvil con un UUID local y el
  // servidor devuelve otro UUID para la misma pareja (abono, cuota). Se concilia por
  // esa clave natural para no romper la sincronización con un choque de unicidad.
  const conflicto = tabla === 'abonos_cuotas' ? '(abono_id,cuota_id)' : '(id)';
  const actualizar = actualizaciones ? `${actualizaciones},estado_sync='sincronizado'` : "estado_sync='sincronizado'";
  // RF-49: en la recolocación tras recuperar el cursor no se pisan registros locales
  // cuyo estado_sync sigue 'pendiente' (aún no confirmados por el servidor).
  const guardaPendientes = opciones.protegerPendientes ? ` WHERE ${tabla}.estado_sync <> 'pendiente'` : '';
  await db.runAsync(`INSERT INTO ${tabla}(${columnas.join(',')},estado_sync) VALUES(${columnas.map(() => '?').join(',')},'sincronizado') ON CONFLICT${conflicto} DO UPDATE SET ${actualizar}${guardaPendientes}`, ...valores);
}

// RF-49 (handoff backend 07/12/2026): un rechazo persistido NO se reactiva reenviando el
// mismo `id_operacion`: el servidor devolvería `duplicada` con el rechazo histórico. La
// corrección exige conciliación (titular, padre sincronizado, movimiento ausente) y un
// `id_operacion` nuevo, procedimiento manual aún no implementado. Aquí solo se conserva
// el error y su diagnóstico.

// RF-49: una dependencia definitivamente rechazada (cliente/venta en `error`) no puede
// resolverse sola. Se marca la operación dependiente para no dejarla pendiente en silencio
// y conservar el diagnóstico; no se reintenta de forma infinita.
async function marcarDependenciasRechazadas(db: DB, usuarioId: string): Promise<void> {
  const filas = await db.getAllAsync<{ id_operacion: string; tipo: string; entidad_id: string }>(
    `SELECT c.id_operacion,c.tipo,c.entidad_id FROM cola_operaciones c
     WHERE c.estado='pendiente' AND json_valid(c.datos)=1 AND (
       (c.tipo='venta.crear' AND json_extract(c.datos,'$.cliente_id') IS NOT NULL
         AND EXISTS (SELECT 1 FROM clientes cl
                     WHERE cl.id=json_extract(c.datos,'$.cliente_id')
                       AND cl.usuario_id=? AND cl.estado_sync='error'))
       OR
       (c.tipo='abono.crear'
         AND EXISTS (SELECT 1 FROM ventas v
                     WHERE v.id=json_extract(c.datos,'$.venta_id')
                       AND v.usuario_id=? AND v.estado_sync='error'))
     )`,
    usuarioId,
    usuarioId,
  );
  if (filas.length === 0) return;
  await conTransaccionLocal(async (tx) => {
    for (const operacion of filas) {
      await tx.runAsync(
        `UPDATE cola_operaciones SET estado='error',codigo_error='dependencia_rechazada',motivo_error=? WHERE id_operacion=?`,
        'La operación de la que depende fue rechazada',
        operacion.id_operacion,
      );
      await tx.runAsync(
        `UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='error' WHERE id=?`,
        operacion.entidad_id,
      );
    }
  });
}

// RF-49: lee la cola comercial respetando el orden y las dependencias ya confirmadas.
async function leerColaPendiente(db: DB, usuarioId: string): Promise<Cola[]> {
  return db.getAllAsync<Cola>(
    `SELECT c.id_operacion,c.tipo,c.entidad_id,c.datos,c.creado_en,c.intentos
     FROM cola_operaciones c
     WHERE c.estado='pendiente' AND c.tipo IN ('venta.crear','abono.crear','egreso.crear','egreso.anular','venta.anular','abono.anular')
       AND (json_valid(c.datos)=0 OR (
         c.tipo='egreso.crear'
         OR
         (c.tipo='egreso.anular' AND EXISTS (
            SELECT 1 FROM egresos e WHERE e.id=c.entidad_id
            AND e.usuario_id=? AND e.estado_sync <> 'error'
         ) AND NOT EXISTS (
            SELECT 1 FROM cola_operaciones c2 WHERE c2.entidad_id=c.entidad_id
            AND c2.tipo='egreso.crear' AND c2.estado IN ('pendiente','error')
         ))
         OR
         (c.tipo='venta.anular' AND EXISTS (
            SELECT 1 FROM ventas v WHERE v.id=c.entidad_id
            AND v.usuario_id=? AND v.estado_sync <> 'error'
         ) AND NOT EXISTS (
            SELECT 1 FROM cola_operaciones c2 WHERE c2.entidad_id=c.entidad_id
            AND c2.tipo='venta.crear' AND c2.estado IN ('pendiente','error')
         ))
         OR
         (c.tipo='abono.anular' AND EXISTS (
            SELECT 1 FROM abonos a WHERE a.id=c.entidad_id
            AND a.usuario_id=? AND a.estado_sync <> 'error'
         ) AND NOT EXISTS (
            SELECT 1 FROM cola_operaciones c2 WHERE c2.entidad_id=c.entidad_id
            AND c2.tipo='abono.crear' AND c2.estado IN ('pendiente','error')
         ))
         OR
         (c.tipo='venta.crear' AND (
            json_extract(c.datos,'$.cliente_id') IS NULL
            OR NOT EXISTS (SELECT 1 FROM clientes cl WHERE cl.id=json_extract(c.datos,'$.cliente_id')
                           AND cl.usuario_id=? AND cl.estado_sync <> 'sincronizado')
         ))
         OR
         (c.tipo='abono.crear' AND EXISTS (
            SELECT 1 FROM ventas v WHERE v.id=json_extract(c.datos,'$.venta_id')
            AND v.usuario_id=? AND v.estado_sync <> 'error'
         ) AND NOT EXISTS (
            SELECT 1 FROM cola_operaciones c2 WHERE c2.entidad_id=json_extract(c.datos,'$.venta_id')
            AND c2.tipo='venta.crear' AND c2.estado IN ('pendiente','error')
         ))
       )
       )
     ORDER BY c.orden_local ASC LIMIT 100`,
    usuarioId,
    usuarioId,
    usuarioId,
    usuarioId,
    usuarioId,
  );
}

// RF-49 (handoff backend): con el contrato corregido, `registro_inexistente` para una
// venta/abono solo aparece por colisión de `id_operacion` con otra cuenta y es definitivo.
// El reintento por dependencia ausente llega como `reintentar`, no como rechazo.

// RF-49: descarga una página a la vez y aplica todos los registros antes de confirmar
// el cursor. `protegerPendientes` evita pisar cambios locales no sincronizados durante
// la recolocación tras recuperar un cursor inválido.
async function descargarCambios(api: Api, db: DB, usuarioId: string, cursorInicial: string | null, protegerPendientes: boolean): Promise<string | null> {
  let cursor = cursorInicial;
  let hayMas = true;
  while (hayMas) {
    const respuesta = await api.get('/api/v1/sync/cambios', { params: { version_contrato: 1, limite: 500, ...(cursor ? { desde: cursor } : {}) } });
    const pagina = cambios.parse(respuesta.data);
    for (const cliente of pagina.cambios.clientes) await aplicarClienteServidor(cliente, { protegerPendientes });
    await conTransaccionLocal(async (tx) => {
      for (const [clave, tabla] of Object.entries(mapaTabla)) for (const registro of pagina.cambios[clave as keyof typeof pagina.cambios] as Objeto[]) await aplicarFila(tx, tabla, registro, usuarioId, { protegerPendientes });
      await aplicarCambiosRecordatorios(
        tx,
        usuarioId,
        pagina.cambios.configuracion_recordatorios as unknown as ConfigRecordatoriosServidor[],
        pagina.cambios.recordatorios as unknown as RecordatorioServidor[],
      );
    });
    cursor = pagina.siguiente_cursor; hayMas = pagina.hay_mas;
  }
  return cursor;
}

export async function sincronizarVentas(): Promise<void> {
  const db = await obtenerBaseDatosLocal(); const usuarioId = await obtenerUsuarioIdActivo();
  const estado = await db.getFirstAsync<{ dispositivo_id: string; siguiente_cursor: string | null }>('SELECT dispositivo_id,siguiente_cursor FROM estado_sync WHERE id=1');
  if (!estado) throw new Error('estado_sync_no_disponible');
  const api = crearClienteAutenticado();

  // RF-48/RF-49: reactivar dependencias ya sincronizadas antes de leer la cola.
  // RF-49: una dependencia rechazada definitivamente se propaga como error visible.
  await marcarDependenciasRechazadas(db, usuarioId);

  // RF-49: hasta dos pasadas. La segunda envía los abonos desbloqueados por una venta
  // aceptada y repite una vez los `reintentar` del backend (mismos UUID y contenido).
  // El cierre por `reintentos_agotados` se cuenta POR OPERACIÓN, no por pasada: una
  // operación que aparece por primera vez en la segunda pasada conserva su oportunidad.
  const reintentadasEnCiclo = new Set<string>();
  for (let pasada = 0; pasada < 2; pasada += 1) {
    const cola = await leerColaPendiente(db, usuarioId);

    // RF-48: validación local antes de enviar. Una operación con forma inválida no entra
    // en el lote: se marca en error y se continúa con las demás. No se reescriben los datos.
    const validas: Cola[] = [];
    const invalidas: { operacion: Cola; motivo: string }[] = [];
    for (const operacion of cola) {
      const sobre = validarSobreOperacion(operacion);
      if (!sobre.valida) {
        invalidas.push({ operacion, motivo: sobre.motivo });
        continue;
      }
      let datos: unknown;
      try {
        datos = JSON.parse(operacion.datos) as unknown;
      } catch {
        invalidas.push({ operacion, motivo: 'json_invalido' });
        continue;
      }
      const validacion = validarOperacionLocal(operacion.tipo, datos);
      if (validacion.valida) validas.push(operacion);
      else invalidas.push({ operacion, motivo: validacion.motivo });
    }
    if (invalidas.length > 0) {
      await conTransaccionLocal(async (tx) => {
        for (const { operacion, motivo } of invalidas) {
          await tx.runAsync(`UPDATE cola_operaciones SET estado='error',codigo_error='operacion_invalida',motivo_error=? WHERE id_operacion=?`, motivo, operacion.id_operacion);
          await tx.runAsync(`UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='error' WHERE id=?`, operacion.entidad_id);
        }
      });
    }
    if (validas.length === 0) break;

    const filaControl = await db.getFirstAsync<{ estado: string }>(
      'SELECT estado FROM control_operaciones WHERE id = 1',
    );
    const respuesta = await api.post('/api/v1/sync/push', { version_contrato: 1, dispositivo_id: estado.dispositivo_id, ...(filaControl?.estado === 'cesion_en_curso' ? { pre_corte_cesion: true } : {}), operaciones: validas.map(({ id_operacion, tipo, entidad_id, creado_en, datos }) => ({ id_operacion, tipo, entidad_id, creado_en, datos: JSON.parse(datos) as unknown })) }, { reintentoSesionAutorizado: true });
    const resultados = z.object({ resultados: z.array(resultado) }).parse(respuesta.data).resultados;
    let ventaAceptada = false;
    let huboReintentar = false;
    for (const item of resultados) {
      const operacion = validas.find(({ id_operacion }) => id_operacion === item.id_operacion);
      const aceptada = item.resultado === 'aceptada' || (item.resultado === 'duplicada' && item.resultado_original === 'aceptada');
      if (aceptada && (operacion?.tipo === 'venta.crear' || operacion?.tipo === 'egreso.crear')) ventaAceptada = true;
      if (aceptada && item.registros) await conTransaccionLocal(async (tx) => {
        if (operacion?.tipo === 'abono.anular' && item.registros!.venta) {
          await tx.runAsync('DELETE FROM abonos_cuotas WHERE venta_id=? AND usuario_id=?', String(item.registros!.venta.id), usuarioId);
        }
        if (item.registros!.venta) await aplicarFila(tx, 'ventas', item.registros!.venta, usuarioId);
        for (const [clave, tabla] of Object.entries(mapaTabla).filter(([clave]) => clave !== 'ventas' && clave !== 'egresos' && clave !== 'productos')) {
          const lista = item.registros![clave as 'items'|'cuotas'|'abonos'|'abonos_cuotas'];
          if (lista) for (const registro of lista) await aplicarFila(tx, tabla, registro, usuarioId);
        }
        if (item.registros!.abono) await aplicarFila(tx, 'abonos', item.registros!.abono, usuarioId);
        if (item.registros!.egreso) await aplicarFila(tx, 'egresos', item.registros!.egreso, usuarioId);
        if (item.registros!.recordatorios.length > 0) {
          await aplicarCambiosRecordatorios(tx, usuarioId, [], item.registros!.recordatorios as unknown as RecordatorioServidor[]);
        }
        for (const diferencia of item.diferencias) await tx.runAsync(`INSERT INTO diferencias_sync(id,id_operacion,entidad,entidad_id,campos,creado_en,estado) VALUES(?,?,?,?,?,?,'pendiente_revision')`, randomUUID(), item.id_operacion, diferencia.entidad, diferencia.entidad_id, JSON.stringify(diferencia.campos), new Date().toISOString());
        await tx.runAsync('DELETE FROM cola_operaciones WHERE id_operacion=?', item.id_operacion);
      });
      else if (item.resultado === 'reintentar') await conTransaccionLocal(async (tx) => {
        // RF-49 (contrato corregido): `reintentar` no se memoriza; se conserva el mismo
        // id_operacion. Se repite una vez al final del ciclo y, si persiste en una
        // operación que ya se reintentó, se marca un error LOCAL distinto del rechazo
        // definitivo del servidor.
        const yaReintentada = reintentadasEnCiclo.has(item.id_operacion);
        reintentadasEnCiclo.add(item.id_operacion);
        const intentos = Number(operacion?.intentos ?? 0) + 1;
        if (yaReintentada) {
          // P1.1: si una dependencia sigue pendiente al agotar el ciclo, se conserva recuperable
          // en `pendiente` (sin marcar error definitivo ni girar en bucle en este mismo ciclo).
          if (item.codigo === 'dependencia_pendiente') {
            await tx.runAsync(
              `UPDATE cola_operaciones SET estado='pendiente',codigo_error='dependencia_pendiente',motivo_error=?,intentos=? WHERE id_operacion=?`,
              item.motivo,
              intentos,
              item.id_operacion,
            );
            if (operacion) {
              await tx.runAsync(
                `UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='pendiente' WHERE id=?`,
                operacion.entidad_id,
              );
            }
            return;
          }
          await tx.runAsync(`UPDATE cola_operaciones SET estado='error',codigo_error='reintentos_agotados',motivo_error=?,intentos=? WHERE id_operacion=?`, item.motivo, intentos, item.id_operacion);
          if (operacion) await tx.runAsync(`UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='error' WHERE id=?`, operacion.entidad_id);
          return;
        }
        huboReintentar = true;
        await tx.runAsync(`UPDATE cola_operaciones SET estado='pendiente',codigo_error=?,motivo_error=?,intentos=? WHERE id_operacion=?`, item.codigo, item.motivo, intentos, item.id_operacion);
        if (operacion) await tx.runAsync(`UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='pendiente' WHERE id=?`, operacion.entidad_id);
      });
      else if (item.resultado === 'rechazada' || item.resultado_original === 'rechazada') await conTransaccionLocal(async (tx) => {
        if (item.resultado === 'rechazada' && item.codigo === 'control_en_traspaso') {
          await tx.runAsync(
            `UPDATE cola_operaciones SET id_operacion=?,estado='pendiente',codigo_error=?,motivo_error=?,intentos=COALESCE(intentos,0)+1 WHERE id_operacion=?`,
            randomUUID(),
            item.codigo,
            item.motivo,
            item.id_operacion,
          );
          if (operacion) await tx.runAsync(`UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='pendiente' WHERE id=?`, operacion.entidad_id);
          return;
        }
        // RF-49: rechazo definitivo del servidor (incluye histórico y colisión de
        // id_operacion). Se conserva con su código y motivo; no se reenvía el mismo UUID.
        await tx.runAsync(`UPDATE cola_operaciones SET estado='error',codigo_error=?,motivo_error=?,intentos=COALESCE(intentos,0)+1 WHERE id_operacion=?`, item.codigo, item.motivo, item.id_operacion);
        if (operacion) await tx.runAsync(`UPDATE ${tablaEntidad(operacion.tipo)} SET estado_sync='error' WHERE id=?`, operacion.entidad_id);
      });
    }
    // La segunda pasada solo tiene sentido si se desbloqueó un dependiente o hay que
    // repetir los `reintentar` una vez.
    if (!ventaAceptada && !huboReintentar) break;
  }

  // RF-49: descarga con recuperación de cursor. Si el cursor guardado es inválido se
  // reinicia una única vez y se repite con protección de registros pendientes.
  let cursor = estado.siguiente_cursor;
  let recuperado = false;
  let cursorFinal: string | null = cursor;
  for (;;) {
    try {
      cursorFinal = await descargarCambios(api, db, usuarioId, cursor, recuperado);
      break;
    } catch (error) {
      if (!recuperado && clasificarErrorSync(error).clase === 'cursor') {
        // RF-49 (handoff backend): no se borra el cursor confirmado antes del éxito. Se
        // reintenta una vez sin `desde` y solo se confirma el nuevo al completar todas
        // las páginas. Si la recuperación falla, el estado confirmado se conserva.
        cursor = null;
        recuperado = true;
        continue;
      }
      throw error;
    }
  }
  const activoAntesDeCursor =
    typeof obtenerUsuarioIdActivo === 'function'
      ? await obtenerUsuarioIdActivo().catch(() => usuarioId)
      : usuarioId;
  if (activoAntesDeCursor !== usuarioId) {
    throw new Error('cambio_cuenta_en_vuelo');
  }
  await db.runAsync('UPDATE estado_sync SET siguiente_cursor=?,ultima_sincronizacion=? WHERE id=1', cursorFinal, new Date().toISOString());
  await subirComprobantesPendientes(api, db, usuarioId);
}
