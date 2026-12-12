import { z } from 'zod';

import {
  actualizarEgresoDesdeServidor,
  type EgresoItem,
  type EgresoServidor,
} from '@/db/egresos.repository';
import type { EgresoFormulario } from '@/features/egresos/schemas/egreso.schema';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';

const egresoServidorSchema = z
  .object({
    id: z.string().uuid(),
    usuario_id: z.string().uuid(),
    tipo: z.enum(['gasto', 'inversion']),
    concepto: z.string(),
    monto: z.number().int().positive(),
    fecha: z.string(),
    estado: z.enum(['vigente', 'anulado']),
    motivo_anulacion: z.string().nullable(),
    creado_en: z.string(),
    actualizado_en: z.string(),
  })
  .strict();

const respuestaEditarSchema = z
  .object({
    egreso: egresoServidorSchema,
  })
  .strict();

// RF-30 CA1-CA3: la edición de egresos exige conexión (RN 5.6.7).
export async function editarEgresoOnline(
  id: string,
  datos: EgresoFormulario,
): Promise<EgresoItem> {
  const api = crearClienteAutenticado();
  const respuesta = await api.patch(
    `/api/v1/egresos/${id}`,
    {
      tipo: datos.tipo,
      concepto: datos.concepto,
      monto: datos.monto,
      fecha: datos.fecha,
    },
    { reintentoSesionAutorizado: true },
  );
  const { egreso } = respuestaEditarSchema.parse(respuesta.data);
  await actualizarEgresoDesdeServidor(egreso as EgresoServidor);
  return {
    id: egreso.id,
    tipo: egreso.tipo,
    concepto: egreso.concepto,
    monto: egreso.monto,
    fecha: egreso.fecha,
    estado: egreso.estado,
    motivoAnulacion: egreso.motivo_anulacion,
    creadoEn: egreso.creado_en,
    actualizadoEn: egreso.actualizado_en,
    estadoSync: 'sincronizado',
  };
}
