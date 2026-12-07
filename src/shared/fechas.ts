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

// RF-19: fecha visible dd/MM/aaaa para listas y detalle.
export function formatearFechaVisible(fecha: string): string {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
}
