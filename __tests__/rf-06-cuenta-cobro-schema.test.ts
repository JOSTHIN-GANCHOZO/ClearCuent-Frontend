import { describe, expect, test } from '@jest/globals';

import { cuentaCobroFormularioSchema } from '@/features/cuenta/schemas/cuentaCobro.schema';

const VALIDO = {
  banco: 'Banco Pichincha',
  tipoCuenta: 'Ahorros',
  numeroCuenta: '0001234567',
  titular: 'María González',
};

const erroresDe = (entrada: unknown) => {
  const resultado = cuentaCobroFormularioSchema.safeParse(entrada);
  expect(resultado.success).toBe(false);
  if (resultado.success) throw new Error('se_esperaba_invalido');
  return Object.fromEntries(
    resultado.error.issues.map((problema) => [String(problema.path[0]), problema.message]),
  );
};

describe('RF-06 CA1/RNF-03 — esquema de cuenta de cobro', () => {
  test('RF-06 CA1: acepta los cuatro campos y recorta extremos', () => {
    const resultado = cuentaCobroFormularioSchema.safeParse({
      banco: '  Banco Pichincha  ',
      tipoCuenta: ' Ahorros ',
      numeroCuenta: ' 0001234567 ',
      titular: ' María González ',
    });

    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data).toEqual(VALIDO);
  });

  test('RF-06 CA1: conserva los ceros iniciales del número de cuenta', () => {
    const resultado = cuentaCobroFormularioSchema.safeParse({ ...VALIDO, numeroCuenta: '000123' });
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.numeroCuenta).toBe('000123');
  });

  test.each(['banco', 'tipoCuenta', 'numeroCuenta', 'titular'] as const)(
    'RF-06 CA1: %s es obligatorio y no admite solo espacios',
    (campo) => {
      expect(erroresDe({ ...VALIDO, [campo]: '   ' })).toHaveProperty(campo);
      expect(erroresDe({ ...VALIDO, [campo]: undefined })).toHaveProperty(campo);
    },
  );

  test.each([
    ['banco', 120],
    ['tipoCuenta', 50],
    ['numeroCuenta', 80],
    ['titular', 160],
  ] as const)('RF-06 CA1: %s admite hasta %i caracteres y rechaza uno más', (campo, maximo) => {
    const exacto = cuentaCobroFormularioSchema.safeParse({ ...VALIDO, [campo]: 'a'.repeat(maximo) });
    expect(exacto.success).toBe(true);

    const excedido = cuentaCobroFormularioSchema.safeParse({
      ...VALIDO,
      [campo]: 'a'.repeat(maximo + 1),
    });
    expect(excedido.success).toBe(false);
  });

  test.each(['banco', 'tipoCuenta', 'numeroCuenta', 'titular'] as const)(
    'RF-06 CA1: %s rechaza el carácter NUL',
    (campo) => {
      expect(erroresDe({ ...VALIDO, [campo]: `dato\u0000extra` })).toHaveProperty(campo);
    },
  );

  test('RF-06 CA1: rechaza campos faltantes del formulario', () => {
    const errores = erroresDe({});
    expect(Object.keys(errores).sort()).toEqual(
      ['banco', 'numeroCuenta', 'tipoCuenta', 'titular'].sort(),
    );
  });

  test('RF-06 RNF-03: el banco solo admite letras y espacios', () => {
    const resultado = cuentaCobroFormularioSchema.safeParse({
      ...VALIDO,
      banco: 'Banco 123',
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toBe('El banco solo admite letras y espacios.');
    }
    expect(cuentaCobroFormularioSchema.safeParse({ ...VALIDO, banco: 'Banco del Pacífico' }).success).toBe(
      true,
    );
  });

  test('RF-06 RNF-03: el titular no acepta números', () => {
    const resultado = cuentaCobroFormularioSchema.safeParse({
      ...VALIDO,
      titular: 'María González 2',
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toBe('El titular no puede contener números.');
    }
  });
});
