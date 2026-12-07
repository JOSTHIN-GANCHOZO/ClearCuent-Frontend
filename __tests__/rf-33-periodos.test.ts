import { describe, expect, test } from '@jest/globals';

import {
  formatearRangoVisible,
  PERIODOS_PANEL,
  rangoDePeriodo,
  rangoValido,
} from '@/features/panel/periodos';

describe('RF-33 — periodos del panel', () => {
  const personalizado = { desde: '2026-11-15', hasta: '2026-12-02' };

  test('RF-32 CA1/RF-33: el periodo Hoy es el propio día', () => {
    expect(rangoDePeriodo('hoy', '2026-12-09', personalizado)).toEqual({
      desde: '2026-12-09',
      hasta: '2026-12-09',
    });
  });

  test('RF-33 CA1: Semana va de lunes a domingo', () => {
    expect(rangoDePeriodo('semana', '2026-12-09', personalizado)).toEqual({
      desde: '2026-12-07',
      hasta: '2026-12-13',
    });
  });

  test('RF-33 CA1: un domingo pertenece a la semana que empezó el lunes anterior', () => {
    expect(rangoDePeriodo('semana', '2026-12-13', personalizado)).toEqual({
      desde: '2026-12-07',
      hasta: '2026-12-13',
    });
  });

  test('RF-33 CA1: Mes cubre el calendario completo', () => {
    expect(rangoDePeriodo('mes', '2026-12-09', personalizado)).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-31',
    });
  });

  test('RF-33 CA1: Mes respeta febrero bisiesto', () => {
    expect(rangoDePeriodo('mes', '2028-02-10', personalizado)).toEqual({
      desde: '2028-02-01',
      hasta: '2028-02-29',
    });
  });

  test('RF-33 CA2: el rango personalizado se usa tal cual, inclusivo', () => {
    expect(rangoDePeriodo('personalizado', '2026-12-09', personalizado)).toEqual(
      personalizado,
    );
  });

  test('RF-33 CA2: rangoValido acepta igualdad y orden ascendente', () => {
    expect(rangoValido({ desde: '2026-12-09', hasta: '2026-12-09' })).toBe(true);
    expect(rangoValido({ desde: '2026-12-01', hasta: '2026-12-31' })).toBe(true);
  });

  test('RF-33 CA2: rangoValido rechaza orden invertido y formatos inválidos', () => {
    expect(rangoValido({ desde: '2026-12-10', hasta: '2026-12-01' })).toBe(false);
    expect(rangoValido({ desde: '', hasta: '2026-12-01' })).toBe(false);
    expect(rangoValido({ desde: '2026-12-01', hasta: '2026-12-31T00:00' })).toBe(false);
  });

  test('RF-32 CA1: existen los cuatro periodos con sus etiquetas', () => {
    expect(PERIODOS_PANEL.map(({ clave }) => clave)).toEqual([
      'hoy',
      'semana',
      'mes',
      'personalizado',
    ]);
    expect(PERIODOS_PANEL.map(({ etiqueta }) => etiqueta)).toEqual([
      'Hoy',
      'Semana',
      'Mes',
      'Personalizado',
    ]);
  });

  test('RF-35 CA2: el rango visible no duplica la fecha cuando es un solo día', () => {
    expect(formatearRangoVisible({ desde: '2026-12-09', hasta: '2026-12-09' })).toBe(
      '09/12/2026',
    );
    expect(formatearRangoVisible({ desde: '2026-12-01', hasta: '2026-12-09' })).toBe(
      '01/12/2026 – 09/12/2026',
    );
  });
});
