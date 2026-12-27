import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { z } from 'zod';

import { listarCuentasCobroLocal } from '@/db/cuentasCobro.repository';
import {
  guardarConfigRecordatoriosLocal,
  guardarRecordatorioLocal,
  listarRecordatoriosPorCuotaLocal,
  obtenerConfigRecordatoriosLocal,
  obtenerDatosCuotaParaRecordatorio,
  type ConfigRecordatoriosServidor,
  type ConfiguracionRecordatorios,
  type RecordatorioItem,
  type RecordatorioServidor,
} from '@/db/recordatorios.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { hayConexion } from '@/services/conexion.service';
import { listarCuentasCobroOnline } from '@/services/cuentasCobro.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';

const configServidorSchema = z
  .object({
    id: z.string().uuid(),
    usuario_id: z.string().uuid(),
    dias_antes: z.number().int().min(1).max(7),
    aviso_dia_vencimiento: z.boolean(),
    frecuencia_mora: z.number().int().min(1).max(7),
    max_recordatorios: z.number().int().min(1).max(10),
    hora_envio: z.string(),
    plantilla_mensaje: z.string(),
    creado_en: z.string(),
    actualizado_en: z.string(),
  })
  .strict();

const respuestaConfigSchema = z.object({ configuracion: configServidorSchema }).strict();

export type EntradaConfigRecordatorios = {
  diasAntes: number;
  avisoDiaVencimiento: boolean;
  frecuenciaMora: number;
  maxRecordatorios: number;
  horaEnvio: string;
  plantillaMensaje: string;
};

const aDominio = (c: ConfigRecordatoriosServidor): ConfiguracionRecordatorios => ({
  id: c.id,
  diasAntes: c.dias_antes,
  avisoDiaVencimiento: c.aviso_dia_vencimiento,
  frecuenciaMora: c.frecuencia_mora,
  maxRecordatorios: c.max_recordatorios,
  horaEnvio: c.hora_envio.slice(0, 5),
  plantillaMensaje: c.plantilla_mensaje,
});

// RF-40: obtiene la configuración del servidor y actualiza la copia local.
export async function obtenerConfigRecordatoriosOnline(): Promise<ConfiguracionRecordatorios> {
  const api = crearClienteAutenticado();
  const respuesta = await api.get('/api/v1/config-recordatorios', {
    reintentoSesionAutorizado: true,
  });
  const { configuracion } = respuestaConfigSchema.parse(respuesta.data);
  await guardarConfigRecordatoriosLocal(configuracion);
  return aDominio(configuracion);
}

// RF-40 CA1-CA4/RN 5.6.7: guarda la configuración online y la refleja localmente.
export async function guardarConfigRecordatoriosOnline(
  entrada: EntradaConfigRecordatorios,
): Promise<ConfiguracionRecordatorios> {
  const api = crearClienteAutenticado();
  const respuesta = await api.put(
    '/api/v1/config-recordatorios',
    {
      dias_antes: entrada.diasAntes,
      aviso_dia_vencimiento: entrada.avisoDiaVencimiento,
      frecuencia_mora: entrada.frecuenciaMora,
      max_recordatorios: entrada.maxRecordatorios,
      hora_envio: entrada.horaEnvio,
      plantilla_mensaje: entrada.plantillaMensaje.trim(),
    },
    { reintentoSesionAutorizado: true },
  );
  const { configuracion } = respuestaConfigSchema.parse(respuesta.data);
  await guardarConfigRecordatoriosLocal(configuracion);
  return aDominio(configuracion);
}

// RF-07 CA1: solicita permiso de notificaciones y registra el token Expo Push del dispositivo.
export async function registrarTokenPushActual(): Promise<string | null> {
  try {
    const permisosActuales = await Notifications.getPermissionsAsync();
    let estado = permisosActuales.status;
    if (estado !== 'granted') {
      const solicitado = await Notifications.requestPermissionsAsync();
      estado = solicitado.status;
    }
    if (estado !== 'granted') return null;

    const { data: token } = await Notifications.getExpoPushTokenAsync();
    if (!token) return null;

    const api = crearClienteAutenticado();
    await api.put(
      '/api/v1/auth/dispositivo/token-push',
      { token_expo: token },
      { reintentoSesionAutorizado: true },
    );
    return token;
  } catch {
    // En simulador o sin proyecto EAS configurado no se bloquea la sesión.
    return null;
  }
}

const recordatorioServidorSchema = z
  .object({
    id: z.string().uuid(),
    usuario_id: z.string().uuid(),
    cuota_id: z.string().uuid(),
    fecha_envio: z.string(),
    canal: z.enum(['push', 'whatsapp']),
    estado: z.enum(['pendiente', 'enviado', 'iniciado', 'cancelado']),
    creado_en: z.string(),
    actualizado_en: z.string(),
  })
  .strict();

export type ResultadoWhatsApp =
  | { tipo: 'iniciado'; mensaje: string }
  | { tipo: 'sinConexion' }
  | { tipo: 'sinTelefono'; clienteId: string | null }
  | { tipo: 'sinWhatsapp'; mensaje: string }
  | { tipo: 'noEncontrado' };

// RF-42 CA1: arma el mensaje desde la plantilla e incluye todas las cuentas de cobro vigentes.
export async function construirMensajeWhatsApp(cuotaId: string): Promise<{
  mensaje: string;
  telefono: string | null;
  clienteId: string | null;
} | null> {
  const [datos, config, cuentasLocales, cuentasOnline, perfil] = await Promise.all([
    obtenerDatosCuotaParaRecordatorio(cuotaId),
    obtenerConfigRecordatoriosLocal(),
    listarCuentasCobroLocal().catch(() => []),
    listarCuentasCobroOnline().catch(() => null),
    obtenerPerfilSeguro().catch(() => null),
  ]);
  if (!datos) return null;

  const cuentas = cuentasOnline?.tipo === 'exito' ? cuentasOnline.cuentas : cuentasLocales;

  const nombreComercio =
    perfil?.tipo === 'perfil'
      ? perfil.perfil.negocio.trim() || perfil.perfil.nombre.trim() || 'ClearCuent'
      : 'ClearCuent';

  const textoCuentas =
    cuentas.length > 0
      ? cuentas
          .map(
            (c, i) =>
              `${i + 1}. ${c.banco} (${c.tipoCuenta}) - ${c.numeroCuenta} · Titular: ${c.titular}`,
          )
          .join('\n')
      : 'Solicita los datos de transferencia al comerciante.';

  let plantillaBase = config.plantillaMensaje.includes('{negocio}')
    ? config.plantillaMensaje
    : `*{negocio}*\n*Recordatorio de pago*\n\n${config.plantillaMensaje}`;
  if (cuentas.length > 0 && !plantillaBase.includes('{cuentas}')) {
    plantillaBase = `${plantillaBase}\n\n*Cuentas para transferir:*\n{cuentas}`;
  }

  const mensaje = plantillaBase
    .replace(/\{negocio\}/g, nombreComercio)
    .replace(/\{cliente\}/g, datos.clienteNombre)
    .replace(/\{saldo\}/g, formatearDinero(datos.saldoCuota))
    .replace(/\{cuota\}/g, String(datos.numeroCuota))
    .replace(/\{fecha\}/g, formatearFechaVisible(datos.fechaVencimiento))
    .replace(/\{cuentas\}/g, textoCuentas);

  return {
    mensaje,
    telefono: datos.clienteTelefono,
    clienteId: datos.clienteId,
  };
}

// RF-43 CA2: consulta online con respaldo local.
export async function listarRecordatoriosCuota(cuotaId: string): Promise<RecordatorioItem[]> {
  try {
    if (await hayConexion()) {
      const api = crearClienteAutenticado();
      const respuesta = await api.get(`/api/v1/cuotas/${cuotaId}/recordatorios`, {
        reintentoSesionAutorizado: true,
      });
      const { recordatorios } = z
        .object({ recordatorios: z.array(recordatorioServidorSchema) })
        .parse(respuesta.data);
      for (const rec of recordatorios) {
        await guardarRecordatorioLocal(rec as RecordatorioServidor);
      }
    }
  } catch {
    // Si falla la red se conserva el historial local.
  }
  return listarRecordatoriosPorCuotaLocal(cuotaId);
}

// RF-42 CA1-CA6 / RF-43 CA4 / AM-46: WhatsApp manual solo con conexión.
export async function iniciarRecordatorioWhatsApp(cuotaId: string): Promise<ResultadoWhatsApp> {
  if (!(await hayConexion())) {
    return { tipo: 'sinConexion' };
  }
  const datos = await construirMensajeWhatsApp(cuotaId);
  if (!datos) return { tipo: 'noEncontrado' };

  const telefonoLimpio = (datos.telefono ?? '').replace(/[^\d]/g, '');
  if (!telefonoLimpio) {
    return { tipo: 'sinTelefono', clienteId: datos.clienteId };
  }

  const url = `https://wa.me/${telefonoLimpio}?text=${encodeURIComponent(datos.mensaje)}`;
  try {
    const soportado = await Linking.canOpenURL(url);
    if (!soportado) {
      return { tipo: 'sinWhatsapp', mensaje: datos.mensaje };
    }
    await Linking.openURL(url);
  } catch {
    return { tipo: 'sinWhatsapp', mensaje: datos.mensaje };
  }

  try {
    const api = crearClienteAutenticado();
    const respuesta = await api.post(
      '/api/v1/recordatorios',
      { cuota_id: cuotaId },
      { reintentoSesionAutorizado: true },
    );
    const { recordatorio } = z
      .object({ recordatorio: recordatorioServidorSchema })
      .parse(respuesta.data);
    await guardarRecordatorioLocal(recordatorio as RecordatorioServidor);
  } catch {
    // El chat ya se abrió; si falla el registro posterior no se marca offline como iniciado.
  }
  return { tipo: 'iniciado', mensaje: datos.mensaje };
}
