import { z } from 'zod';

// RF-06 CA1/CA3/RNF-03: validación de cliente alineada con el servidor en
// obligatoriedad, máximos y NUL. Además, por indicación de producto (07/12/2026)
// el banco solo admite letras y espacios y el titular no admite números; el
// servidor sigue aceptando texto libre, así que la app es más estricta al alta y
// edición. Se conservan ceros y formato (trim no altera el número).
const campoBanco = z
  .string()
  .trim()
  .min(1, 'Ingresa el banco.')
  .max(120, 'El banco no puede superar 120 caracteres.')
  .refine((valor) => !valor.includes('\u0000'), 'El banco contiene caracteres no permitidos.')
  .refine(
    (valor) => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]+$/.test(valor),
    'El banco solo admite letras y espacios.',
  );

const campoTipoCuenta = z
  .string()
  .trim()
  .min(1, 'Ingresa el tipo de cuenta.')
  .max(50, 'El tipo de cuenta no puede superar 50 caracteres.')
  .refine(
    (valor) => !valor.includes('\u0000'),
    'El tipo de cuenta contiene caracteres no permitidos.',
  );

const campoNumeroCuenta = z
  .string()
  .trim()
  .min(1, 'Ingresa el número de cuenta.')
  .max(80, 'El número de cuenta no puede superar 80 caracteres.')
  .refine(
    (valor) => !valor.includes('\u0000'),
    'El número de cuenta contiene caracteres no permitidos.',
  );

const campoTitular = z
  .string()
  .trim()
  .min(1, 'Ingresa el titular.')
  .max(160, 'El titular no puede superar 160 caracteres.')
  .refine((valor) => !valor.includes('\u0000'), 'El titular contiene caracteres no permitidos.')
  .refine((valor) => !/\d/.test(valor), 'El titular no puede contener números.');

export const cuentaCobroFormularioSchema = z.object({
  banco: campoBanco,
  tipoCuenta: campoTipoCuenta,
  numeroCuenta: campoNumeroCuenta,
  titular: campoTitular,
});

export type DatosCuentaCobro = z.infer<typeof cuentaCobroFormularioSchema>;

export type CampoCuentaCobro = keyof DatosCuentaCobro;
