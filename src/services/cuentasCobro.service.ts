import { isAxiosError } from 'axios';
import { z } from 'zod';

import {
  listarCuentasCobroLocal,
  reemplazarCuentasCobroLocal,
  type CuentaCobroEntrante,
  type CuentaCobroLocal,
} from '@/db/cuentasCobro.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { hayConexion } from '@/services/conexion.service';
import type { DatosCuentaCobro } from '@/shared/cuentaCobro';

export { hayConexion };

// RF-06/RF-58: la gestión de cuentas de cobro es exclusivamente online (RN 5.6.7),
// fuera de la cola /sync. La copia local solo sirve para lectura offline en
// comprobantes y plantillas. No se registran datos bancarios en logs.
const BASE = '/api/v1/cuentas-cobro';

const cuentaServidorSchema = z.object({
  id: z.string().uuid(),
  posicion: z.number().int().min(1).max(5),
  banco: z.string().min(1).max(120),
  tipo_cuenta: z.string().min(1).max(50),
  numero_cuenta: z.string().min(1).max(80),
  titular: z.string().min(1).max(160),
});

const listaRespuestaSchema = z.object({ cuentas: z.array(cuentaServidorSchema) });

type CuentaServidor = z.infer<typeof cuentaServidorSchema>;

// Códigos de resultado explícitos para que la UI traduzca el motivo sin adivinar.
export type ResultadoMutacionCuentaCobro =
  | 'exito'
  | 'sinConexion'
  | 'limiteAlcanzado'
  | 'inexistente'
  | 'datosInvalidos'
  | 'limiteSolicitudes'
  | 'sesionNoDisponible'
  | 'sinConfirmacion'
  | 'copiaDesactualizada'
  | 'error';

// El listado devuelve la copia resultante (o la conservada) para que el ViewModel
// pueda refrescar sin una segunda lectura; `sinCopia` lo detecta el repositorio.
export type ResultadoListarCuentasCobro =
  | { tipo: 'exito'; cuentas: CuentaCobroLocal[] }
  | { tipo: 'sinConexion' }
  | { tipo: 'sesionNoDisponible' }
  | { tipo: 'error' };

const aEntrante = (cuenta: CuentaServidor): CuentaCobroEntrante => ({
  id: cuenta.id,
  posicion: cuenta.posicion,
  banco: cuenta.banco,
  tipoCuenta: cuenta.tipo_cuenta,
  numeroCuenta: cuenta.numero_cuenta,
  titular: cuenta.titular,
});

// Serialización de refrescos: cada GET incrementa la generación. Una respuesta de
// una solicitud anterior (generación desfasada) no sobrescribe una lista más nueva.
let generacionRefresco = 0;

async function refrescarDesdeServidor(): Promise<ResultadoListarCuentasCobro> {
  const miGeneracion = ++generacionRefresco;
  try {
    const respuesta = await crearClienteAutenticado().get(BASE);
    const validado = listaRespuestaSchema.safeParse(respuesta.data);
    if (!validado.success) return { tipo: 'error' };
    if (miGeneracion !== generacionRefresco) {
      // Llegó tarde: hay un refresco más nuevo en curso o aplicado; se descarta.
      return { tipo: 'exito', cuentas: await listarCuentasCobroLocal() };
    }
    const entrantes = validado.data.cuentas.map(aEntrante);
    await reemplazarCuentasCobroLocal(entrantes, new Date().toISOString());
    return { tipo: 'exito', cuentas: await listarCuentasCobroLocal() };
  } catch (error) {
    if (isAxiosError(error)) {
      if (!error.response) return { tipo: 'sinConexion' };
      if (error.response.status === 401) return { tipo: 'sesionNoDisponible' };
    }
    return { tipo: 'error' };
  }
}

export async function gestionDisponible(): Promise<boolean> {
  return hayConexion();
}

// GET de la lista autoritativa. Sin conexión conserva la copia local. Si el GET
// falla por red o sesión, la copia previa no se toca y el motivo se propaga.
export async function listarCuentasCobroOnline(): Promise<ResultadoListarCuentasCobro> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };
  return refrescarDesdeServidor();
}

function codigoHttp(
  error: unknown,
  opciones: { permiteInexistente: boolean } = { permiteInexistente: true },
): ResultadoMutacionCuentaCobro | null {
  if (!isAxiosError(error)) return null;
  switch (error.response?.status) {
    case 400:
      return 'datosInvalidos';
    case 401:
      return 'sesionNoDisponible';
    case 404:
      // El 404 solo es «inexistente» al editar o eliminar; en el alta suele
      // indicar que el endpoint no está disponible.
      return opciones.permiteInexistente ? 'inexistente' : 'error';
    case 409:
      return 'limiteAlcanzado';
    case 429:
      return 'limiteSolicitudes';
    case 403:
    case 500:
      return 'error';
    default:
      return null;
  }
}

export async function crearCuentaCobroOnline(
  datos: DatosCuentaCobro,
): Promise<ResultadoMutacionCuentaCobro> {
  if (!(await hayConexion())) return 'sinConexion';
  try {
    await crearClienteAutenticado().post(BASE, {
      banco: datos.banco.trim(),
      tipo_cuenta: datos.tipoCuenta.trim(),
      numero_cuenta: datos.numeroCuenta.trim(),
      titular: datos.titular.trim(),
    });
    // RF-06: si el GET de refresco falla tras una mutación confirmada, la copia
    // queda desactualizada y la UI debe señalarlo (no basta con «exito»).
    const refresco = await refrescarDesdeServidor();
    return refresco.tipo === 'exito' ? 'exito' : 'copiaDesactualizada';
  } catch (error) {
    const codigo = codigoHttp(error, { permiteInexistente: false });
    if (codigo) return codigo;
    if (isAxiosError(error) && !error.response) {
      // RF-06: un POST sin respuesta es incierto. Se consulta (GET) para
      // reconciliar la copia, pero nunca se repite el alta automáticamente.
      await refrescarDesdeServidor();
      return 'sinConfirmacion';
    }
    return 'error';
  }
}

export async function editarCuentaCobroOnline(
  id: string,
  cambios: Partial<DatosCuentaCobro>,
): Promise<ResultadoMutacionCuentaCobro> {
  if (!(await hayConexion())) return 'sinConexion';
  const cuerpo: Record<string, string> = {};
  if (cambios.banco !== undefined) cuerpo.banco = cambios.banco.trim();
  if (cambios.tipoCuenta !== undefined) cuerpo.tipo_cuenta = cambios.tipoCuenta.trim();
  if (cambios.numeroCuenta !== undefined) cuerpo.numero_cuenta = cambios.numeroCuenta.trim();
  if (cambios.titular !== undefined) cuerpo.titular = cambios.titular.trim();
  if (Object.keys(cuerpo).length === 0) return 'datosInvalidos';
  try {
    await crearClienteAutenticado().patch(`${BASE}/${id}`, cuerpo, {
      reintentoSesionAutorizado: true,
    });
    // RF-06: si el GET de refresco falla tras una mutación confirmada, la copia
    // queda desactualizada y la UI debe señalarlo (no basta con «exito»).
    const refresco = await refrescarDesdeServidor();
    return refresco.tipo === 'exito' ? 'exito' : 'copiaDesactualizada';
  } catch (error) {
    const codigo = codigoHttp(error);
    if (codigo) return codigo;
    if (isAxiosError(error) && !error.response) {
      await refrescarDesdeServidor();
      return 'sinConfirmacion';
    }
    return 'error';
  }
}

export async function eliminarCuentaCobroOnline(
  id: string,
): Promise<ResultadoMutacionCuentaCobro> {
  if (!(await hayConexion())) return 'sinConexion';
  try {
    await crearClienteAutenticado().delete(`${BASE}/${id}`, { reintentoSesionAutorizado: true });
    // RF-06: si el GET de refresco falla tras una mutación confirmada, la copia
    // queda desactualizada y la UI debe señalarlo (no basta con «exito»).
    const refresco = await refrescarDesdeServidor();
    return refresco.tipo === 'exito' ? 'exito' : 'copiaDesactualizada';
  } catch (error) {
    const codigo = codigoHttp(error);
    if (codigo) return codigo;
    if (isAxiosError(error) && !error.response) {
      await refrescarDesdeServidor();
      return 'sinConfirmacion';
    }
    return 'error';
  }
}
