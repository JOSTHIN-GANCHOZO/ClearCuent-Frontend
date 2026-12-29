import { obtenerBaseDatosLocal } from '@/db/baseDatos';

export type EstadoOffline = {
  nivel: 'normal' | 'aviso' | 'bloqueado';
  diasSinSincronizar: number;
};

const MS_DIA = 86_400_000;
const DIAS_AVISO = 5;
const DIAS_BLOQUEO = 7;

// RF-08 CA1-CA4 / RN 5.6.10: aviso desde el día 5 sin sincronizar y bloqueo al día 7.
export async function obtenerEstadoOffline(): Promise<EstadoOffline> {
  try {
    const db = await obtenerBaseDatosLocal();
    const estado = await db.getFirstAsync<{ ultima_sincronizacion: string | null }>(
      'SELECT ultima_sincronizacion FROM estado_sync WHERE id = 1',
    );
    let referencia = estado?.ultima_sincronizacion ?? null;
    if (!referencia) {
      const primeraPendiente = await db.getFirstAsync<{ creado_en: string }>(
        'SELECT creado_en FROM cola_operaciones ORDER BY orden_local ASC LIMIT 1',
      );
      referencia = primeraPendiente?.creado_en ?? null;
    }
    if (!referencia) return { nivel: 'normal', diasSinSincronizar: 0 };

    const ms = Date.parse(referencia);
    if (!Number.isFinite(ms)) return { nivel: 'normal', diasSinSincronizar: 0 };
    const diasSinSincronizar = Math.max(0, Math.floor((Date.now() - ms) / MS_DIA));

    const nivel: EstadoOffline['nivel'] =
      diasSinSincronizar >= DIAS_BLOQUEO
        ? 'bloqueado'
        : diasSinSincronizar >= DIAS_AVISO
          ? 'aviso'
          : 'normal';

    return { nivel, diasSinSincronizar };
  } catch {
    return { nivel: 'normal', diasSinSincronizar: 0 };
  }
}

export async function exigirRegistroOfflinePermitido(): Promise<void> {
  try {
    const db = await obtenerBaseDatosLocal();
    const control = await db.getFirstAsync<{
      bloqueado_escritura: number;
      estado: string;
      titular: string;
    }>('SELECT bloqueado_escritura, estado, titular FROM control_operaciones WHERE id = 1');
    if (
      control &&
      (control.bloqueado_escritura === 1 ||
        control.titular !== 'movil' ||
        control.estado !== 'movil_activo')
    ) {
      throw new Error('control_en_web');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'control_en_web') {
      throw error;
    }
  }

  const { nivel } = await obtenerEstadoOffline();
  if (nivel === 'bloqueado') {
    throw new Error('bloqueo_offline_7_dias');
  }
}
