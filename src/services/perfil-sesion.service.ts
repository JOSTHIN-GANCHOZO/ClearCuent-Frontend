import * as Notifications from 'expo-notifications';
import { isAxiosError } from 'axios';
import { z } from 'zod';

import { cerrarYEliminarBaseCuenta } from '@/db/baseDatos';
import { authService } from '@/services/auth.service';
import { crearClienteApi } from '@/services/api/clienteApi';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { obtenerUrlEndpoint } from '@/services/api/configuracionApi';
import { emitirRequiereLogin } from '@/services/api/eventosSesion';
import { hayConexion } from '@/services/conexion.service';
import {
  limpiarArchivosLocalesUsuario,
  limpiarTemporalesComprobantes,
} from '@/services/comprobanteImagen.service';
import {
  actualizarAccesoSeguro,
  actualizarPerfilSeguro,
  guardarPerfilRecuperadoSeguro,
  limpiarSesionSeguraVerificada,
  obtenerPerfilSeguro,
  obtenerSesionSegura,
  type DatosPerfilSeguro,
} from '@/services/sesion.service';

const respuestaPerfilSchema = z
  .object({
    datos: z
      .object({
        usuario: z
          .object({
            id: z.string().uuid(),
            nombre: z.string().min(1),
            negocio: z.string().min(1),
            correo: z.string().email(),
            rol: z.literal('MERCHANT'),
            zonaHoraria: z.string().min(1),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();

const respuestaErrorSchema = z
  .object({ error: z.object({ codigo: z.string() }).passthrough() })
  .passthrough();

export type ResultadoPreparacionPerfil =
  | { tipo: 'lista' }
  | { tipo: 'perfilValido' }
  | { tipo: 'noElegible' }
  | { tipo: 'renovacionFallida' };

export type ResultadoRecuperacionPerfil =
  | { tipo: 'exito' }
  | { tipo: 'credencialesIncorrectas' }
  | { tipo: 'espera'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorGuardado' }
  | { tipo: 'perfilValido' }
  | { tipo: 'noElegible' }
  | { tipo: 'renovacionFallida' }
  | { tipo: 'errorTecnico' };

function leerRetryAfter(valor: unknown): number | undefined {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= 0 ? Math.ceil(valor) : undefined;
  }
  if (typeof valor !== 'string') return undefined;

  const limpio = valor.trim();
  if (!limpio) return undefined;
  const segundos = Number(limpio);
  if (Number.isFinite(segundos) && segundos >= 0) return Math.ceil(segundos);

  const fecha = Date.parse(limpio);
  if (Number.isFinite(fecha) && new Date(fecha).toUTCString() === limpio) {
    return Math.max(0, Math.ceil((fecha - Date.now()) / 1000));
  }
  return undefined;
}

async function prepararAccessVigente(): Promise<
  { tipo: 'lista'; tokenAcceso: string } | { tipo: 'renovacionFallida' }
> {
  const lectura = await obtenerSesionSegura();
  if (lectura.tipo !== 'sesion') return { tipo: 'renovacionFallida' };

  const ahora = Date.now();
  if (Date.parse(lectura.sesion.accesoExpiraEn) > ahora) {
    return { tipo: 'lista', tokenAcceso: lectura.sesion.tokenAcceso };
  }
  if (Date.parse(lectura.sesion.renovacionExpiraEn) <= ahora) {
    return { tipo: 'renovacionFallida' };
  }

  // Enmienda A3/RF-04: el access vencido usa primero la renovación normal.
  const renovacion = await authService.renovarSesion(lectura.sesion.tokenRenovacion);
  if (renovacion.tipo !== 'exito') return { tipo: 'renovacionFallida' };

  const actualizacion = await actualizarAccesoSeguro(
    renovacion.tokenAcceso,
    renovacion.accesoExpiraEn,
  );
  return actualizacion.tipo === 'actualizada'
    ? { tipo: 'lista', tokenAcceso: renovacion.tokenAcceso }
    : { tipo: 'renovacionFallida' };
}

async function renovarAccessForzado(): Promise<
  { tipo: 'lista'; tokenAcceso: string } | { tipo: 'renovacionFallida' }
> {
  const lectura = await obtenerSesionSegura();
  if (
    lectura.tipo !== 'sesion' ||
    Date.parse(lectura.sesion.renovacionExpiraEn) <= Date.now()
  ) {
    return { tipo: 'renovacionFallida' };
  }

  const renovacion = await authService.renovarSesion(lectura.sesion.tokenRenovacion);
  if (renovacion.tipo !== 'exito') return { tipo: 'renovacionFallida' };
  const actualizacion = await actualizarAccesoSeguro(
    renovacion.tokenAcceso,
    renovacion.accesoExpiraEn,
  );
  return actualizacion.tipo === 'actualizada'
    ? { tipo: 'lista', tokenAcceso: renovacion.tokenAcceso }
    : { tipo: 'renovacionFallida' };
}

async function comprobarElegibilidadA3(): Promise<'elegible' | 'perfilValido' | 'noElegible'> {
  const perfil = await obtenerPerfilSeguro();
  if (perfil.tipo === 'perfil') return 'perfilValido';
  if (perfil.tipo === 'sinPerfil' || perfil.tipo === 'perfilCorrupto') return 'elegible';
  // Enmienda A3/RF-04: marcas de cierre/limpieza/autenticación bloquean este flujo.
  // La comprobación SQLCipher seguirá separada cuando exista una señal móvil aprobada.
  return 'noElegible';
}

function mapearError(error: unknown): Exclude<ResultadoRecuperacionPerfil, { tipo: 'exito' }> {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };
  const { codigo } = cuerpo.data.error;

  if (error.response.status === 401 && codigo === 'credenciales_invalidas') {
    return { tipo: 'credencialesIncorrectas' };
  }
  if (
    error.response.status === 401 &&
    (codigo === 'token_invalido' || codigo === 'token_vencido' || codigo === 'sesion_revocada')
  ) {
    return { tipo: 'renovacionFallida' };
  }
  if (
    error.response.status === 429 &&
    (codigo === 'acceso_bloqueado' || codigo === 'limite_solicitudes')
  ) {
    return {
      tipo: 'espera',
      reintentarEnSegundos: leerRetryAfter(error.response.headers['retry-after']),
    };
  }
  return { tipo: 'errorTecnico' };
}

export async function prepararRecuperacionPerfil(): Promise<ResultadoPreparacionPerfil> {
  const elegibilidad = await comprobarElegibilidadA3();
  if (elegibilidad !== 'elegible') return { tipo: elegibilidad };
  const preparacion = await prepararAccessVigente();
  return preparacion.tipo === 'lista' ? { tipo: 'lista' } : preparacion;
}

async function solicitarPerfil(contrasena: string, tokenAcceso: string): Promise<DatosPerfilSeguro> {
  const cliente = crearClienteApi();
  const respuesta = await cliente.post(
    obtenerUrlEndpoint('/api/v1/auth/reauth-perfil'),
    { contrasena },
    { headers: { Authorization: `Bearer ${tokenAcceso}` } },
  );
  const validacion = respuestaPerfilSchema.safeParse(respuesta.data);
  if (!validacion.success) throw new Error('respuesta_perfil_invalida');
  return validacion.data.datos.usuario;
}

function esTokenVencido(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== 401) return false;
  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  return cuerpo.success && cuerpo.data.error.codigo === 'token_vencido';
}

async function ejecutarRecuperacionPerfil(
  contrasena: string,
): Promise<ResultadoRecuperacionPerfil> {
  const elegibilidadInicial = await comprobarElegibilidadA3();
  if (elegibilidadInicial !== 'elegible') return { tipo: elegibilidadInicial };

  const preparacion = await prepararAccessVigente();
  if (preparacion.tipo !== 'lista') return preparacion;

  let perfil: DatosPerfilSeguro;
  try {
    const elegibilidadAntesDelPost = await comprobarElegibilidadA3();
    if (elegibilidadAntesDelPost !== 'elegible') return { tipo: elegibilidadAntesDelPost };
    perfil = await solicitarPerfil(contrasena, preparacion.tokenAcceso);
  } catch (error) {
    if (!esTokenVencido(error)) return mapearError(error);

    // H-4/Enmienda A3: token_vencido permite una sola renovación y un solo reintento del POST.
    const renovacion = await renovarAccessForzado();
    if (renovacion.tipo !== 'lista') return renovacion;
    const elegibilidadAntesDelReintento = await comprobarElegibilidadA3();
    if (elegibilidadAntesDelReintento !== 'elegible') {
      return { tipo: elegibilidadAntesDelReintento };
    }
    try {
      perfil = await solicitarPerfil(contrasena, renovacion.tokenAcceso);
    } catch (errorReintento) {
      return mapearError(errorReintento);
    }
  }

  const elegibilidadAntesDeGuardar = await comprobarElegibilidadA3();
  if (elegibilidadAntesDeGuardar !== 'elegible') {
    return { tipo: elegibilidadAntesDeGuardar };
  }
  try {
    await guardarPerfilRecuperadoSeguro(perfil);
    return { tipo: 'exito' };
  } catch {
    return { tipo: 'errorGuardado' };
  }
}

let recuperacionEnCurso: Promise<ResultadoRecuperacionPerfil> | null = null;

export function recuperarPerfilSesion(contrasena: string): Promise<ResultadoRecuperacionPerfil> {
  // Enmienda A3/RF-04: una verificación activa no admite envíos repetidos.
  if (!recuperacionEnCurso) {
    recuperacionEnCurso = ejecutarRecuperacionPerfil(contrasena).finally(() => {
      recuperacionEnCurso = null;
    });
  }
  return recuperacionEnCurso;
}

export type ResultadoEditarPerfil =
  | { tipo: 'exito'; perfil: DatosPerfilSeguro }
  | { tipo: 'sinConexion' }
  | { tipo: 'error' };

// Actualiza nombre, negocio y zona horaria en servidor y en SecureStore.
export async function actualizarPerfilOnline(cambios: {
  nombre?: string;
  negocio?: string;
  zonaHoraria?: string;
}): Promise<ResultadoEditarPerfil> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };
  try {
    const api = crearClienteAutenticado();
    const respuesta = await api.patch(
      '/api/v1/auth/perfil',
      {
        ...(cambios.nombre !== undefined ? { nombre: cambios.nombre.trim() } : {}),
        ...(cambios.negocio !== undefined ? { negocio: cambios.negocio.trim() } : {}),
        ...(cambios.zonaHoraria !== undefined ? { zona_horaria: cambios.zonaHoraria } : {}),
      },
      { reintentoSesionAutorizado: true },
    );
    const { datos } = respuestaPerfilSchema.parse(respuesta.data);
    await actualizarPerfilSeguro(datos.usuario);
    return { tipo: 'exito', perfil: datos.usuario };
  } catch (error) {
    if (isAxiosError(error) && !error.response) return { tipo: 'sinConexion' };
    return { tipo: 'error' };
  }
}

export type ResultadoEliminarCuenta =
  | { tipo: 'exito' }
  | { tipo: 'sinConexion' }
  | { tipo: 'credencialesIncorrectas' }
  | { tipo: 'error' };

// RF-55 CA1-CA7: elimina cuenta en servidor y limpia base cifrada, notificaciones y tokens locales.
export async function eliminarCuentaOnline(
  contrasena: string,
): Promise<ResultadoEliminarCuenta> {
  if (!(await hayConexion())) return { tipo: 'sinConexion' };
  const perfil = await obtenerPerfilSeguro();
  const usuarioId = perfil.tipo === 'perfil' ? perfil.perfil.id : null;

  try {
    const api = crearClienteAutenticado();
    await api.delete('/api/v1/auth/cuenta', {
      data: { contrasena },
      reintentoSesionAutorizado: true,
    });
  } catch (error) {
    if (isAxiosError(error)) {
      if (!error.response) return { tipo: 'sinConexion' };
      const parsed = respuestaErrorSchema.safeParse(error.response.data);
      if (error.response.status === 401 && parsed.success && parsed.data.error.codigo === 'credenciales_invalidas') {
        return { tipo: 'credencialesIncorrectas' };
      }
    }
    return { tipo: 'error' };
  }

  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  if (usuarioId) {
    await cerrarYEliminarBaseCuenta(usuarioId);
    await limpiarArchivosLocalesUsuario(usuarioId);
  }
  await limpiarTemporalesComprobantes();
  await limpiarSesionSeguraVerificada();
  emitirRequiereLogin(true);
  return { tipo: 'exito' };
}
