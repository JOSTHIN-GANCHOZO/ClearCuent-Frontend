import { z } from 'zod';
import { format, isValid, parseISO } from 'date-fns';

const enteroSeguroPositivo = z
  .number()
  .refine((valor) => Number.isSafeInteger(valor) && valor > 0, 'Debe ser un entero positivo válido.');
const enteroSeguroNoNegativo = z
  .number()
  .refine((valor) => Number.isSafeInteger(valor) && valor >= 0, 'Debe ser un entero válido.');
// H-1/VTA-04: la cantidad no puede superar el máximo de INTEGER de PostgreSQL.
// El precio unitario y el total siguen acotados por el rango seguro de JavaScript.
const MAXIMO_CANTIDAD = 2147483647;
const cantidadVenta = enteroSeguroPositivo.refine(
  (valor) => valor <= MAXIMO_CANTIDAD,
  'La cantidad excede el máximo permitido.',
);

function esFechaCalendario(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const fechaInterpretada = parseISO(fecha);
  return isValid(fechaInterpretada) && format(fechaInterpretada, 'yyyy-MM-dd') === fecha;
}

export function calcularTotalSeguro(
  items: readonly { cantidad: number; precioUnitario: number }[],
): number | null {
  let total = 0;
  for (const item of items) {
    if (
      !Number.isSafeInteger(item.cantidad) ||
      item.cantidad <= 0 ||
      !Number.isSafeInteger(item.precioUnitario) ||
      item.precioUnitario <= 0 ||
      item.cantidad > Math.floor(Number.MAX_SAFE_INTEGER / item.precioUnitario)
    ) {
      return null;
    }
    const subtotal = item.cantidad * item.precioUnitario;
    if (total > Number.MAX_SAFE_INTEGER - subtotal) return null;
    total += subtotal;
  }
  return total;
}

export const itemVentaSchema = z.object({
  productoId: z.string().uuid().optional(),
  concepto: z.string().trim().min(1).max(160),
  cantidad: cantidadVenta,
  precioUnitario: enteroSeguroPositivo,
});
export const ventaCreditoSchema = z.object({
  clienteId: z.string().uuid(), items: z.array(itemVentaSchema).min(1), pagoInicial: enteroSeguroNoNegativo,
  metodoPago: z.enum(['efectivo', 'transferencia']).optional(), referencia: z.string().trim().max(120).optional(),
  comprobanteUri: z.string().trim().min(1).optional(),
  numeroCuotas: z.number().refine((valor) => Number.isSafeInteger(valor) && valor >= 1 && valor <= 12), frecuencia: z.enum(['semanal', 'quincenal', 'mensual']),
  fechaPrimeraCuota: z.string().refine(esFechaCalendario, 'Ingresa una fecha válida en formato YYYY-MM-DD.'),
}).superRefine((datos, contexto) => {
  const total = calcularTotalSeguro(datos.items);
  if (total === null) {
    contexto.addIssue({ code: 'custom', path: ['items'], message: 'El total excede el rango permitido.' });
    return;
  }
  if (datos.pagoInicial > 0 && !datos.metodoPago) contexto.addIssue({ code: 'custom', path: ['metodoPago'], message: 'Selecciona el método del pago inicial.' });
  if (datos.pagoInicial >= total) contexto.addIssue({ code: 'custom', path: ['pagoInicial'], message: datos.pagoInicial === total ? 'Para cobrar el total ahora, registra una venta al contado.' : 'El pago inicial no puede superar el total.' });
});
export type VentaCreditoFormulario = z.infer<typeof ventaCreditoSchema>;
