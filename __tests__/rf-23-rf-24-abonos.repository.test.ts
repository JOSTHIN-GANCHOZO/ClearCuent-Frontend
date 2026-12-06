import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { crearAbonoLocal, obtenerCredito } from '@/db/abonos.repository';
import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

jest.mock('@/db/baseDatos', () => ({ conTransaccionLocal: jest.fn(), obtenerBaseDatosLocal: jest.fn(), obtenerUsuarioIdActivo: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));

const VENTA = '11111111-1111-4111-8111-111111111111';
const runAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();
const datos = { ventaId: VENTA, monto: 4000, fecha: '2026-12-05', metodoPago: 'transferencia' as const, referencia: 'REF-1' };

describe('RF-23/RF-24 — abono local atómico', () => {
  beforeEach(() => {
    jest.clearAllMocks(); let n = 0;
    jest.requireMock<{ randomUUID: jest.Mock }>('expo-crypto').randomUUID.mockImplementation(() => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue('77777777-7777-4777-8777-777777777777');
    (conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(async (tarea) => tarea({ getFirstAsync, getAllAsync, runAsync } as never));
    getFirstAsync.mockResolvedValueOnce({ estado: 'pendiente' }).mockResolvedValueOnce({ n: 0 });
    getAllAsync.mockResolvedValue([
      { id: 'c1', numero: 1, monto: 2500, monto_pagado: 0, fecha_vencimiento: '2026-12-10' },
      { id: 'c2', numero: 2, monto: 2500, monto_pagado: 0, fecha_vencimiento: '2027-01-10' },
    ]);
    runAsync.mockResolvedValue({});
  });

  test('RF-23 CA1/CA2: 40,00 paga la cuota 1 y aplica 15,00 a la cuota 2 con detalle', async () => {
    await crearAbonoLocal(datos);
    const actualizaciones = runAsync.mock.calls.filter((c) => String(c[0]).includes('UPDATE cuotas'));
    expect(actualizaciones.map((c) => [c[1], c[2], c[4]])).toEqual([[2500, 'pagada', 'c1'], [1500, 'parcial', 'c2']]);
    const aplicaciones = runAsync.mock.calls.filter((c) => String(c[0]).includes('INSERT INTO abonos_cuotas'));
    expect(aplicaciones.map((c) => [c[5], c[6]])).toEqual([['c1', 2500], ['c2', 1500]]);
  });

  test('RF-22 CA1 y RF-48 CA1: abono y cola abono.crear se guardan en la misma transacción', async () => {
    await crearAbonoLocal(datos);
    expect(conTransaccionLocal).toHaveBeenCalledTimes(1);
    const cola = runAsync.mock.calls.at(-1)!;
    expect(cola[0]).toEqual(expect.stringContaining("'abono.crear'"));
    expect(JSON.parse(String(cola[3]))).toEqual(expect.objectContaining({ venta_id: VENTA, monto: 4000, metodo_pago: 'transferencia', referencia: 'REF-1' }));
  });

  test('RF-22 CA1: un fallo aborta la unidad y no crea una cola fuera de la transacción', async () => {
    runAsync.mockRejectedValueOnce(new Error('sqlite'));
    await expect(crearAbonoLocal(datos)).rejects.toThrow('sqlite');
    expect(runAsync.mock.calls.some((c) => String(c[0]).includes('cola_operaciones'))).toBe(false);
  });

  test('RF-24 CA2/CA3/CA5/CA6: calcula saldo y vencida local prevalece sobre parcial', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T12:00:00Z'));
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({ getFirstAsync, getAllAsync } as never);
    getFirstAsync.mockReset().mockResolvedValue({ id: VENTA, total: 5000, estado: 'pendiente', estado_sync: 'pendiente', cliente_nombre: 'Cliente sintético' });
    getAllAsync.mockReset().mockResolvedValueOnce([
      { id: 'c1', numero: 1, fecha_vencimiento: '2026-12-10', monto: 2500, monto_pagado: 1500, estado: 'parcial' },
      { id: 'c2', numero: 2, fecha_vencimiento: '2027-01-10', monto: 2500, monto_pagado: 0, estado: 'pendiente' },
    ]).mockResolvedValueOnce([]);
    const credito = await obtenerCredito(VENTA);
    expect(credito).toEqual(expect.objectContaining({ saldo: 3500, estado: 'vencida' }));
    expect(credito!.cuotas[0]).toEqual(expect.objectContaining({ montoPagado: 1500, estado: 'vencida' }));
    jest.useRealTimers();
  });

  test('RF-25 CA2: historial se solicita en orden cronológico descendente', async () => {
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({ getFirstAsync, getAllAsync } as never);
    getFirstAsync.mockReset().mockResolvedValue({ id: VENTA, total: 5000, estado: 'abonada', estado_sync: 'pendiente', cliente_nombre: 'Cliente sintético' });
    getAllAsync.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await obtenerCredito(VENTA);
    expect(getAllAsync.mock.calls[1]![0]).toEqual(expect.stringContaining('ORDER BY fecha DESC,creado_en DESC'));
  });
});
