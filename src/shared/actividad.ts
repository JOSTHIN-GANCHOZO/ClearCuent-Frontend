import { differenceInCalendarDays, format, parseISO } from 'date-fns';

// Etiqueta breve de la última actividad comercial del cliente.
export const etiquetaActividad = (fecha: string | null): string => {
  if (!fecha) return 'Sin movimientos';
  const dias = differenceInCalendarDays(new Date(), parseISO(fecha));
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 7) return `Hace ${dias} días`;
  return format(parseISO(fecha), 'dd/MM/yyyy');
};
