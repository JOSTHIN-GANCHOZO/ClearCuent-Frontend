import { describe, expect, test } from '@jest/globals';

import { ventaContadoSchema } from '@/features/ventas/schemas/ventaContado.schema';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const BASE = {
  clienteId: CLIENTE,
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  metodoPago: 'efectivo' as const,
};

describe('RF-16 — esquema de venta al contado', () => {
  test('RF-16 CA2: el cliente es obligatorio (acepta UUID válido y rechaza ausencia)', () => {
    const { clienteId: _omitido, ...sinCliente } = BASE;
    expect(ventaContadoSchema.safeParse(sinCliente).success).toBe(false);
    expect(ventaContadoSchema.safeParse(BASE).success).toBe(true);
  });

  test('RF-16 CA2: rechaza un cliente que no es UUID', () => {
    const resultado = ventaContadoSchema.safeParse({ ...BASE, clienteId: 'no-es-uuid' });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.some((i) => i.path[0] === 'clienteId')).toBe(true);
    }
  });

  test('RF-16 CA1: el método de pago es obligatorio', () => {
    const { metodoPago: _omitido, ...sinMetodo } = BASE;
    const resultado = ventaContadoSchema.safeParse(sinMetodo);
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.some((i) => i.path[0] === 'metodoPago')).toBe(true);
    }
  });

  test.each(['tarjeta', 'otro', 'EFECTIVO'])('RF-16 CA5: rechaza el método %s', (metodoPago) => {
    expect(ventaContadoSchema.safeParse({ ...BASE, metodoPago }).success).toBe(false);
  });

  test.each(['efectivo', 'transferencia'] as const)(
    'RF-16 CA5: acepta el método %s',
    (metodoPago) => {
      expect(ventaContadoSchema.safeParse({ ...BASE, metodoPago }).success).toBe(true);
    },
  );

  test('RF-16 CA3: la referencia es opcional, se recorta y admite hasta 120 caracteres', () => {
    expect(ventaContadoSchema.safeParse({ ...BASE, referencia: 'REF-1' }).success).toBe(true);
    const recortada = ventaContadoSchema.parse({ ...BASE, referencia: '  REF-1  ' });
    expect(recortada.referencia).toBe('REF-1');
    expect(ventaContadoSchema.safeParse({ ...BASE, referencia: 'a'.repeat(121) }).success).toBe(false);
  });

  test('RF-16 CA1: rechaza una venta sin ítems', () => {
    const resultado = ventaContadoSchema.safeParse({ ...BASE, items: [] });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.some((i) => i.path[0] === 'items')).toBe(true);
    }
  });

  test.each([
    ['concepto vacío', { concepto: '   ', cantidad: 1, precioUnitario: 500 }],
    ['cantidad cero', { concepto: 'Producto', cantidad: 0, precioUnitario: 500 }],
    ['precio cero', { concepto: 'Producto', cantidad: 1, precioUnitario: 0 }],
    ['precio no seguro', { concepto: 'Producto', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER + 1 }],
  ])('RF-15 CA1/CA2 y RF-16 CA1: rechaza un ítem con %s', (_caso, item) => {
    expect(ventaContadoSchema.safeParse({ ...BASE, items: [item] }).success).toBe(false);
  });

  test('H-1/VTA-04: acepta cantidad 2147483647 (máximo INTEGER de PostgreSQL)', () => {
    expect(
      ventaContadoSchema.safeParse({
        ...BASE,
        items: [{ concepto: 'Producto', cantidad: 2147483647, precioUnitario: 1 }],
      }).success,
    ).toBe(true);
  });

  test('H-1/VTA-04: rechaza cantidad 2147483648 (excede el máximo)', () => {
    const resultado = ventaContadoSchema.safeParse({
      ...BASE,
      items: [{ concepto: 'Producto', cantidad: 2147483648, precioUnitario: 1 }],
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.some((i) => i.path[0] === 'items')).toBe(true);
    }
  });

  test('RF-15 CA1/CA3: rechaza desborde de multiplicación del total', () => {
    const resultado = ventaContadoSchema.safeParse({
      ...BASE,
      items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER }],
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.some((i) => i.path[0] === 'items')).toBe(true);
    }
  });

  test('RF-15 CA1/CA3: rechaza desborde de la suma de subtotales', () => {
    const resultado = ventaContadoSchema.safeParse({
      ...BASE,
      items: [
        { concepto: 'A', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER },
        { concepto: 'B', cantidad: 1, precioUnitario: 1 },
      ],
    });
    expect(resultado.success).toBe(false);
  });
});
