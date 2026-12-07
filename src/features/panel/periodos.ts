import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';

// RF-33: periodos del panel con rangos inclusivos YYYY-MM-DD en la zona de la
// cuenta. Supuesto documentado: la semana inicia lunes y termina domingo
// (convención Ecuador/Latinoamérica); el mes es el calendario completo.

export type PeriodoPanel = 'hoy' | 'semana' | 'mes' | 'personalizado';

export type RangoFechas = { desde: string; hasta: string };

export const PERIODOS_PANEL: { clave: PeriodoPanel; etiqueta: string }[] = [
  { clave: 'hoy', etiqueta: 'Hoy' },
  { clave: 'semana', etiqueta: 'Semana' },
  { clave: 'mes', etiqueta: 'Mes' },
  { clave: 'personalizado', etiqueta: 'Personalizado' },
];

const aFecha = (fecha: Date): string => format(fecha, 'yyyy-MM-dd');

// RF-33 CA1/CA2: rango inclusivo. «personalizado» usa las fechas elegidas por
// la persona; el ViewModel valida que desde <= hasta antes de consultar.
export function rangoDePeriodo(
  periodo: PeriodoPanel,
  hoy: string,
  personalizado: RangoFechas,
): RangoFechas {
  if (periodo === 'personalizado') return personalizado;
  const referencia = parseISO(hoy);
  switch (periodo) {
    case 'semana':
      return {
        // Semana ISO: lunes como primer día.
        desde: aFecha(startOfWeek(referencia, { weekStartsOn: 1 })),
        hasta: aFecha(endOfWeek(referencia, { weekStartsOn: 1 })),
      };
    case 'mes':
      return {
        desde: aFecha(startOfMonth(referencia)),
        hasta: aFecha(endOfMonth(referencia)),
      };
    default:
      return { desde: hoy, hasta: hoy };
  }
}

export function rangoValido(rango: RangoFechas): boolean {
  const formato = /^\d{4}-\d{2}-\d{2}$/;
  if (!formato.test(rango.desde) || !formato.test(rango.hasta)) return false;
  return rango.desde <= rango.hasta;
}

// RF-35 CA2: resumen legible del rango activo en formato local.
export function formatearRangoVisible(rango: RangoFechas): string {
  const visible = (fecha: string): string => {
    const parseada = parseISO(fecha);
    return Number.isNaN(parseada.getTime()) ? fecha : format(parseada, 'dd/MM/yyyy');
  };
  if (rango.desde === rango.hasta) return visible(rango.desde);
  return `${visible(rango.desde)} – ${visible(rango.hasta)}`;
}
