import { describe, expect, test } from '@jest/globals';

import { calcularCronograma, siguienteFechaPago } from '@/features/ventas/utils/cronogramaCuotas';

describe('RF-18 — cronograma móvil', () => {
  test('RF-18 CA1: 100,00 en 3 cuotas redondea 3333/3333/3334', () => {
    expect(calcularCronograma(10000, 0, 3, 'semanal', '2026-03-01').map((c) => c.monto))
      .toEqual([3333, 3333, 3334]);
  });

  test('RF-18 CA2: semanal y quincenal suman 7 y 15 días exactos', () => {
    expect(calcularCronograma(300, 0, 3, 'semanal', '2026-03-01').map((c) => c.fechaVencimiento))
      .toEqual(['2026-03-01', '2026-03-08', '2026-03-15']);
    expect(calcularCronograma(300, 0, 3, 'quincenal', '2026-03-01').map((c) => c.fechaVencimiento))
      .toEqual(['2026-03-01', '2026-03-16', '2026-03-31']);
  });

  test('RF-18 CA3: mensual conserva el día original y usa fin de mes', () => {
    expect(calcularCronograma(300, 0, 3, 'mensual', '2027-01-31').map((c) => c.fechaVencimiento))
      .toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  test('RF-18 CA4: no mueve una cuota que cae domingo', () => {
    expect(calcularCronograma(100, 0, 1, 'mensual', '2026-12-06')[0]?.fechaVencimiento)
      .toBe('2026-12-06');
  });

  test('RF-18 CA5: resta 10,00 antes de dividir 100,00 en cuatro', () => {
    expect(calcularCronograma(10000, 1000, 4, 'mensual', '2026-12-10').map((c) => c.monto))
      .toEqual([2250, 2250, 2250, 2250]);
  });

  test.each([0, -1])('RF-17 CA2: rechaza número de cuotas inválido %s', (numeroCuotas) => {
    expect(() => calcularCronograma(10000, 0, numeroCuotas, 'mensual', '2026-12-10'))
      .toThrow('condiciones_invalidas');
  });

  test('RF-18 CA2: rechaza una fecha calendario inválida', () => {
    expect(() => calcularCronograma(10000, 0, 2, 'mensual', '2026-02-30')).toThrow();
  });

  test('RF-17 CA3: sugiere la primera cuota contando desde la fecha indicada', () => {
    const desde = new Date(2026, 11, 6);
    expect(siguienteFechaPago('semanal', desde)).toBe('2026-12-13');
    expect(siguienteFechaPago('quincenal', desde)).toBe('2026-12-21');
    expect(siguienteFechaPago('mensual', desde)).toBe('2027-01-06');
  });

  test('RF-18 CA3: mensual desde fin de mes usa el último día', () => {
    expect(siguienteFechaPago('mensual', new Date(2027, 0, 31))).toBe('2027-02-28');
  });
});
