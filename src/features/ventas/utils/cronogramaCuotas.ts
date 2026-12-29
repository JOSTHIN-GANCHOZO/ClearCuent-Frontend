import { addDays, addMonths, format, getDaysInMonth, parseISO, setDate } from 'date-fns';

import { fechaNegocioEnZona } from '@/shared/fechas';

export type Frecuencia = 'semanal' | 'quincenal' | 'mensual';
export type CuotaCalculada = { numero: number; fechaVencimiento: string; monto: number };

// RF-17 CA3: sugiere la primera cuota contando desde hoy según la frecuencia.
// semanal +7, quincenal +15, mensual mismo día del mes siguiente (o último).
export function siguienteFechaPago(
  frecuencia: Frecuencia,
  desde: Date = new Date(),
  zonaHoraria?: string,
): string {
  const base = zonaHoraria ? parseISO(fechaNegocioEnZona(desde, zonaHoraria)) : desde;
  const fecha =
    frecuencia === 'semanal'
      ? addDays(base, 7)
      : frecuencia === 'quincenal'
        ? addDays(base, 15)
        : addMonths(base, 1);
  return format(fecha, 'yyyy-MM-dd');
}

export function calcularCronograma(total: number, pagoInicial: number, numeroCuotas: number, frecuencia: Frecuencia, primeraFecha: string): CuotaCalculada[] {
  const financiado = total - pagoInicial;
  if (!Number.isSafeInteger(financiado) || financiado <= 0 || numeroCuotas < 1 || numeroCuotas > 12) throw new Error('condiciones_invalidas');
  const base = Math.floor(financiado / numeroCuotas);
  const primera = parseISO(primeraFecha);
  const diaOriginal = primera.getDate();
  return Array.from({ length: numeroCuotas }, (_, indice) => {
    let fecha = primera;
    if (frecuencia === 'semanal') fecha = addDays(primera, indice * 7);
    if (frecuencia === 'quincenal') fecha = addDays(primera, indice * 15);
    if (frecuencia === 'mensual') {
      const mes = addMonths(primera, indice);
      fecha = setDate(mes, Math.min(diaOriginal, getDaysInMonth(mes)));
    }
    return { numero: indice + 1, fechaVencimiento: format(fecha, 'yyyy-MM-dd'), monto: indice === numeroCuotas - 1 ? financiado - base * (numeroCuotas - 1) : base };
  });
}
