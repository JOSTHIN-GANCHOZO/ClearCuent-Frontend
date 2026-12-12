import { z } from 'zod';

// RF-40 CA3: hora permitida 08:00 a 20:00, anticipación/mora 1..7, máximo 1..10.
export const configRecordatoriosSchema = z.object({
  diasAntes: z.number().int().min(1, 'Mínimo 1 día.').max(7, 'Máximo 7 días.'),
  avisoDiaVencimiento: z.boolean(),
  frecuenciaMora: z.number().int().min(1, 'Mínimo 1 día.').max(7, 'Máximo 7 días.'),
  maxRecordatorios: z.number().int().min(1, 'Mínimo 1 aviso.').max(10, 'Máximo 10 avisos.'),
  horaEnvio: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Formato HH:MM inválido.')
    .refine((valor) => {
      const [h, m] = valor.split(':').map(Number);
      const minutos = (h ?? 0) * 60 + (m ?? 0);
      return minutos >= 8 * 60 && minutos <= 20 * 60;
    }, 'El horario permitido es de 08:00 a 20:00.'),
  plantillaMensaje: z
    .string()
    .trim()
    .min(1, 'La plantilla no puede estar vacía.')
    .max(2000, 'Máximo 2000 caracteres.'),
});

export type ConfigRecordatoriosFormulario = z.infer<typeof configRecordatoriosSchema>;
