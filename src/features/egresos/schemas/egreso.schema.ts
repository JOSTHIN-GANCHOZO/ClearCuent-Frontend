import { z } from 'zod';

const esFechaNegocioValida = (valor: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
};

export type TipoEgreso = 'gasto' | 'inversion';

// RF-28 CA1-CA2: tipo obligatorio (gasto | inversion), concepto no vacío y monto entero > 0.
export const egresoSchema = z.object({
  tipo: z.enum(['gasto', 'inversion']),
  concepto: z.string().trim().min(1, 'Ingresa un concepto.').max(160, 'Máximo 160 caracteres.'),
  monto: z
    .number()
    .int('Ingresa un monto válido.')
    .positive('El monto debe ser mayor que cero.')
    .max(Number.MAX_SAFE_INTEGER),
  fecha: z.string().refine(esFechaNegocioValida, 'Selecciona una fecha válida.'),
});

export type EgresoFormulario = z.infer<typeof egresoSchema>;

// RF-31 CA1: motivo obligatorio para anular un egreso.
export const anularEgresoSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(1, 'Ingresa el motivo de anulación.')
    .max(500, 'Máximo 500 caracteres.'),
});
