import { z } from 'zod';

const correoRecuperacionSchema = z
  .string()
  .transform((valor) => valor.trim().toLowerCase())
  .superRefine((valor, contexto) => {
    if (valor.length === 0) {
      contexto.addIssue({ code: 'custom', message: 'Ingresa tu correo.' });
      return;
    }
    if (valor.length > 254) {
      contexto.addIssue({
        code: 'custom',
        message: 'El correo no puede superar 254 caracteres.',
      });
      return;
    }
    if (!z.email().safeParse(valor).success) {
      contexto.addIssue({ code: 'custom', message: 'Ingresa un correo válido.' });
    }
  });

// RF-03 CA1/RN 5.5.3: el primer paso valida sin revelar si el correo existe.
export const solicitudRecuperacionSchema = z
  .object({
    correo: correoRecuperacionSchema,
  })
  .strict();

export type SolicitudRecuperacionForm = z.infer<typeof solicitudRecuperacionSchema>;

export const nuevaContrasenaRecuperacionSchema = z
  .string()
  .refine((valor) => [...valor].length >= 10, 'La contraseña aún no cumple todos los requisitos.')
  .refine((valor) => [...valor].length <= 64, 'La contraseña aún no cumple todos los requisitos.')
  .refine(
    (valor) => !/\p{Cc}/u.test(valor),
    'La contraseña aún no cumple todos los requisitos.',
  )
  .refine((valor) => /\p{Lu}/u.test(valor), 'La contraseña aún no cumple todos los requisitos.')
  .refine((valor) => /\p{Ll}/u.test(valor), 'La contraseña aún no cumple todos los requisitos.')
  .refine((valor) => /\p{N}/u.test(valor), 'La contraseña aún no cumple todos los requisitos.')
  .refine(
    (valor) => /[\p{P}\p{S}]/u.test(valor),
    'La contraseña aún no cumple todos los requisitos.',
  );

// RF-03 CA2/RN 5.5.4: código y contraseña siguen exactamente el contrato móvil aprobado.
export const codigoRecuperacionSchema = z
  .object({
    codigo: z.string().trim().regex(/^\d{6}$/, 'Ingresa los 6 dígitos.'),
  })
  .strict();

export type CodigoRecuperacionForm = z.infer<typeof codigoRecuperacionSchema>;

export const restablecimientoContrasenaSchema = z
  .object({
    nuevaContrasena: z.string().min(1, 'Ingresa una nueva contraseña.'),
    confirmarContrasena: z.string().min(1, 'Confirma tu nueva contraseña.'),
  })
  .strict()
  .superRefine((entrada, contexto) => {
    const contrasena = nuevaContrasenaRecuperacionSchema.safeParse(entrada.nuevaContrasena);
    if (!contrasena.success && entrada.nuevaContrasena.length > 0) {
      contexto.addIssue({
        code: 'custom',
        path: ['nuevaContrasena'],
        message:
          [...entrada.nuevaContrasena].length > 64
            ? 'La contraseña no puede superar 64 caracteres.'
            : 'La contraseña aún no cumple todos los requisitos.',
      });
    }
    if (
      entrada.confirmarContrasena.length > 0 &&
      entrada.confirmarContrasena !== entrada.nuevaContrasena
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['confirmarContrasena'],
        message: 'Las contraseñas no coinciden.',
      });
    }
  });

// RF-03 CA2: el tercer paso solo envía la contraseña nueva y su confirmación.
export type RestablecimientoContrasenaForm = z.infer<typeof restablecimientoContrasenaSchema>;

export const REQUISITOS_CONTRASENA_RECUPERACION = [
  { etiqueta: 'Al menos 10 caracteres', cumple: (valor: string) => [...valor].length >= 10 },
  { etiqueta: 'Una letra mayúscula', cumple: (valor: string) => /\p{Lu}/u.test(valor) },
  { etiqueta: 'Una letra minúscula', cumple: (valor: string) => /\p{Ll}/u.test(valor) },
  { etiqueta: 'Un número', cumple: (valor: string) => /\p{N}/u.test(valor) },
  { etiqueta: 'Un símbolo', cumple: (valor: string) => /[\p{P}\p{S}]/u.test(valor) },
] as const;
