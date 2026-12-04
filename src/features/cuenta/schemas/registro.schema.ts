import { z } from 'zod';

const normalizarTextoRegistro = (valor: string): string =>
  valor.normalize('NFC').trim().replace(/ +/g, ' ');

// RF-01 CA1: se conserva la escritura real del nombre (tildes y ñ), normalizando espacios.
export const nombreRegistroSchema = z
  .string()
  .transform(normalizarTextoRegistro)
  .superRefine((valor, contexto) => {
    if (valor.length === 0) {
      contexto.addIssue({ code: 'custom', message: 'Ingresa tu nombre y apellido.' });
      return;
    }
    if ([...valor].length > 120) {
      contexto.addIssue({
        code: 'custom',
        message: 'El nombre no puede superar 120 caracteres.',
      });
      return;
    }
    if (!/^[\p{L} ]+$/u.test(valor)) {
      contexto.addIssue({ code: 'custom', message: 'Usa únicamente letras y espacios.' });
      return;
    }
    if (valor.split(' ').length < 2) {
      contexto.addIssue({
        code: 'custom',
        message: 'Ingresa al menos un nombre y un apellido.',
      });
    }
  });

// RF-01 CA1: los nombres comerciales admiten números y signos habituales, pero no solo símbolos.
export const negocioRegistroSchema = z
  .string()
  .transform(normalizarTextoRegistro)
  .superRefine((valor, contexto) => {
    if (valor.length === 0) {
      contexto.addIssue({ code: 'custom', message: 'Ingresa el nombre de tu negocio.' });
      return;
    }
    if ([...valor].length < 2) {
      contexto.addIssue({
        code: 'custom',
        message: 'El nombre del negocio debe tener al menos 2 caracteres.',
      });
      return;
    }
    if ([...valor].length > 80) {
      contexto.addIssue({
        code: 'custom',
        message: 'El nombre del negocio no puede superar 80 caracteres.',
      });
      return;
    }
    if (!/^[\p{L}\p{N} &'.,/()-]+$/u.test(valor)) {
      contexto.addIssue({
        code: 'custom',
        message: 'El nombre del negocio contiene caracteres no permitidos.',
      });
      return;
    }
    if (!/\p{L}/u.test(valor)) {
      contexto.addIssue({
        code: 'custom',
        message: 'El nombre del negocio debe incluir al menos una letra.',
      });
    }
  });

// RF-01 CA3/RN 5.5.4: mismas reglas y mensajes que backend/src/schemas/registro.schema.ts.
export const contrasenaRegistroSchema = z
  .string()
  .refine((valor) => [...valor].length >= 10, 'La contraseña debe tener al menos 10 caracteres')
  .refine((valor) => [...valor].length <= 64, 'La contraseña debe tener como máximo 64 caracteres')
  .refine(
    (valor) => !/\p{Cc}/u.test(valor),
    'La contraseña no puede incluir saltos de línea ni caracteres de control',
  )
  .refine((valor) => /\p{Lu}/u.test(valor), 'La contraseña debe incluir una mayúscula')
  .refine((valor) => /\p{Ll}/u.test(valor), 'La contraseña debe incluir una minúscula')
  .refine((valor) => /\p{N}/u.test(valor), 'La contraseña debe incluir un número')
  .refine((valor) => /[\p{P}\p{S}]/u.test(valor), 'La contraseña debe incluir un símbolo');

const primerMensaje = (resultado: z.ZodSafeParseResult<string>): true | string =>
  resultado.success
    ? true
    : (resultado.error.issues[0]?.message ?? 'Revisa el valor ingresado.');

// RF-01 CA1/CA3: adaptadores para feedback inmediato de React Hook Form sin duplicar reglas.
export const validarNombreRegistro = (valor: string): true | string =>
  primerMensaje(nombreRegistroSchema.safeParse(valor));

export const validarNegocioRegistro = (valor: string): true | string =>
  primerMensaje(negocioRegistroSchema.safeParse(valor));

export const validarContrasenaRegistro = (valor: string): true | string =>
  primerMensaje(contrasenaRegistroSchema.safeParse(valor));

const correoSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Ingresa un correo electrónico válido.')
  .max(254, 'El correo no puede superar 254 caracteres.');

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

// AM-48/RF-01 CA6: el primer paso solo solicita el correo; no recibe contraseña ni datos.
export const correoVerificacionSchema = z
  .object({
    correo: correoSchema,
  })
  .strict();

export type CorreoVerificacionForm = z.infer<typeof correoVerificacionSchema>;

// AM-48/RF-01 CA6: el código se escribe como un único valor numérico de seis dígitos.
export const codigoVerificacionSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Ingresa los 6 dígitos.'),
  })
  .strict();

export type CodigoVerificacionForm = z.infer<typeof codigoVerificacionSchema>;

const datosRegistroBaseSchema = z
  .object({
    nombre: nombreRegistroSchema,
    negocio: negocioRegistroSchema,
    contrasena: contrasenaRegistroSchema,
    // Mensaje UX adicional: el contrato solo define «Las contraseñas no coinciden».
    confirmarContrasena: z.string().min(1, 'Confirma tu contraseña.'),
    // RF-01 CA5: estructura técnica de las aceptaciones; sin URL ni texto legal (RF-54 pendiente).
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
  .strict();

// AM-48/RF-01 CA6: el tercer paso valida únicamente los datos que se completan tras verificar.
export const datosRegistroSchema = datosRegistroBaseSchema.refine(
  (entrada) => entrada.contrasena === entrada.confirmarContrasena,
  {
    path: ['confirmarContrasena'],
    error: 'Las contraseñas no coinciden',
  },
);

export type DatosRegistroForm = z.infer<typeof datosRegistroSchema>;

// AM-48/RF-01 CA6: payload final; correo y comprobante los aporta el flujo verificado.
export const registroSchema = datosRegistroBaseSchema
  .extend({
    correo: correoSchema,
    comprobanteVerificacion: z.string().trim().min(32).max(128),
  })
  .refine((entrada) => entrada.contrasena === entrada.confirmarContrasena, {
    path: ['confirmarContrasena'],
    error: 'Las contraseñas no coinciden',
  });

export type RegistroForm = z.infer<typeof registroSchema>;
