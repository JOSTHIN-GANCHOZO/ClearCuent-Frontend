import { describe, expect, test } from '@jest/globals';

import {
  clienteFormularioSchema,
  normalizarTelefono,
} from '@/features/clientes/schemas/cliente.schema';

describe('RF-09 CA1-CA2 — validación de clientes', () => {
  test('normaliza números nacionales de Ecuador y Estados Unidos a E.164', () => {
    expect(normalizarTelefono('0991234567', 'EC')).toBe('+593991234567');
    expect(normalizarTelefono('2025550123', 'US')).toBe('+12025550123');
  });

  test('rechaza un teléfono inválido y un nombre vacío', () => {
    expect(normalizarTelefono('123', 'EC')).toBeNull();
    expect(
      clienteFormularioSchema.safeParse({
        nombre: '   ',
        numeroNacional: '0991234567',
        direccion: '',
        notas: '',
      }).success,
    ).toBe(false);
  });

  test('aplica los máximos aprobados a nombre, dirección y notas', () => {
    expect(
      clienteFormularioSchema.safeParse({
        nombre: 'N'.repeat(121),
        numeroNacional: '0991234567',
        direccion: 'D'.repeat(301),
        notas: 'A'.repeat(1001),
      }).success,
    ).toBe(false);
  });
});
