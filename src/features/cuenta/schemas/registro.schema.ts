import { z } from 'zod';

// RF-01 CA3/RN 5.5.4: mismas reglas y mensajes que backend/src/schemas/registro.schema.ts.
const contrasenaSchema = z
  .string()
  .refine((valor) => [...valor].length >= 10, 'La contraseña debe tener al menos 10 caracteres')
  .refine((valor) => [...valor].length <= 128, 'La contraseña debe tener como máximo 128 caracteres')
  .refine((valor) => /\p{Lu}/u.test(valor), 'La contraseña debe incluir una mayúscula')
  .refine((valor) => /\p{Ll}/u.test(valor), 'La contraseña debe incluir una minúscula')
  .refine((valor) => /\p{N}/u.test(valor), 'La contraseña debe incluir un número')
  .refine((valor) => /[\p{P}\p{S}]/u.test(valor), 'La contraseña debe incluir un símbolo');

// RF-01 CA3: la interfaz indica qué requisito falta sin revelar la contraseña escrita.
export const REGLAS_CONTRASENA = [
  {
    etiqueta: 'Al menos 10 caracteres',
    cumple: (valor: string) => [...valor].length >= 10,
  },
  {
    etiqueta: 'Una letra mayúscula',
    cumple: (valor: string) => /\p{Lu}/u.test(valor),
  },
  {
    etiqueta: 'Una letra minúscula',
    cumple: (valor: string) => /\p{Ll}/u.test(valor),
  },
  {
    etiqueta: 'Un número',
    cumple: (valor: string) => /\p{N}/u.test(valor),
  },
  {
    etiqueta: 'Un símbolo',
    cumple: (valor: string) => /[\p{P}\p{S}]/u.test(valor),
  },
] as const;

// RF-01 CA5: estructura técnica de las aceptaciones; sin URL ni texto legal (RF-54 pendiente).
export const registroSchema = z
  .object({
    nombre: z
      .string()
      .trim()
      .min(1, 'Ingresa tu nombre.')
      .max(120, 'El nombre no puede superar 120 caracteres.'),
    negocio: z
      .string()
      .trim()
      .min(1, 'Ingresa el nombre de tu negocio.')
      .max(160, 'El nombre del negocio no puede superar 160 caracteres.'),
    correo: z
      .string()
      .trim()
      .toLowerCase()
      .email('Ingresa un correo electrónico válido.')
      .max(254, 'El correo no puede superar 254 caracteres.'),
    contrasena: contrasenaSchema,
    // Mensaje UX adicional: el contrato solo define «Las contraseñas no coinciden».
    confirmarContrasena: z.string().min(1, 'Confirma tu contraseña.'),
    aceptaPolitica: z
      .boolean()
      .refine((valor) => valor === true, 'Debes aceptar la política de privacidad'),
    aceptaTerminos: z
      .boolean()
      .refine((valor) => valor === true, 'Debes aceptar los términos de uso'),
    declaraMayoriaEdad: z
      .boolean()
      .refine((valor) => valor === true, 'Debes declarar que eres mayor de edad'),
  })
  .strict()
  .refine((entrada) => entrada.contrasena === entrada.confirmarContrasena, {
    path: ['confirmarContrasena'],
    error: 'Las contraseñas no coinciden',
  });

export type RegistroForm = z.infer<typeof registroSchema>;
