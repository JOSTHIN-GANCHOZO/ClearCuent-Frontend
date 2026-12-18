import { z } from 'zod';

export const abonoSchema = z.object({
  ventaId: z.string().uuid(),
  monto: z.number().int().positive().refine(Number.isSafeInteger),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((valor) => {
    const fecha = new Date(`${valor}T00:00:00.000Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
  }),
  metodoPago: z.enum(['efectivo', 'transferencia']),
  referencia: z.string().trim().max(120).optional(),
  comprobanteUri: z.string().trim().min(1).optional(),
});
export type AbonoFormulario = z.infer<typeof abonoSchema>;
