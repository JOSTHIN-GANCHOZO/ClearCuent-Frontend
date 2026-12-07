import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { crearVentaCreditoLocal } from '@/db/ventas.repository';
import { conTransaccionLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

jest.mock('@/db/baseDatos', () => ({ conTransaccionLocal: jest.fn(), obtenerUsuarioIdActivo: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));

const transaccion = conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>;
const obtenerUsuario = obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>;
const obtenerPerfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const runAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const datos = {
  clienteId: '11111111-1111-4111-8111-111111111111',
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  pagoInicial: 0,
  numeroCuotas: 2,
  frecuencia: 'mensual' as const,
  fechaPrimeraCuota: '2026-12-10',
};

describe('RF-17 — persistencia local de venta a crédito', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    let secuencia = 0;
    jest.requireMock<{ randomUUID: jest.Mock }>('expo-crypto').randomUUID.mockImplementation(
      () => `00000000-0000-4000-8000-${String(++secuencia).padStart(12, '0')}`,
    );
    obtenerUsuario.mockResolvedValue('70d81b48-f0dc-4fee-8a3b-700a6a32cb32');
    // R-1: sin perfil ya no hay fallback; la zona sale del perfil persistido.
    obtenerPerfil.mockResolvedValue({
      tipo: 'perfil',
      perfil: {
        id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
        nombre: 'Comerciante',
        negocio: 'Negocio sintético',
        correo: 'comerciante@example.test',
        rol: 'MERCHANT',
        zonaHoraria: 'America/Guayaquil',
      },
    });
    // VTA-12: el generador lee el máximo de códigos provisionales dentro de la transacción.
    getFirstAsync.mockResolvedValue({ maximo: 0 });
    transaccion.mockImplementation(async (tarea) => tarea({ runAsync, getFirstAsync } as never));
    runAsync.mockResolvedValue({});
  });

  test('RF-17 CA7: guarda venta, ítems, cuotas y cola venta.crear en una única transacción', async () => {
    await crearVentaCreditoLocal(datos);
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(runAsync.mock.calls.map((c) => String(c[0]))).toEqual([
      expect.stringContaining('INSERT INTO ventas'),
      expect.stringContaining('INSERT INTO venta_items'),
      expect.stringContaining('INSERT INTO cuotas'),
      expect.stringContaining('INSERT INTO cuotas'),
      expect.stringContaining('INSERT INTO cola_operaciones'),
    ]);
    const cola = runAsync.mock.calls.at(-1)!;
    expect(cola[0]).toEqual(expect.stringContaining("'venta.crear'"));
    expect(JSON.parse(String(cola[3]))).not.toHaveProperty('pago_inicial');
    // H-2: sin pago inicial la venta nace pendiente.
    const venta = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO ventas'))!;
    expect(venta[8]).toBe('pendiente');
  });

  test('RF-17 CA4: pago inicial positivo se persiste y viaja en la operación', async () => {
    await crearVentaCreditoLocal({ ...datos, pagoInicial: 100, metodoPago: 'efectivo' });
    expect(runAsync.mock.calls.map((c) => String(c[0]))).toEqual(expect.arrayContaining([
      expect.stringContaining('INSERT INTO abonos'),
    ]));
    expect(JSON.parse(String(runAsync.mock.calls.at(-1)![3]))).toEqual(expect.objectContaining({
      pago_inicial: expect.objectContaining({ monto: 100, metodo_pago: 'efectivo' }),
    }));
    // H-2: con pago inicial la venta nace abonada.
    const venta = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO ventas'))!;
    expect(venta[8]).toBe('abonada');
  });

  test('B-3: el pago inicial en efectivo no envía ni persiste la referencia', async () => {
    await crearVentaCreditoLocal({
      ...datos,
      pagoInicial: 100,
      metodoPago: 'efectivo',
      referencia: 'REF-X',
    });
    const abono = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO abonos'))!;
    // [sql, id, usuarioId, ventaId, monto, fecha, metodo, referencia, ahora, ahora]
    expect(abono[7]).toBeNull();
    const payload = JSON.parse(String(runAsync.mock.calls.at(-1)![3])) as {
      pago_inicial: Record<string, unknown>;
    };
    expect(payload.pago_inicial).toEqual(
      expect.objectContaining({ monto: 100, metodo_pago: 'efectivo' }),
    );
    expect(payload.pago_inicial).not.toHaveProperty('referencia');
  });

  test('RF-17 CA7: un fallo aborta la unidad y no se intenta una cola fuera de la transacción', async () => {
    runAsync.mockRejectedValueOnce(new Error('sqlite'));
    await expect(crearVentaCreditoLocal(datos)).rejects.toThrow('sqlite');
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(runAsync).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['fecha calendario imposible', { fechaPrimeraCuota: '2026-02-30' }],
    ['cantidad no segura', { items: [{ concepto: 'Producto', cantidad: Number.MAX_SAFE_INTEGER + 1, precioUnitario: 1 }] }],
    ['precio no seguro', { items: [{ concepto: 'Producto', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER + 1 }] }],
    ['desborde de multiplicación', { items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: Number.MAX_SAFE_INTEGER }] }],
    ['desborde de suma', { items: [
      { concepto: 'Producto A', cantidad: 1, precioUnitario: Number.MAX_SAFE_INTEGER },
      { concepto: 'Producto B', cantidad: 1, precioUnitario: 1 },
    ] }],
  ])('RF-15 CA1/CA3 y RF-17 CA3/CA7: %s no produce escrituras', async (_caso, cambio) => {
    await expect(crearVentaCreditoLocal({ ...datos, ...cambio })).rejects.toThrow('venta_credito_invalida');
    expect(obtenerUsuario).not.toHaveBeenCalled();
    expect(transaccion).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });
});
