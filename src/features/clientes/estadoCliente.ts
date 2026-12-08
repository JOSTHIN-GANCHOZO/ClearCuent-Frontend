import { differenceInCalendarDays, parseISO } from 'date-fns';

// RF-13 CA1-CA2: clasificación local del estado del cliente. Es una función pura
// para poder recalcularla al cambiar el día sin volver a consultar la base.
// La ventana personalizada depende de RF-40 (aún no implementado): `diasAnticipacion`
// llega siempre en `null` desde el ViewModel.

export type EstadoCliente = 'en_mora' | 'por_vencer' | 'al_dia' | 'pendiente_configuracion';

export type ClasificacionCliente = { estado: EstadoCliente; detalle: string };

export type ProximaCuotaCliente = { fecha: string; numero: number; pendiente: number };

export type EntradaEstadoCliente = {
  /** Fecha de negocio YYYY-MM-DD en la zona de la cuenta. */
  hoy: string;
  proximaCuota: ProximaCuotaCliente | null;
  tieneCuotaVencida: boolean;
  datosIncompletos: boolean;
  /** Días de aviso configurados (RF-40); `null` mientras no exista configuración. */
  diasAnticipacion: number | null;
};

export const ETIQUETA_ESTADO_CLIENTE: Record<EstadoCliente, string> = {
  en_mora: 'En mora',
  por_vencer: 'Por vencer',
  al_dia: 'Al día',
  pendiente_configuracion: 'Por confirmar',
};

// RF-13 CA2/AM-11: prioridad mora → por vencer → al día. Sin configuración de
// aviso (RF-40) no se fija 3 como preferencia: hoy o mañana entran en cualquier
// ventana válida, entre 2 y 7 días queda pendiente de configuración y más de 7
// días (o sin deuda) es al día. Los datos incompletos (saldo sin cronograma)
// impiden asegurar el estado y también quedan pendientes de confirmar.
export function clasificarEstadoCliente({
  hoy,
  proximaCuota,
  tieneCuotaVencida,
  datosIncompletos,
  diasAnticipacion,
}: EntradaEstadoCliente): ClasificacionCliente {
  // Se trabaja con fechas civiles: `parseISO` no convierte a medianoche UTC.
  const diasHastaProxima = proximaCuota
    ? differenceInCalendarDays(parseISO(proximaCuota.fecha), parseISO(hoy))
    : null;

  // Prioridad 1: cualquier vencimiento anterior a hoy, aunque la cuota sea parcial.
  if (tieneCuotaVencida || (diasHastaProxima !== null && diasHastaProxima < 0)) {
    return { estado: 'en_mora', detalle: 'Tiene una cuota vencida sin pagar.' };
  }

  if (datosIncompletos) {
    return {
      estado: 'pendiente_configuracion',
      detalle: 'Hay un saldo pendiente sin cuotas programadas.',
    };
  }

  // Sin deuda (ni próxima cuota) siempre está al día.
  if (diasHastaProxima === null) {
    return { estado: 'al_dia', detalle: 'Sin cuotas pendientes.' };
  }

  if (diasAnticipacion !== null) {
    // Prioridad 2: con ventana configurada, vence dentro del anticipo inclusive.
    return diasHastaProxima <= Math.max(0, Math.floor(diasAnticipacion))
      ? { estado: 'por_vencer', detalle: 'La próxima cuota vence pronto.' }
      : { estado: 'al_dia', detalle: 'Sin vencimientos cercanos.' };
  }

  // Sin configuración: hoy o mañana vencen dentro de cualquier ventana válida
  // (RF-40 admite de 1 a 7 días). No se asume un valor por defecto.
  if (diasHastaProxima <= 1) {
    return { estado: 'por_vencer', detalle: 'La próxima cuota vence hoy o mañana.' };
  }
  if (diasHastaProxima <= 7) {
    return {
      estado: 'pendiente_configuracion',
      detalle: 'Falta configurar los días de aviso de recordatorios.',
    };
  }
  return { estado: 'al_dia', detalle: 'Sin vencimientos cercanos.' };
}
