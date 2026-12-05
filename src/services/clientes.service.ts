import { isAxiosError } from 'axios';

import { aplicarClienteServidor, type DatosCliente } from '@/db/clientes.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { hayConexion } from '@/services/conexion.service';

export { hayConexion };

export type ResultadoEditarCliente =
  | 'exito'
  | 'sinConexionAntes'
  | 'sinConfirmacion'
  | 'inexistente'
  | 'error';

export type ResultadoRecordatoriosCliente =
  | 'exito'
  | 'sinConexion'
  | 'inexistente'
  | 'error';

export async function editarClienteOnline(
  id: string,
  cambios: Partial<DatosCliente>,
): Promise<ResultadoEditarCliente> {
  if (!(await hayConexion())) return 'sinConexionAntes';
  try {
    const respuesta = await crearClienteAutenticado().patch(`/api/v1/clientes/${id}`, cambios, { reintentoSesionAutorizado: true });
    const cliente = respuesta.data as { cliente?: Parameters<typeof aplicarClienteServidor>[0] };
    if (!cliente.cliente) return 'error';
    await aplicarClienteServidor(cliente.cliente);
    return 'exito';
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return 'inexistente';
    // RF-11: tras iniciar el PATCH, todo fallo de transporte sin respuesta HTTP
    // es incierto aunque la red ya aparezca conectada nuevamente.
    if (isAxiosError(error) && !error.response) return 'sinConfirmacion';
    if (!(await hayConexion())) return 'sinConfirmacion';
    return 'error';
  }
}

// RF-14 CA1-CA3/RN 5.6.7: la pausa por cliente se confirma online y no se encola.
export async function cambiarRecordatoriosClienteOnline(
  id: string,
  activos: boolean,
): Promise<ResultadoRecordatoriosCliente> {
  if (!(await hayConexion())) return 'sinConexion';
  try {
    const respuesta = await crearClienteAutenticado().patch(
      `/api/v1/clientes/${id}`,
      { recordatorios_activos: activos },
      { reintentoSesionAutorizado: true },
    );
    const cliente = respuesta.data as { cliente?: Parameters<typeof aplicarClienteServidor>[0] };
    if (!cliente.cliente) return 'error';
    await aplicarClienteServidor(cliente.cliente);
    return 'exito';
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return 'inexistente';
    if (!(await hayConexion())) return 'sinConexion';
    return 'error';
  }
}
