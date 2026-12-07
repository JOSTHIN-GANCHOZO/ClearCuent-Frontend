import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerBaseDatosLocal } from '@/db/baseDatos';
import { obtenerVenta } from '@/db/ventas.repository';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

jest.mock('@/db/baseDatos', () => ({ obtenerBaseDatosLocal: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));

const perfilSeguro = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const PERFIL = {
  tipo: 'perfil' as const,
  perfil: {
    id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
    nombre: 'Comerciante',
    negocio: 'Negocio',
    correo: 'comerciante@example.test',
    rol: 'MERCHANT' as const,
    zonaHoraria: 'America/Guayaquil',
  },
};

const VENTA = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();

const ventaBase = (cambios: Record<string, unknown> = {}) => ({
  id: VENTA,
  cliente_id: CLIENTE,
  cliente_nombre: 'Ana Cliente',
  modalidad: 'contado',
  fecha: '2026-12-04',
  total: 1000,
  estado: 'pagada',
  motivo_anulacion: null,
  revisar: 0,
  codigo_comprobante: null,
  codigo_provisional: 'P-000001',
  estado_sync: 'pendiente',
  numero_cuotas: null,
  frecuencia: null,
  ...cambios,
});

describe('RF-19 CA3 — obtenerVenta local (VTA-09)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    perfilSeguro.mockResolvedValue(PERFIL);
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getFirstAsync,
      getAllAsync,
    } as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-19 CA3/RF-16: devuelve una venta al contado con ítems, pago vigente y sin cuotas', async () => {
    getFirstAsync
      .mockResolvedValueOnce(ventaBase())
      .mockResolvedValueOnce({ motivo_error: null });
    getAllAsync
      .mockResolvedValueOnce([{ id: 'i1', concepto: 'Producto', cantidad: 2, precio_unitario: 500 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'contado', estado_sync: 'pendiente' },
      ]);

    const resultado = await obtenerVenta(VENTA);

    expect(resultado).toEqual({
      id: VENTA,
      clienteId: CLIENTE,
      clienteNombre: 'Ana Cliente',
      modalidad: 'contado',
      fecha: '2026-12-04',
      total: 1000,
      estado: 'pagada',
      motivoAnulacion: null,
      revisar: false,
      codigoComprobante: null,
      codigoProvisional: 'P-000001',
      estadoSync: 'pendiente',
      numeroCuotas: null,
      frecuencia: null,
      items: [{ id: 'i1', concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
      cuotas: [],
      pagos: [
        {
          id: 'p1',
          monto: 1000,
          fecha: '2026-12-04',
          metodoPago: 'efectivo',
          referencia: null,
          tipo: 'contado',
          estadoSync: 'pendiente',
        },
      ],
      pagado: 1000,
      saldo: 0,
      motivoSync: null,
    });
    // Solo abonos vigentes (RN 5.1.5).
    const sqlPagos = String(getAllAsync.mock.calls[2]![0]);
    expect(sqlPagos).toContain("estado = 'vigente'");
    expect(getAllAsync.mock.calls[0]![1]).toBe(VENTA);
  });

  test('RF-24 CA1/CA2: deriva el pagado de cada cuota y su estado con la fecha de hoy', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T12:00:00Z'));
    getFirstAsync
      .mockResolvedValueOnce(
        ventaBase({
          modalidad: 'credito',
          total: 10000,
          estado: 'abonada',
          codigo_provisional: null,
          codigo_comprobante: '000123',
          numero_cuotas: 4,
          frecuencia: 'mensual',
        }),
      )
      .mockResolvedValueOnce({ motivo_error: null });
    getAllAsync
      .mockResolvedValueOnce([{ id: 'i1', concepto: 'Producto', cantidad: 4, precio_unitario: 2500 }])
      .mockResolvedValueOnce([
        { id: 'q1', numero: 1, fecha_vencimiento: '2026-12-10', monto: 2500, monto_pagado: 2500, monto_pagado_efectivo: 2500 },
        { id: 'q2', numero: 2, fecha_vencimiento: '2027-01-10', monto: 2500, monto_pagado: 1500, monto_pagado_efectivo: 1500 },
        { id: 'q3', numero: 3, fecha_vencimiento: '2026-12-01', monto: 2500, monto_pagado: 0 },
        { id: 'q4', numero: 4, fecha_vencimiento: '2027-02-10', monto: 2500, monto_pagado: 0 },
      ])
      .mockResolvedValueOnce([
        { id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'transferencia', referencia: 'REF-1', tipo: 'pago_inicial', estado_sync: 'sincronizado' },
      ]);

    const resultado = await obtenerVenta(VENTA);

    expect(resultado!.cuotas.map((c) => [c.numero, c.montoPagado, c.estado])).toEqual([
      [1, 2500, 'pagada'],
      [2, 1500, 'parcial'],
      [3, 0, 'vencida'],
      [4, 0, 'pendiente'],
    ]);
    expect(resultado!.pagado).toBe(1000);
    expect(resultado!.saldo).toBe(9000);
    expect(resultado!.codigoComprobante).toBe('000123');
    expect(resultado!.codigoProvisional).toBeNull();
    expect(resultado!.frecuencia).toBe('mensual');
    expect(resultado!.pagos[0]).toEqual(expect.objectContaining({ tipo: 'pago_inicial', metodoPago: 'transferencia', referencia: 'REF-1' }));
  });

  test('RF-19 CA4: una venta anulada no muestra saldo exigible', async () => {
    getFirstAsync
      .mockResolvedValueOnce(ventaBase({ estado: 'anulada', motivo_anulacion: 'Error de captura' }))
      .mockResolvedValueOnce({ motivo_error: null });
    getAllAsync
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'contado', estado_sync: 'sincronizado' },
      ]);

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('anulada');
    expect(resultado!.motivoAnulacion).toBe('Error de captura');
    expect(resultado!.pagado).toBe(1000);
    expect(resultado!.saldo).toBe(0);
  });

  test('RF-50: expone el estado de sync y el motivo de error de la cola', async () => {
    getFirstAsync
      .mockResolvedValueOnce(ventaBase({ estado_sync: 'error' }))
      .mockResolvedValueOnce({ motivo_error: 'datos_invalidos' });
    getAllAsync.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estadoSync).toBe('error');
    expect(resultado!.motivoSync).toBe('datos_invalidos');
    const sqlMotivo = String(getFirstAsync.mock.calls[1]![0]);
    expect(sqlMotivo).toContain('FROM cola_operaciones');
    expect(getFirstAsync.mock.calls[1]![1]).toBe(VENTA);
  });

  test('RF-19 CA3: una venta inexistente devuelve null sin leer ítems', async () => {
    getFirstAsync.mockResolvedValueOnce(null);

    await expect(obtenerVenta(VENTA)).resolves.toBeNull();
    expect(getFirstAsync).toHaveBeenCalledTimes(1);
    expect(getAllAsync).not.toHaveBeenCalled();
  });

  const montarCredito = (
    cambios: Record<string, unknown>,
    cuotas: unknown[],
    pagos: unknown[],
  ) => {
    getFirstAsync
      .mockResolvedValueOnce(
        ventaBase({ modalidad: 'credito', numero_cuotas: cuotas.length, frecuencia: 'mensual', ...cambios }),
      )
      .mockResolvedValueOnce({ motivo_error: null });
    getAllAsync
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(cuotas)
      .mockResolvedValueOnce(pagos);
  };

  test('H-2/RF-19 CA4: con pago inicial y saldo el estado derivado es abonada', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T12:00:00Z'));
    montarCredito(
      { total: 5000, estado: 'pendiente' },
      [{ id: 'q1', numero: 1, fecha_vencimiento: '2027-01-10', monto: 5000, monto_pagado: 0 }],
      [{ id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'pago_inicial', estado_sync: 'pendiente' }],
    );

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('abonada');
    expect(resultado!.pagado).toBe(1000);
    expect(resultado!.saldo).toBe(4000);
  });

  test('H-2/RF-19 CA4: una cuota vencida prevalece sobre abonada', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T12:00:00Z'));
    montarCredito(
      { total: 5000, estado: 'abonada' },
      [
        { id: 'q1', numero: 1, fecha_vencimiento: '2026-12-10', monto: 2500, monto_pagado: 0, monto_pagado_efectivo: 0 },
        { id: 'q2', numero: 2, fecha_vencimiento: '2027-01-10', monto: 2500, monto_pagado: 0 },
      ],
      [{ id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'pago_inicial', estado_sync: 'pendiente' }],
    );

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('vencida');
    expect(resultado!.cuotas[0]!.estado).toBe('vencida');
  });

  test('H-2/RF-19 CA4: saldo cero deriva pagada', async () => {
    montarCredito(
      { total: 1000, estado: 'pendiente' },
      [{ id: 'q1', numero: 1, fecha_vencimiento: '2027-01-10', monto: 1000, monto_pagado: 0 }],
      [{ id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'pago_inicial', estado_sync: 'sincronizado' }],
    );

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('pagada');
    expect(resultado!.saldo).toBe(0);
  });

  test('H-2/RF-19 CA4: sin pagos ni cuotas vencidas deriva pendiente', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T12:00:00Z'));
    montarCredito(
      { total: 5000, estado: 'pendiente' },
      [{ id: 'q1', numero: 1, fecha_vencimiento: '2027-01-10', monto: 5000, monto_pagado: 0 }],
      [],
    );

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('pendiente');
    expect(resultado!.pagado).toBe(0);
  });

  test('H-2/RF-16: contado siempre deriva pagada aunque el valor almacenado difiera', async () => {
    getFirstAsync
      .mockResolvedValueOnce(ventaBase({ estado: 'pendiente' }))
      .mockResolvedValueOnce({ motivo_error: null });
    getAllAsync
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'p1', monto: 1000, fecha: '2026-12-04', metodo_pago: 'efectivo', referencia: null, tipo: 'contado', estado_sync: 'sincronizado' },
      ]);

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.estado).toBe('pagada');
  });

  test('B-4/RF-23: un abono no vigente no suma al pagado de la cuota', async () => {
    montarCredito(
      { total: 2500, estado: 'pendiente' },
      [{ id: 'q1', numero: 1, fecha_vencimiento: '2027-01-10', monto: 2500, monto_pagado: 2500, monto_pagado_efectivo: 0 }],
      [],
    );

    const resultado = await obtenerVenta(VENTA);
    expect(resultado!.cuotas[0]!.montoPagado).toBe(0);
    expect(resultado!.cuotas[0]!.estado).toBe('pendiente');
    const sqlCuotas = String(getAllAsync.mock.calls[1]![0]);
    expect(sqlCuotas).toContain("a.estado = 'vigente'");
    expect(sqlCuotas).toContain('SUM(CASE WHEN a.estado');
  });

  test('B-1: el «hoy» de las cuotas usa la zona del perfil, no la del dispositivo', async () => {
    const instant = new Date('2026-12-05T02:00:00Z'); // 04/12 en Guayaquil, 05/12 en UTC.
    const cuota = { id: 'q1', numero: 1, fecha_vencimiento: '2026-12-04', monto: 1000, monto_pagado: 0 };

    jest.useFakeTimers().setSystemTime(instant);
    perfilSeguro.mockResolvedValue({
      ...PERFIL,
      perfil: { ...PERFIL.perfil, zonaHoraria: 'UTC' },
    });
    montarCredito({ total: 1000, estado: 'pendiente' }, [cuota], []);
    const enUtc = await obtenerVenta(VENTA);

    jest.clearAllMocks();
    perfilSeguro.mockResolvedValue(PERFIL);
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getFirstAsync,
      getAllAsync,
    } as never);
    montarCredito({ total: 1000, estado: 'pendiente' }, [cuota], []);
    const enGuayaquil = await obtenerVenta(VENTA);

    expect(enUtc!.cuotas[0]!.estado).toBe('vencida');
    expect(enGuayaquil!.cuotas[0]!.estado).toBe('pendiente');
  });
});
