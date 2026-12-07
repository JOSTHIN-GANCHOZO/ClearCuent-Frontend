import { describe, expect, test } from '@jest/globals';

import { fechaNegocioEnZona } from '@/shared/fechas';

describe('RF-16/RES-08 — fecha de negocio en la zona de la cuenta', () => {
  test('RF-16/RES-08: un instante UTC que en America/Guayaquil cae el día anterior', () => {
    // 02:00Z del 05/12 equivale a 21:00 del 04/12 en Ecuador (UTC-5).
    expect(fechaNegocioEnZona(new Date('2026-12-05T02:00:00Z'), 'America/Guayaquil')).toBe(
      '2026-12-04',
    );
  });

  test('RF-16/RES-08: la medianoche local tiene el formato YYYY-MM-DD', () => {
    // 05:00Z del 01/01 es 00:00 del 01/01 en Ecuador.
    const fecha = fechaNegocioEnZona(new Date('2026-01-01T05:00:00Z'), 'America/Guayaquil');
    expect(fecha).toBe('2026-01-01');
    expect(fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('RF-16/RES-08: dos zonas distintas pueden producir días distintos para el mismo instante', () => {
    const instante = new Date('2026-06-30T23:30:00Z');
    expect(fechaNegocioEnZona(instante, 'UTC')).toBe('2026-06-30');
    expect(fechaNegocioEnZona(instante, 'America/Guayaquil')).toBe('2026-06-30');
    // 03:30Z del 01/07 son las 22:30 del 30/06 en Ecuador.
    expect(fechaNegocioEnZona(new Date('2026-07-01T03:30:00Z'), 'America/Guayaquil')).toBe(
      '2026-06-30',
    );
    expect(fechaNegocioEnZona(new Date('2026-07-01T03:30:00Z'), 'UTC')).toBe('2026-07-01');
  });

  test('R-2/VTA-04: una zona IANA inválida lanza zona_horaria_invalida (no RangeError crudo)', () => {
    let capturado: unknown;
    try {
      fechaNegocioEnZona(new Date('2026-12-05T02:00:00Z'), 'Zona/Que-No-Existe');
    } catch (error) {
      capturado = error;
    }
    expect(capturado).toBeInstanceOf(Error);
    expect((capturado as Error).message).toBe('zona_horaria_invalida');
    expect(capturado).not.toBeInstanceOf(RangeError);
  });
});
