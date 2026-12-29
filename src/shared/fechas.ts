import { format, parseISO } from 'date-fns';

// RES-08/RN 5.2.7: la fecha de negocio es YYYY-MM-DD en la zona horaria de la cuenta,
// no en la del dispositivo. Se calcula offline con el perfil persistido localmente.
export function fechaNegocioEnZona(fecha: Date, zonaHoraria: string): string {
  try {
    // `en-CA` con formatToParts evita depender de un formato de locale específico.
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: zonaHoraria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(fecha);
    const valor = (tipo: 'year' | 'month' | 'day'): string | undefined =>
      partes.find((parte) => parte.type === tipo)?.value;
    const anio = valor('year');
    const mes = valor('month');
    const dia = valor('day');
    if (!anio || !mes || !dia) throw new Error('fecha_negocio_invalida');
    return `${anio}-${mes}-${dia}`;
  } catch (error) {
    // R-2/VTA-04: una zona IANA inválida no debe abortar con un RangeError crudo.
    if (error instanceof RangeError) throw new Error('zona_horaria_invalida');
    throw error;
  }
}

const MESES_CORTOS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

// RF-19: fecha visible dd/MM/aaaa para listas y detalle.
export function formatearFechaVisible(fecha: string): string {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
}

// Formato legible «28 ene 2027» calculado desde YYYY-MM-DD sin desplazamientos de zona.
export function formatearFechaCorta(fecha: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim());
  if (!match) return fecha;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return fecha;
  return `${dia} ${MESES_CORTOS[mes - 1]} ${anio}`;
}

export function esHoyEnZona(fecha: string, zonaHoraria = 'America/Guayaquil', ahora = new Date()): boolean {
  try {
    return fecha.trim() === fechaNegocioEnZona(ahora, zonaHoraria);
  } catch {
    return false;
  }
}
