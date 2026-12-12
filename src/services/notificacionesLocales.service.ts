import { addDays, format, parseISO, subDays } from 'date-fns';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { obtenerConfigRecordatoriosLocal } from '@/db/recordatorios.repository';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { formatearDinero } from '@/shared/dinero';
import { fechaNegocioEnZona } from '@/shared/fechas';

const VENTANA_DIAS = 30;
const MAXIMO_NOTIFICACIONES = 60;
const CANAL_RECORDATORIOS = 'recordatorios';

let manejadorConfigurado = false;

// Configura la visualización de notificaciones cuando la app está en primer plano.
export function configurarManejadorNotificaciones(): void {
  if (manejadorConfigurado) return;
  manejadorConfigurado = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

async function asegurarCanalAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_RECORDATORIOS, {
    name: 'Recordatorios de cobro',
    importance: 4 as Notifications.AndroidImportance,
    vibrationPattern: [0, 250, 250, 250],
  });
}

type CuotaProgramable = {
  cuota_id: string;
  venta_id: string;
  cliente_nombre: string | null;
  numero: number;
  fecha_vencimiento: string;
  monto: number;
  monto_pagado: number;
};

type AvisoProgramable = {
  cuotaId: string;
  ventaId: string;
  clienteNombre: string;
  numero: number;
  saldo: number;
  fechaDisparo: Date;
  esHoy: boolean;
};

const fechaHoraDisparo = (fechaYmd: string, horaEnvio: string): Date => {
  const [h, m] = horaEnvio.split(':').map(Number);
  const base = parseISO(fechaYmd);
  base.setHours(h ?? 9, m ?? 0, 0, 0);
  return base;
};

// RF-45 CA1-CA5: programa avisos locales por cuota (próximos 30 días, máx. 60).
export async function reconciliarNotificacionesLocales(): Promise<number> {
  try {
    configurarManejadorNotificaciones();
    const permisos = await Notifications.getPermissionsAsync();
    if (permisos.status !== 'granted') return 0;
    await asegurarCanalAndroid();

    await Notifications.cancelAllScheduledNotificationsAsync();

    const [db, usuarioId, config, perfil] = await Promise.all([
      obtenerBaseDatosLocal(),
      obtenerUsuarioIdActivo(),
      obtenerConfigRecordatoriosLocal(),
      obtenerPerfilSeguro().catch(() => null),
    ]);

    const hoy =
      perfil?.tipo === 'perfil'
        ? fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria)
        : format(new Date(), 'yyyy-MM-dd');
    const limite = format(addDays(parseISO(hoy), VENTANA_DIAS), 'yyyy-MM-dd');
    const ahora = new Date();

    const cuotas = await db.getAllAsync<CuotaProgramable>(
      `SELECT q.id AS cuota_id, q.venta_id, c.nombre AS cliente_nombre,
         q.numero, q.fecha_vencimiento, q.monto, q.monto_pagado
       FROM cuotas q
       JOIN ventas v ON v.id = q.venta_id AND v.usuario_id = q.usuario_id
       JOIN clientes c ON c.id = v.cliente_id AND c.usuario_id = v.usuario_id
       WHERE q.usuario_id = ?
         AND v.modalidad = 'credito'
         AND v.estado <> 'anulada'
         AND c.recordatorios_activos = 1
         AND q.monto_pagado < q.monto
         AND q.estado <> 'pagada'
       ORDER BY q.fecha_vencimiento ASC, q.numero ASC`,
      usuarioId,
    );

    const avisos: AvisoProgramable[] = [];
    for (const q of cuotas) {
      const saldo = Math.max(0, Number(q.monto) - Number(q.monto_pagado));
      if (saldo <= 0) continue;
      const clienteNombre = q.cliente_nombre ?? 'Cliente';

      const fechaAnticipada = format(
        subDays(parseISO(q.fecha_vencimiento), config.diasAntes),
        'yyyy-MM-dd',
      );
      if (fechaAnticipada >= hoy && fechaAnticipada <= limite) {
        const disparo = fechaHoraDisparo(fechaAnticipada, config.horaEnvio);
        if (disparo > ahora) {
          avisos.push({
            cuotaId: q.cuota_id,
            ventaId: q.venta_id,
            clienteNombre,
            numero: Number(q.numero),
            saldo,
            fechaDisparo: disparo,
            esHoy: false,
          });
        }
      }

      if (
        config.avisoDiaVencimiento &&
        q.fecha_vencimiento >= hoy &&
        q.fecha_vencimiento <= limite
      ) {
        const disparo = fechaHoraDisparo(q.fecha_vencimiento, config.horaEnvio);
        if (disparo > ahora) {
          avisos.push({
            cuotaId: q.cuota_id,
            ventaId: q.venta_id,
            clienteNombre,
            numero: Number(q.numero),
            saldo,
            fechaDisparo: disparo,
            esHoy: true,
          });
        }
      }
    }

    avisos.sort((a, b) => a.fechaDisparo.getTime() - b.fechaDisparo.getTime());
    const seleccionados = avisos.slice(0, MAXIMO_NOTIFICACIONES);

    for (const aviso of seleccionados) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: aviso.esHoy ? 'Cuota vence hoy' : 'Cuota próxima a vencer',
          body: `${aviso.clienteNombre} · Cuota #${aviso.numero} (${formatearDinero(aviso.saldo)})`,
          data: { cuotaId: aviso.cuotaId, ventaId: aviso.ventaId },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: aviso.fechaDisparo,
          ...(Platform.OS === 'android' ? { channelId: CANAL_RECORDATORIOS } : {}),
        },
      });
    }

    return seleccionados.length;
  } catch {
    // En Expo Go o sin permisos nativos no se interrumpe la operación principal.
    return 0;
  }
}
