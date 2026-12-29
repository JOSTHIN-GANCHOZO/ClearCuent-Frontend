import { z } from 'zod';

import {
  calcularTotalSeguro,
  itemVentaSchema,
} from '@/features/ventas/schemas/ventaCredito.schema';

// RF-16 CA1/CA2/CA5: toda venta nueva al contado exige un cliente registrado y método de pago
// (efectivo o transferencia). La referencia y foto del comprobante son opcionales (RF-16 CA3).
export const ventaContadoSchema = z
  .object({
    clienteId: z.string().uuid('Selecciona un cliente para continuar.'),
    items: z.array(itemVentaSchema).min(1),
    metodoPago: z.enum(['efectivo', 'transferencia']),
    referencia: z.string().trim().max(120).optional(),
    comprobanteUri: z.string().trim().min(1).optional(),
  })
  .superRefine((datos, contexto) => {
    // RF-15 CA1/CA3: el total en centavos se calcula y valida con la lógica segura existente.
    if (calcularTotalSeguro(datos.items) === null) {
      contexto.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'El total excede el rango permitido.',
      });
    }
  });

export type VentaContadoFormulario = z.infer<typeof ventaContadoSchema>;
