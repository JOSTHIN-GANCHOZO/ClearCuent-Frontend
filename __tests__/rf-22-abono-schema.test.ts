import { describe, expect, test } from '@jest/globals';
import { abonoSchema } from '@/features/abonos/schemas/abono.schema';

const base = { ventaId: '11111111-1111-4111-8111-111111111111', monto: 1, fecha: '2026-12-05', metodoPago: 'efectivo' as const };

describe('RF-22 — validación del abono', () => {
  test.each([0, -1, 1.5])('RF-22 CA1: rechaza monto inválido %s', (monto) => expect(abonoSchema.safeParse({ ...base, monto }).success).toBe(false));
  test('RF-22 CA2: solo acepta efectivo o transferencia', () => expect(abonoSchema.safeParse({ ...base, metodoPago: 'tarjeta' }).success).toBe(false));
  test('RF-22 CA2: referencia es opcional y se limita a 120 caracteres', () => {
    expect(abonoSchema.safeParse(base).success).toBe(true);
    expect(abonoSchema.safeParse({ ...base, metodoPago: 'transferencia', referencia: 'x'.repeat(121) }).success).toBe(false);
  });
});
