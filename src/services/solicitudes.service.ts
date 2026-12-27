import { isAxiosError } from 'axios';
import { z } from 'zod';

import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { hayConexion } from '@/services/conexion.service';

export type CategoriaSolicitud = 'nueva_funcion' | 'mejora' | 'fallo';
export type EstadoSolicitud = 'pendiente' | 'en_revision' | 'implementada' | 'descartada';

const solicitudSchema = z.object({
  id: z.string().uuid(),
  usuario_id: z.string().uuid(),
  categoria: z.enum(['nueva_funcion', 'mejora', 'fallo']),
  titulo: z.string(),
  descripcion: z.string(),
  estado: z.enum(['pendiente', 'en_revision', 'implementada', 'descartada']),
  nota_admin: z.string().nullable(),
  creado_en: z.string(),
  actualizado_en: z.string(),
});

export type SolicitudMejora = z.infer<typeof solicitudSchema>;

export async function listarMisSolicitudesOnline(): Promise<
  | { tipo: 'exito'; solicitudes: SolicitudMejora[] }
  | { tipo: 'sinConexion' }
  | { tipo: 'error' }
> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };
  try {
    const resp = await crearClienteAutenticado().get('/api/v1/solicitudes', {
      reintentoSesionAutorizado: true,
    });
    const parsed = z.object({ solicitudes: z.array(solicitudSchema) }).safeParse(resp.data);
    if (!parsed.success) return { tipo: 'error' };
    return { tipo: 'exito', solicitudes: parsed.data.solicitudes };
  } catch {
    return { tipo: 'error' };
  }
}

export async function enviarSolicitudOnline(entrada: {
  categoria: CategoriaSolicitud;
  titulo: string;
  descripcion: string;
}): Promise<
  | { tipo: 'exito'; solicitud: SolicitudMejora }
  | { tipo: 'sinConexion' }
  | { tipo: 'limiteDiario' }
  | { tipo: 'error' }
> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };
  try {
    const resp = await crearClienteAutenticado().post('/api/v1/solicitudes', entrada, {
      reintentoSesionAutorizado: true,
    });
    const parsed = z.object({ solicitud: solicitudSchema }).safeParse(resp.data);
    if (!parsed.success) return { tipo: 'error' };
    return { tipo: 'exito', solicitud: parsed.data.solicitud };
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 429) {
      return { tipo: 'limiteDiario' };
    }
    return { tipo: 'error' };
  }
}
