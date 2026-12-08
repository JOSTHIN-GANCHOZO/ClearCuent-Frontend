import { describe, expect, test } from '@jest/globals';

import {
  clasificarEstadoCliente,
  ETIQUETA_ESTADO_CLIENTE,
  type EntradaEstadoCliente,
} from '@/features/clientes/estadoCliente';

// RF-13 CA2: el estado del cliente se deriva de sus cuotas con pendiente positivo.
// El oráculo es la tabla de prioridad del DERCAS/handoff:
// 1) algún vencimiento anterior a hoy → en mora (aunque la cuota sea parcial);
// 2) sin mora y dentro de los días de aviso → por vencer;
// 3) el resto, incluido sin deuda, → al día.
// Sin configuración de aviso (RF-40) hoy/mañana entran para cualquier ventana válida,
// entre 2 y 7 días queda por confirmar y más de 7 días queda fuera.

const HOY = '2026-12-07';

const entrada = (cambios: Partial<EntradaEstadoCliente> = {}): EntradaEstadoCliente => ({
  hoy: HOY,
  proximaCuota: { fecha: HOY, numero: 1, pendiente: 2500 },
  tieneCuotaVencida: false,
  datosIncompletos: false,
  diasAnticipacion: null,
  ...cambios,
});

describe('RF-13 CA2 — prioridad del estado del cliente', () => {
  test('RF-13 CA2: una cuota vencida (parcial) marca en mora', () => {
    const clasificacion = clasificarEstadoCliente(
      entrada({
        proximaCuota: { fecha: '2026-11-20', numero: 1, pendiente: 1500 },
        tieneCuotaVencida: true,
      }),
    );

    expect(clasificacion.estado).toBe('en_mora');
    expect(clasificacion.detalle).toBe('Tiene una cuota vencida sin pagar.');
  });

  test('RF-13 CA2: una cuota anterior a hoy también marca en mora sin la bandera', () => {
    // El repositorio calcula `tieneCuotaVencida`, pero el estado no debe depender
    // solo de la bandera: la fecha de la próxima cuota ya es anterior a hoy.
    expect(
      clasificarEstadoCliente(
        entrada({
          tieneCuotaVencida: false,
          proximaCuota: { fecha: '2026-12-06', numero: 2, pendiente: 1000 },
        }),
      ).estado,
    ).toBe('en_mora');
  });

  test('RF-13 CA2: la mora tiene prioridad sobre una cuota próxima', () => {
    const clasificacion = clasificarEstadoCliente(
      entrada({
        proximaCuota: { fecha: '2026-12-08', numero: 2, pendiente: 500 },
        tieneCuotaVencida: true,
      }),
    );

    expect(clasificacion.estado).toBe('en_mora');
  });

  test('RF-13 CA2: una cuota que vence hoy está por vencer', () => {
    expect(clasificarEstadoCliente(entrada({ proximaCuota: { fecha: HOY, numero: 1, pendiente: 2500 } })).estado).toBe(
      'por_vencer',
    );
  });

  test('RF-13 CA2: una cuota que vence mañana está por vencer', () => {
    expect(
      clasificarEstadoCliente(
        entrada({ proximaCuota: { fecha: '2026-12-08', numero: 1, pendiente: 2500 } }),
      ).estado,
    ).toBe('por_vencer');
  });

  test('RF-13 CA2: entre 2 y 7 días sin configuración queda por confirmar (límite 2)', () => {
    expect(
      clasificarEstadoCliente(
        entrada({ proximaCuota: { fecha: '2026-12-09', numero: 1, pendiente: 2500 } }),
      ).estado,
    ).toBe('pendiente_configuracion');
  });

  test('RF-13 CA2: entre 2 y 7 días sin configuración queda por confirmar (límite 7)', () => {
    expect(
      clasificarEstadoCliente(
        entrada({ proximaCuota: { fecha: '2026-12-14', numero: 1, pendiente: 2500 } }),
      ).estado,
    ).toBe('pendiente_configuracion');
  });

  test('RF-13 CA2: a 8 días o más sin configuración está al día', () => {
    expect(
      clasificarEstadoCliente(
        entrada({ proximaCuota: { fecha: '2026-12-15', numero: 1, pendiente: 2500 } }),
      ).estado,
    ).toBe('al_dia');
  });

  test('RF-13 CA2: sin deuda está al día', () => {
    expect(clasificarEstadoCliente(entrada({ proximaCuota: null })).estado).toBe('al_dia');
  });

  test('RF-13 CA2: datos incompletos con saldo queda por confirmar', () => {
    // Un crédito activo sin cronograma (saldo > 0) impide asegurar el vencimiento.
    expect(
      clasificarEstadoCliente(entrada({ proximaCuota: null, datosIncompletos: true })).estado,
    ).toBe('pendiente_configuracion');
  });

  test('RF-13 CA2: la mora gana sobre los datos incompletos', () => {
    expect(
      clasificarEstadoCliente(
        entrada({ datosIncompletos: true, tieneCuotaVencida: true }),
      ).estado,
    ).toBe('en_mora');
  });

  test('RF-13 CA2: con diasAnticipacion 3, a 3 días está por vencer y a 4 al día', () => {
    expect(
      clasificarEstadoCliente(
        entrada({
          diasAnticipacion: 3,
          proximaCuota: { fecha: '2026-12-10', numero: 1, pendiente: 2500 },
        }),
      ).estado,
    ).toBe('por_vencer');
    expect(
      clasificarEstadoCliente(
        entrada({
          diasAnticipacion: 3,
          proximaCuota: { fecha: '2026-12-11', numero: 1, pendiente: 2500 },
        }),
      ).estado,
    ).toBe('al_dia');
  });

  test('RF-13 CA2: cambiar el día recalcula el mismo vencimiento', () => {
    const proximaCuota = { fecha: '2026-12-09', numero: 1, pendiente: 2500 };

    expect(clasificarEstadoCliente(entrada({ hoy: '2026-12-08', proximaCuota })).estado).toBe(
      'por_vencer',
    );
    expect(clasificarEstadoCliente(entrada({ hoy: '2026-12-09', proximaCuota })).estado).toBe(
      'por_vencer',
    );
    // Al día siguiente la cuota ya venció: mora.
    expect(clasificarEstadoCliente(entrada({ hoy: '2026-12-10', proximaCuota })).estado).toBe(
      'en_mora',
    );
  });

  test('RF-13 CA1: las etiquetas visibles coinciden con el estado', () => {
    expect(ETIQUETA_ESTADO_CLIENTE).toEqual({
      en_mora: 'En mora',
      por_vencer: 'Por vencer',
      al_dia: 'Al día',
      pendiente_configuracion: 'Por confirmar',
    });
  });
});
