import { describe, expect, test } from '@jest/globals';

import { ventaCreditoSchema } from '@/features/ventas/schemas/ventaCredito.schema';

const BASE = {
  clienteId: '11111111-1111-4111-8111-111111111111',
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  pagoInicial: 0,
  numeroCuotas: 2,
  frecuencia: 'mensual' as const,
  fechaPrimeraCuota: '2026-12-10',
};

describe('RF-15/RF-17 — esquema de venta a crédito', () => {
  test.each([
    ['sin cliente', { clienteId: '' }, 'clienteId'],
    ['sin ítems', { items: [] }, 'items'],
    ['cantidad cero', { items: [{ concepto: 'Producto', cantidad: 0, precioUnitario: 500 }] }, 'items'],
    ['precio cero', { items: [{ concepto: 'Producto', cantidad: 1, precioUnitario: 0 }] }, 'items'],
  ])('RF-15 CA2/CA3 y RF-17 CA1: validación instantánea rechaza %s', (_caso, cambio, campo) => {
    const resultado = ventaCreditoSchema.safeParse({ ...BASE, ...cambio });
    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues.some((i) => i.path[0] === campo)).toBe(true);
  });

  test.each([0, 13])('RF-17 CA2: rechaza %s cuotas', (numeroCuotas) => {
    expect(ventaCreditoSchema.safeParse({ ...BASE, numeroCuotas }).success).toBe(false);
  });

  test('RF-17 CA4: pago inicial positivo exige método', () => {
    const resultado = ventaCreditoSchema.safeParse({ ...BASE, pagoInicial: 100 });
    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: ['metodoPago'] }),
    ]));
  });

  test.each([1000, 1001])('RF-17 CA5: rechaza pago inicial igual o mayor al total (%s)', (pagoInicial) => {
    expect(ventaCreditoSchema.safeParse({ ...BASE, pagoInicial, metodoPago: 'efectivo' }).success).toBe(false);
  });

  test('RF-17 CA3: acepta frecuencia y fecha válidas', () => {
    expect(ventaCreditoSchema.safeParse(BASE).success).toBe(true);
  });

  test('RF-17 CA3: rechaza una fecha calendario imposible', () => {
    expect(ventaCreditoSchema.safeParse({ ...BASE, fechaPrimeraCuota: '2026-02-30' }).success)
      .toBe(false);
  });

  test.each([
    ['cantidad no segura', { cantidad: Number.MAX_SAFE_INTEGER + 1, precioUnitario: 1 }],
    ['precio no seguro', { cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER + 1 }],
    ['desborde de multiplicación', { cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER }],
  ])('RF-15 CA1/CA3: rechaza %s', (_caso, item) => {
    expect(ventaCreditoSchema.safeParse({ ...BASE, items: [{ concepto: 'Producto', ...item }] }).success)
      .toBe(false);
  });

  test('RF-15 CA1: rechaza desborde de la suma de subtotales', () => {
    const items = [
      { concepto: 'Producto A', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER },
      { concepto: 'Producto B', cantidad: 1, precioUnitario: 1 },
    ];
    expect(ventaCreditoSchema.safeParse({ ...BASE, items }).success).toBe(false);
  });
});
