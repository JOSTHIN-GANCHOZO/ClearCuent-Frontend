import { beforeEach, afterEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { crearVentaContadoLocal } from '@/db/ventas.repository';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));

const USUARIO = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const CLIENTE = '11111111-1111-4111-8111-111111111111';
const runAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const transaccion = conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>;
const obtenerUsuario = obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>;
const obtenerPerfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const BASE = {
  clienteId: CLIENTE,
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  metodoPago: 'transferencia' as const,
  referencia: 'REF-1',
};

const sqls = () => runAsync.mock.calls.map((c) => String(c[0]));

describe('RF-16 — persistencia local de venta al contado', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // 02:00Z del 05/12 = 21:00 del 04/12 en America/Guayaquil.
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T02:00:00Z'));
    let secuencia = 0;
    jest.requireMock<{ randomUUID: jest.Mock }>('expo-crypto').randomUUID.mockImplementation(
      () => `00000000-0000-4000-8000-${String(++secuencia).padStart(12, '0')}`,
    );
    obtenerUsuario.mockResolvedValue(USUARIO);
    obtenerPerfil.mockResolvedValue({
      tipo: 'perfil',
      perfil: {
        id: USUARIO,
        nombre: 'Comerciante',
        negocio: 'Negocio sintético',
        correo: 'comerciante@example.test',
        rol: 'MERCHANT',
        zonaHoraria: 'America/Guayaquil',
      },
    });
    getFirstAsync.mockImplementation(async (sql) =>
      String(sql).includes('AS maximo') ? { maximo: 0 } : { id: CLIENTE },
    );
    transaccion.mockImplementation(async (tarea) => tarea({ runAsync, getFirstAsync } as never));
    runAsync.mockResolvedValue({});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-16 CA4/RF-48: venta, ítems, abono y cola en una única transacción, en orden', async () => {
    await crearVentaContadoLocal({ ...BASE, clienteId: CLIENTE });
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(sqls()).toEqual([
      expect.stringContaining('INSERT INTO ventas'),
      expect.stringContaining('INSERT INTO venta_items'),
      expect.stringContaining('INSERT INTO abonos'),
      expect.stringContaining('INSERT INTO cola_operaciones'),
    ]);
  });

  test('RF-16 CA4: la venta queda contado/pagada, sin cuotas ni frecuencia y pendiente de sync', async () => {
    const creada = await crearVentaContadoLocal({ ...BASE, clienteId: CLIENTE });
    const venta = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO ventas'))!;
    expect(creada.estadoSync).toBe('pendiente');
    expect(String(venta[0])).toContain("'contado'");
    expect(String(venta[0])).toContain("'pagada'");
    expect(String(venta[0])).toMatch(/numero_cuotas,frecuencia/);
    expect(String(venta[0])).toContain('NULL,NULL');
    expect(String(venta[0])).toContain("'pendiente'");
    // [sql, ventaId, usuarioId, clienteId, total, fechaNegocio, ahora, ahora]
    expect(venta[3]).toBe(CLIENTE);
    expect(venta[4]).toBe(1000);
    expect(venta[5]).toBe('2026-12-04');
  });

  test('RF-16 CA4: el abono es de tipo contado, por el total, con método y referencia', async () => {
    await crearVentaContadoLocal({ ...BASE, clienteId: CLIENTE });
    const abono = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO abonos'))!;
    expect(String(abono[0])).toContain("'contado'");
    // [sql, pagoId, usuarioId, ventaId, monto, fecha, metodo, referencia, ahora, ahora]
    expect(abono[4]).toBe(1000);
    expect(abono[5]).toBe('2026-12-04');
    expect(abono[6]).toBe('transferencia');
    expect(abono[7]).toBe('REF-1');
  });

  test('RF-16 CA2: con cliente obligatorio, cliente_id se guarda en la venta y en el payload', async () => {
    await crearVentaContadoLocal(BASE);
    const venta = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO ventas'))!;
    expect(venta[3]).toBe(CLIENTE);
    expect(getFirstAsync.mock.calls.some((c) => String(c[0]).includes('FROM clientes'))).toBe(true);
    const payload = JSON.parse(String(runAsync.mock.calls.at(-1)![3])) as Record<string, unknown>;
    expect(payload.cliente_id).toBe(CLIENTE);
  });

  test('RF-16 CA4/contrato 5.6.4: el payload de cola es exacto al contrato de contado', async () => {
    const creada = await crearVentaContadoLocal({ ...BASE, clienteId: CLIENTE });
    const cola = runAsync.mock.calls.at(-1)!;
    expect(String(cola[0])).toContain("'venta.crear'");
    const payload = JSON.parse(String(cola[3])) as Record<string, unknown>;
    expect(payload).toEqual({
      modalidad: 'contado',
      fecha: '2026-12-04',
      cliente_id: CLIENTE,
      items: [{ id: expect.any(String), concepto: 'Producto', cantidad: 2, precio_unitario: 500 }],
      total: 1000,
      pago: { id: expect.any(String), metodo_pago: 'transferencia', referencia: 'REF-1' },
      codigo_provisional: 'P-000001',
    });
    // VTA-12/RF-53: el código provisional persistido coincide con el del payload de cola.
    const ventaPersistida = runAsync.mock.calls.find((c) =>
      String(c[0]).includes('INSERT INTO ventas'),
    )!;
    expect(ventaPersistida[8]).toBe((payload as { codigo_provisional: string }).codigo_provisional);
    // Sin campos de crédito (RF-16 CA4).
    expect(payload).not.toHaveProperty('numero_cuotas');
    expect(payload).not.toHaveProperty('frecuencia');
    expect(payload).not.toHaveProperty('fecha_primera_cuota');
    expect(payload).not.toHaveProperty('cuotas');
    expect(payload).not.toHaveProperty('pago_inicial');
    // `pago.id` es el id del abono persistido.
    const abono = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO abonos'))!;
    expect((payload.pago as { id: string }).id).toBe(abono[1]);
    expect(creada.id).toBe(cola[2]);
  });

  test('RF-16 CA4: sin referencia, el pago no incluye la clave referencia', async () => {
    const { referencia: _omitida, ...sinReferencia } = BASE;
    await crearVentaContadoLocal(sinReferencia);
    const payload = JSON.parse(String(runAsync.mock.calls.at(-1)![3])) as { pago: object };
    expect(payload.pago).toEqual({ id: expect.any(String), metodo_pago: 'transferencia' });
  });

  test('B-3: en efectivo no se persiste ni se envía referencia', async () => {
    await crearVentaContadoLocal({ clienteId: CLIENTE, items: BASE.items, metodoPago: 'efectivo' });

    const abono = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO abonos'))!;
    // [sql, pagoId, usuarioId, ventaId, monto, fecha, metodo, referencia, ahora, ahora]
    expect(abono[7]).toBeNull();

    const payload = JSON.parse(String(runAsync.mock.calls.at(-1)![3])) as { pago: object };
    expect(payload.pago).toEqual({ id: expect.any(String), metodo_pago: 'efectivo' });
    expect(payload.pago).not.toHaveProperty('referencia');
  });

  test('RF-46/RF-16 CA4: id_operacion es único y distinto de venta y pago', async () => {
    const primera = await crearVentaContadoLocal(BASE);
    const segunda = await crearVentaContadoLocal(BASE);
    expect(primera.idOperacion).not.toBe(segunda.idOperacion);
    expect(primera.idOperacion).not.toBe(primera.id);
    const cola = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO cola_operaciones'))!;
    // [id_operacion, ventaId, datos, ahora]
    expect(cola[1]).toBe(primera.idOperacion);
    expect(cola[2]).toBe(primera.id);
  });

  test('VTA-04: un cliente inexistente lanza cliente_no_disponible y no escribe', async () => {
    getFirstAsync.mockResolvedValue(null);
    await expect(crearVentaContadoLocal({ ...BASE, clienteId: CLIENTE })).rejects.toThrow(
      'cliente_no_disponible',
    );
    expect(runAsync).not.toHaveBeenCalled();
  });

  test('Regla cliente obligatorio: omitir clienteId lanza venta_contado_invalida y no escribe', async () => {
    const { clienteId: _omitido, ...sinCliente } = BASE;
    await expect(crearVentaContadoLocal(sinCliente as never)).rejects.toThrow(
      'venta_contado_invalida',
    );
    expect(transaccion).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  test('RF-48: un fallo a mitad de la escritura aborta y no se intenta la cola', async () => {
    // Falla la escritura del abono (tercera), antes de la cola.
    runAsync
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('sqlite'));
    await expect(crearVentaContadoLocal(BASE)).rejects.toThrow('sqlite');
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(sqls().some((sql) => sql.includes('cola_operaciones'))).toBe(false);
  });

  test('RF-16: registrar contado no depende de la red', async () => {
    const fetchEspia = jest.fn();
    const globalConFetch = globalThis as { fetch?: unknown };
    const fetchOriginal = globalConFetch.fetch;
    globalConFetch.fetch = fetchEspia;
    try {
      await crearVentaContadoLocal(BASE);
    } finally {
      globalConFetch.fetch = fetchOriginal;
    }
    expect(fetchEspia).not.toHaveBeenCalled();
  });
});
