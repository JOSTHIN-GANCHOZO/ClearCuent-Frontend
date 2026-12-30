import { isAxiosError } from 'axios';
import { z } from 'zod';

import type { LoginForm } from '@/features/cuenta/schemas/login.schema';
import type {
  DatosRegistroForm,
  RegistroForm,
} from '@/features/cuenta/schemas/registro.schema';
import { crearClienteApi } from '@/services/api/clienteApi';
import { obtenerUrlEndpoint } from '@/services/api/configuracionApi';
import { emitirErrorLimpieza } from '@/services/api/eventosSesion';
import {
  guardarDispositivoIdCuenta,
  obtenerDispositivoIdLogin,
  obtenerDispositivoIdRegistro,
} from '@/services/dispositivo.service';
import {
  esFechaIsoUtcValida,
  guardarAutenticacionSegura,
  limpiarSesionSeguraVerificada,
} from '@/services/sesion.service';

const respuestaLoginSchema = z
  .object({
    datos: z
      .object({
        usuario: z
          .object({
            id: z.string().uuid(),
            nombre: z.string(),
            negocio: z.string(),
            correo: z.string().email(),
            rol: z.literal('MERCHANT'),
            zonaHoraria: z.string(),
          })
          .strict(),
        sesion: z
          .object({
            tokenAcceso: z.string().min(1),
            tokenRenovacion: z.string().min(1),
            accesoExpiraEn: z.string().refine(esFechaIsoUtcValida),
            renovacionExpiraEn: z.string().refine(esFechaIsoUtcValida),
            dispositivoId: z.string().uuid(),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();

const respuestaErrorSchema = z
  .object({
    error: z
      .object({
        codigo: z.string(),
        mensaje: z.string(),
        detalles: z.unknown().optional(),
      })
      .strict(),
  })
  .strict();

const respuestaRenovacionSchema = z
  .object({
    datos: z
      .object({
        tokenAcceso: z.string().refine((valor) => valor.trim().length > 0),
        accesoExpiraEn: z.string().refine(esFechaIsoUtcValida),
        tokenRenovacion: z
          .string()
          .refine((valor) => valor.trim().length > 0)
          .optional(),
        renovacionExpiraEn: z.string().refine(esFechaIsoUtcValida).optional(),
      })
      .strict()
      .refine((d) => Boolean(d.tokenRenovacion) === Boolean(d.renovacionExpiraEn)),
  })
  .strict();

// AM-48/RF-01 CA6: la solicitud no crea cuenta y solo confirma que el envío fue aceptado.
const respuestaSolicitudVerificacionSchema = z
  .object({
    datos: z
      .object({
        mensaje: z.string().min(1),
      })
      .strict(),
  })
  .strict();

// RF-03 CA1/RN 5.5.3: solo se acepta la respuesta opaca exacta del contrato.
const respuestaSolicitudRecuperacionSchema = z
  .object({
    datos: z
      .object({
        mensaje: z.literal('Si el correo está registrado, recibirás un código.'),
      })
      .strict(),
  })
  .strict();

// RF-03 CA2: el comprobante opaco y su vencimiento solo se entregan tras confirmar el código.
const respuestaConfirmacionRecuperacionSchema = z
  .object({
    datos: z
      .object({
        comprobanteRecuperacion: z.string().trim().min(32).max(128),
        expiraEn: z.string().refine(esFechaIsoUtcValida),
      })
      .strict(),
  })
  .strict();

// AM-48/RF-01 CA6: el comprobante opaco solo vive en memoria hasta crear la cuenta.
const respuestaConfirmacionVerificacionSchema = z
  .object({
    datos: z
      .object({
        comprobanteVerificacion: z.string().trim().min(32).max(128),
      })
      .strict(),
  })
  .strict();

type CredencialesPendientes =
  | ({ modo: 'password' } & LoginForm)
  | { modo: 'google'; idToken: string; correoHint?: string; negocio?: string };

export type ResultadoAutenticacionGoogle =
  | ResultadoAutenticacion
  | { tipo: 'requiereRegistro'; perfilGoogle: { nombre: string; correo: string } };

export type ResultadoAutenticacion =
  | { tipo: 'exito' }
  | { tipo: 'credencialesIncorrectas' }
  | { tipo: 'otraSesionActiva' }
  | { tipo: 'dispositivoEnUso' }
  | { tipo: 'sesionRevocada' }
  | { tipo: 'bloqueado'; reintentarEnSegundos?: number }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type ResultadoRenovacion =
  | {
      tipo: 'exito';
      tokenAcceso: string;
      accesoExpiraEn: string;
      tokenRenovacion?: string;
      renovacionExpiraEn?: string;
    }
  | { tipo: 'requiereLogin' }
  | { tipo: 'sesionRevocada' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

// RF-01 CA1-CA4: el registro comparte la salida de login y mapea solo sus conflictos.
export type ResultadoRegistro =
  | { tipo: 'exito' }
  | { tipo: 'correoYaRegistrado' }
  | { tipo: 'comprobanteVencido' }
  | { tipo: 'servicioNoDisponible' }
  | { tipo: 'tokenExpoEnUso' }
  | { tipo: 'dispositivoEnUso' }
  | {
      tipo: 'datosInvalidos';
      campos?: CampoRegistroInvalido[];
      motivoSistema?: 'dispositivo' | 'zonaHoraria' | 'comprobante';
    }
  | { tipo: 'bloqueado'; reintentarEnSegundos?: number }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

// AM-48/RF-01 CA6: la solicitud solo puede terminar en envío aceptado o en un conflicto conocido.
export type ResultadoSolicitudVerificacion =
  | { tipo: 'exito' }
  | { tipo: 'correoYaRegistrado' }
  | { tipo: 'datosInvalidos' }
  | { tipo: 'servicioNoDisponible' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

// AM-48/RF-01 CA6: el comprobante se devuelve una sola vez y no se persiste en el móvil.
export type ResultadoConfirmacionVerificacion =
  | { tipo: 'exito'; comprobanteVerificacion: string }
  | { tipo: 'codigoInvalidoOVencido' }
  | { tipo: 'datosInvalidos' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type ResultadoSolicitudRecuperacion =
  | { tipo: 'exito' }
  | { tipo: 'datosInvalidos' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type ResultadoConfirmacionRecuperacion =
  | { tipo: 'exito'; comprobanteRecuperacion: string; expiraEn: string }
  | { tipo: 'codigoInvalidoOVencido' }
  | { tipo: 'datosInvalidos' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type ResultadoRestablecimientoContrasena =
  | { tipo: 'exito' }
  | { tipo: 'comprobanteInvalidoOVencido' }
  | { tipo: 'datosInvalidos' }
  | { tipo: 'limiteSolicitudes'; reintentarEnSegundos?: number }
  | { tipo: 'sinConexion' }
  | { tipo: 'errorTecnico' };

export type CampoRegistroInvalido = keyof DatosRegistroForm;

const camposRegistroInvalidos = new Set<CampoRegistroInvalido>([
  'nombre',
  'negocio',
  'contrasena',
  'confirmarContrasena',
  'aceptaPolitica',
  'aceptaTerminos',
  'declaraMayoriaEdad',
]);

const detallesValidacionSchema = z.array(
  z
    .object({
      campo: z.string(),
    })
    .passthrough(),
);

function extraerDatosInvalidos(detalles: unknown): Extract<
  ResultadoRegistro,
  { tipo: 'datosInvalidos' }
> {
  const validacion = detallesValidacionSchema.safeParse(detalles);
  if (!validacion.success) return { tipo: 'datosInvalidos' };

  const campos = [
    ...new Set(
      validacion.data
        .map(({ campo }) => campo)
        .filter((campo): campo is CampoRegistroInvalido =>
          camposRegistroInvalidos.has(campo as CampoRegistroInvalido),
        ),
    ),
  ];
  const camposSistema = new Set(validacion.data.map(({ campo }) => campo));
  const motivoSistema = camposSistema.has('dispositivoId')
    ? ('dispositivo' as const)
    : camposSistema.has('zonaHoraria')
      ? ('zonaHoraria' as const)
      : camposSistema.has('comprobanteVerificacion')
        ? ('comprobante' as const)
        : undefined;

  if (campos.length === 0 && motivoSistema === undefined) return { tipo: 'datosInvalidos' };
  return {
    tipo: 'datosInvalidos',
    ...(campos.length > 0 ? { campos } : {}),
    ...(motivoSistema ? { motivoSistema } : {}),
  };
}

function leerRetryAfter(valor: unknown): number | undefined {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= 0 ? Math.ceil(valor) : undefined;
  }
  if (typeof valor !== 'string') return undefined;

  const valorLimpio = valor.trim();
  if (!valorLimpio) return undefined;
  const segundos = Number(valorLimpio);
  if (Number.isFinite(segundos) && segundos >= 0) return Math.ceil(segundos);

  const fecha = Date.parse(valorLimpio);
  if (Number.isFinite(fecha) && new Date(fecha).toUTCString() === valorLimpio) {
    return Math.max(0, Math.ceil((fecha - Date.now()) / 1000));
  }
  return undefined;
}

function mapearError(error: unknown): ResultadoAutenticacion {
  if (!isAxiosError(error)) {
    return { tipo: 'errorTecnico' };
  }
  if (!error.response) {
    return { tipo: 'sinConexion' };
  }

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) {
    return { tipo: 'errorTecnico' };
  }

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 401 && codigo === 'credenciales_invalidas') {
    return { tipo: 'credencialesIncorrectas' };
  }
  // RF-07 CA5: el contrato define 401 sesion_revocada. La detección real durante la
  // sincronización sigue pendiente del contrato /sync aprobado; aquí solo se mapea el código.
  if (error.response.status === 401 && codigo === 'sesion_revocada') {
    return { tipo: 'sesionRevocada' };
  }
  if (error.response.status === 409 && codigo === 'otra_sesion_activa') {
    return { tipo: 'otraSesionActiva' };
  }
  if (error.response.status === 409 && codigo === 'dispositivo_en_uso') {
    return { tipo: 'dispositivoEnUso' };
  }
  if (error.response.status === 429) {
    const reintentarEnSegundos = leerRetryAfter(error.response.headers['retry-after']);
    if (codigo === 'acceso_bloqueado') {
      return { tipo: 'bloqueado', reintentarEnSegundos };
    }
    if (codigo === 'limite_solicitudes') {
      return { tipo: 'limiteSolicitudes', reintentarEnSegundos };
    }
  }
  return { tipo: 'errorTecnico' };
}

function mapearErrorRenovacion(error: unknown): ResultadoRenovacion {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 401 && codigo === 'sesion_revocada') {
    return { tipo: 'sesionRevocada' };
  }
  if (
    error.response.status === 401 &&
    (codigo === 'token_invalido' || codigo === 'token_vencido')
  ) {
    return { tipo: 'requiereLogin' };
  }
  if (error.response.status === 429 && codigo === 'limite_solicitudes') {
    return {
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: leerRetryAfter(error.response.headers['retry-after']),
    };
  }
  return { tipo: 'errorTecnico' };
}

function mapearErrorRegistro(error: unknown): ResultadoRegistro {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  // RF-01 CA2: el cuerpo de error solo aporta el código; nunca se registran valores del formulario.
  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 409 && codigo === 'correo_ya_registrado') {
    return { tipo: 'correoYaRegistrado' };
  }
  // Enmienda A1: conflicto de tokenExpo sin exponer el dispositivo ajeno.
  if (error.response.status === 409 && codigo === 'token_expo_en_uso') {
    return { tipo: 'tokenExpoEnUso' };
  }
  if (error.response.status === 409 && codigo === 'dispositivo_en_uso') {
    return { tipo: 'dispositivoEnUso' };
  }
  // AM-48: el comprobante venció, se usó o no corresponde al correo verificado.
  if (error.response.status === 400 && codigo === 'codigo_invalido_o_vencido') {
    return { tipo: 'comprobanteVencido' };
  }
  if (error.response.status === 503 && codigo === 'servicio_no_disponible') {
    return { tipo: 'servicioNoDisponible' };
  }
  // RF-01 CA1/CA3: solo se aceptan nombres de campos conocidos; nunca valores ni mensajes remotos.
  if (error.response.status === 400 && codigo === 'datos_invalidos') {
    return extraerDatosInvalidos(cuerpo.data.error.detalles);
  }
  if (error.response.status === 429) {
    const reintentarEnSegundos = leerRetryAfter(error.response.headers['retry-after']);
    if (codigo === 'acceso_bloqueado') {
      return { tipo: 'bloqueado', reintentarEnSegundos };
    }
    if (codigo === 'limite_solicitudes') {
      return { tipo: 'limiteSolicitudes', reintentarEnSegundos };
    }
  }
  return { tipo: 'errorTecnico' };
}

function mapearErrorSolicitudVerificacion(error: unknown): ResultadoSolicitudVerificacion {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 409 && codigo === 'correo_ya_registrado') {
    return { tipo: 'correoYaRegistrado' };
  }
  if (error.response.status === 400 && codigo === 'datos_invalidos') {
    return { tipo: 'datosInvalidos' };
  }
  if (error.response.status === 503 && codigo === 'servicio_no_disponible') {
    return { tipo: 'servicioNoDisponible' };
  }
  if (error.response.status === 429 && codigo === 'limite_solicitudes') {
    return {
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: leerRetryAfter(error.response.headers['retry-after']),
    };
  }
  return { tipo: 'errorTecnico' };
}

function mapearErrorConfirmacionVerificacion(error: unknown): ResultadoConfirmacionVerificacion {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 400 && codigo === 'codigo_invalido_o_vencido') {
    return { tipo: 'codigoInvalidoOVencido' };
  }
  if (error.response.status === 400 && codigo === 'datos_invalidos') {
    return { tipo: 'datosInvalidos' };
  }
  if (error.response.status === 429 && codigo === 'limite_solicitudes') {
    return {
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: leerRetryAfter(error.response.headers['retry-after']),
    };
  }
  return { tipo: 'errorTecnico' };
}

function mapearErrorRecuperacion(
  error: unknown,
  etapa: 'solicitar' | 'confirmar' | 'restablecer',
):
  | ResultadoSolicitudRecuperacion
  | ResultadoConfirmacionRecuperacion
  | ResultadoRestablecimientoContrasena {
  if (!isAxiosError(error)) return { tipo: 'errorTecnico' };
  if (!error.response) return { tipo: 'sinConexion' };

  const cuerpo = respuestaErrorSchema.safeParse(error.response.data);
  if (!cuerpo.success) return { tipo: 'errorTecnico' };

  const { codigo } = cuerpo.data.error;
  if (error.response.status === 400 && codigo === 'datos_invalidos') {
    return { tipo: 'datosInvalidos' };
  }
  if (
    etapa === 'confirmar' &&
    error.response.status === 400 &&
    codigo === 'codigo_invalido_o_vencido'
  ) {
    return { tipo: 'codigoInvalidoOVencido' };
  }
  if (
    etapa === 'restablecer' &&
    error.response.status === 400 &&
    codigo === 'comprobante_invalido_o_vencido'
  ) {
    return { tipo: 'comprobanteInvalidoOVencido' };
  }
  if (error.response.status === 429 && codigo === 'limite_solicitudes') {
    return {
      tipo: 'limiteSolicitudes',
      reintentarEnSegundos: leerRetryAfter(error.response.headers['retry-after']),
    };
  }
  return { tipo: 'errorTecnico' };
}

class AuthService {
  private credencialesPendientes: CredencialesPendientes | null = null;

  async iniciarSesion(credenciales: LoginForm): Promise<ResultadoAutenticacion> {
    const resultado = await this.solicitarLogin(credenciales, false);
    this.credencialesPendientes =
      resultado.tipo === 'otraSesionActiva' ? { modo: 'password', ...credenciales } : null;
    return resultado;
  }

  async iniciarSesionGoogle(datos: {
    idToken: string;
    correoHint?: string;
    negocio?: string;
  }): Promise<ResultadoAutenticacionGoogle> {
    const resultado = await this.solicitarLoginGoogle(datos, false);
    this.credencialesPendientes =
      resultado.tipo === 'otraSesionActiva' ? { modo: 'google', ...datos } : null;
    return resultado;
  }

  async confirmarCambioDispositivo(): Promise<ResultadoAutenticacion> {
    if (!this.credencialesPendientes) {
      return { tipo: 'errorTecnico' };
    }

    const resultado: ResultadoAutenticacion =
      this.credencialesPendientes.modo === 'google'
        ? ((await this.solicitarLoginGoogle(this.credencialesPendientes, true)) as ResultadoAutenticacion)
        : await this.solicitarLogin(this.credencialesPendientes, true);
    if (resultado.tipo === 'exito' || resultado.tipo === 'credencialesIncorrectas') {
      this.credencialesPendientes = null;
    }
    return resultado;
  }

  cancelarCambioDispositivo(): void {
    // RF-07 CA4: cancelar descarta la contraseña en memoria y no hace otra petición.
    this.credencialesPendientes = null;
  }

  async renovarSesion(tokenRenovacion: string): Promise<ResultadoRenovacion> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(obtenerUrlEndpoint('/api/v1/auth/renovar'), undefined, {
        headers: { Authorization: `Bearer ${tokenRenovacion}` },
      });
      const validacion = respuestaRenovacionSchema.safeParse(respuesta.data);
      if (!validacion.success) return { tipo: 'errorTecnico' };
      return { tipo: 'exito', ...validacion.data.datos };
    } catch (error) {
      return mapearErrorRenovacion(error);
    }
  }

  // AM-48/RF-01 CA6: el envío solo se reporta exitoso cuando la API confirma la aceptación SMTP.
  async solicitarCodigoVerificacion(correo: string): Promise<ResultadoSolicitudVerificacion> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(
        obtenerUrlEndpoint('/api/v1/auth/registro/verificacion/solicitar'),
        { correo },
      );
      const validacion = respuestaSolicitudVerificacionSchema.safeParse(respuesta.data);
      return validacion.success ? { tipo: 'exito' } : { tipo: 'errorTecnico' };
    } catch (error) {
      return mapearErrorSolicitudVerificacion(error);
    }
  }

  // AM-48/RF-01 CA6: el comprobante se mantiene solo en memoria y no se registra.
  async confirmarCodigoVerificacion(
    correo: string,
    codigo: string,
  ): Promise<ResultadoConfirmacionVerificacion> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(
        obtenerUrlEndpoint('/api/v1/auth/registro/verificacion/confirmar'),
        { correo, codigo },
      );
      const validacion = respuestaConfirmacionVerificacionSchema.safeParse(respuesta.data);
      if (!validacion.success) return { tipo: 'errorTecnico' };
      return {
        tipo: 'exito',
        comprobanteVerificacion: validacion.data.datos.comprobanteVerificacion,
      };
    } catch (error) {
      return mapearErrorConfirmacionVerificacion(error);
    }
  }

  // RF-03 CA1/CA4: solicitud online con salida indistinguible y sin persistencia local.
  async solicitarRecuperacion(correo: string): Promise<ResultadoSolicitudRecuperacion> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(
        obtenerUrlEndpoint('/api/v1/auth/recuperacion/solicitar'),
        { correo },
      );
      const validacion = respuestaSolicitudRecuperacionSchema.safeParse(respuesta.data);
      return respuesta.status === 202 && validacion.success
        ? { tipo: 'exito' }
        : { tipo: 'errorTecnico' };
    } catch (error) {
      return mapearErrorRecuperacion(error, 'solicitar') as ResultadoSolicitudRecuperacion;
    }
  }

  // RF-03 CA2/CA4: confirma el código sin enviar todavía una contraseña.
  async confirmarCodigoRecuperacion(
    correo: string,
    codigo: string,
  ): Promise<ResultadoConfirmacionRecuperacion> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(
        obtenerUrlEndpoint('/api/v1/auth/recuperacion/confirmar'),
        { correo, codigo },
      );
      const validacion = respuestaConfirmacionRecuperacionSchema.safeParse(respuesta.data);
      if (respuesta.status !== 200 || !validacion.success) return { tipo: 'errorTecnico' };
      return { tipo: 'exito', ...validacion.data.datos };
    } catch (error) {
      return mapearErrorRecuperacion(error, 'confirmar') as ResultadoConfirmacionRecuperacion;
    }
  }

  // RF-03 CA2/CA3: 204 no inicia sesión y retira cualquier credencial local residual.
  async restablecerContrasena(
    comprobanteRecuperacion: string,
    nuevaContrasena: string,
    confirmarContrasena: string,
  ): Promise<ResultadoRestablecimientoContrasena> {
    try {
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(
        obtenerUrlEndpoint('/api/v1/auth/recuperacion/restablecer'),
        { comprobanteRecuperacion, nuevaContrasena, confirmarContrasena },
      );
      if (respuesta.status !== 204) return { tipo: 'errorTecnico' };

      const limpieza = await limpiarSesionSeguraVerificada();
      if (limpieza.tipo !== 'limpiada') {
        // RF-03 CA3/RF-04: una limpieza parcial bloquea globalmente el acceso a credenciales.
        emitirErrorLimpieza();
      }
      return { tipo: 'exito' };
    } catch (error) {
      return mapearErrorRecuperacion(
        error,
        'restablecer',
      ) as ResultadoRestablecimientoContrasena;
    }
  }

  // RF-01 CA1/CA4: registro publico, siempre MERCHANT; la sesion se guarda como en login.
  async registrar(datos: RegistroForm): Promise<ResultadoRegistro> {
    try {
      const dispositivoId = await obtenerDispositivoIdRegistro(datos.correo);
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(obtenerUrlEndpoint('/api/v1/auth/registro'), {
        ...datos,
        // RF-01/RN 5.5.1: zona horaria de la cuenta, Ecuador UTC-5 por defecto.
        zonaHoraria: 'America/Guayaquil',
        dispositivoId,
        tokenExpo: null,
      });
      const validacion = respuestaLoginSchema.safeParse(respuesta.data);
      if (!validacion.success || validacion.data.datos.sesion.dispositivoId !== dispositivoId) {
        return { tipo: 'errorTecnico' };
      }

      await guardarDispositivoIdCuenta(datos.correo, dispositivoId);
      await guardarAutenticacionSegura(
        validacion.data.datos.sesion,
        validacion.data.datos.usuario,
      );
      return { tipo: 'exito' };
    } catch (error) {
      return mapearErrorRegistro(error);
    }
  }

  private async solicitarLogin(
    credenciales: LoginForm,
    confirmarCambioDispositivo: boolean,
  ): Promise<ResultadoAutenticacion> {
    try {
      const dispositivoId = await obtenerDispositivoIdLogin(credenciales.correo);
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(obtenerUrlEndpoint('/api/v1/auth/login'), {
        correo: credenciales.correo,
        contrasena: credenciales.contrasena,
        dispositivoId,
        tokenExpo: null,
        ...(confirmarCambioDispositivo ? { confirmar_cambio_dispositivo: true } : {}),
      });
      const validacion = respuestaLoginSchema.safeParse(respuesta.data);
      if (!validacion.success || validacion.data.datos.sesion.dispositivoId !== dispositivoId) {
        return { tipo: 'errorTecnico' };
      }

      await guardarDispositivoIdCuenta(credenciales.correo, dispositivoId);
      await guardarAutenticacionSegura(
        validacion.data.datos.sesion,
        validacion.data.datos.usuario,
      );
      return { tipo: 'exito' };
    } catch (error) {
      return mapearError(error);
    }
  }

  private async solicitarLoginGoogle(
    datos: { idToken: string; correoHint?: string; negocio?: string },
    confirmarCambioDispositivo: boolean,
  ): Promise<ResultadoAutenticacionGoogle> {
    try {
      const claveDispositivo = datos.correoHint?.trim().toLowerCase() || 'google';
      const dispositivoId = await obtenerDispositivoIdLogin(claveDispositivo);
      const cliente = crearClienteApi();
      const respuesta = await cliente.post(obtenerUrlEndpoint('/api/v1/auth/google'), {
        idToken: datos.idToken,
        dispositivoId,
        tokenExpo: null,
        ...(datos.negocio ? { negocio: datos.negocio, zonaHoraria: 'America/Guayaquil' } : {}),
        ...(confirmarCambioDispositivo ? { confirmar_cambio_dispositivo: true } : {}),
      });

      const cuerpo = respuesta.data as {
        datos?:
          | { requiereRegistro: true; perfilGoogle: { nombre: string; correo: string } }
          | {
              requiereRegistro?: false;
              usuario: z.infer<typeof respuestaLoginSchema>['datos']['usuario'];
              sesion: z.infer<typeof respuestaLoginSchema>['datos']['sesion'];
            };
      };

      if (cuerpo?.datos && 'requiereRegistro' in cuerpo.datos && cuerpo.datos.requiereRegistro) {
        return { tipo: 'requiereRegistro', perfilGoogle: cuerpo.datos.perfilGoogle };
      }

      const validacion = respuestaLoginSchema.safeParse({
        datos: cuerpo?.datos
          ? {
              usuario: (cuerpo.datos as { usuario: unknown }).usuario,
              sesion: (cuerpo.datos as { sesion: unknown }).sesion,
            }
          : undefined,
      });
      if (!validacion.success || validacion.data.datos.sesion.dispositivoId !== dispositivoId) {
        return { tipo: 'errorTecnico' };
      }

      await guardarDispositivoIdCuenta(validacion.data.datos.usuario.correo, dispositivoId);
      await guardarAutenticacionSegura(
        validacion.data.datos.sesion,
        validacion.data.datos.usuario,
      );
      return { tipo: 'exito' };
    } catch (error) {
      return mapearError(error);
    }
  }
}

export const authService = new AuthService();
