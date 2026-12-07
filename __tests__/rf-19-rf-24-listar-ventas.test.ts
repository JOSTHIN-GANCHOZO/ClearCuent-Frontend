import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerBaseDatosLocal } from '@/db/baseDatos';
import { listarVentas } from '@/db/ventas.repository';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

jest.mock('@/db/baseDatos', () => ({ obtenerBaseDatosLocal: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));

const getAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();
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

const fila = (cambios: Record<string, unknown> = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  cliente_id: '22222222-2222-4222-8222-222222222222',
  cliente_nombre: 'Ana Cliente',
  modalidad: 'credito',
  fecha: '2026-12-04',
  total: 5000,
  estado: 'pendiente',
  estado_sync: 'sincronizado',
  pagado: 0,
  ...cambios,
});

const montar = (filas: unknown[], vencidas: unknown[] = []) => {
  getAllAsync.mockResolvedValueOnce(filas).mockResolvedValueOnce(vencidas);
};

describe('RF-19 CA1/CA4 y H-2 — estados derivados en la lista (VTA-08/A6)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    perfilSeguro.mockResolvedValue(PERFIL);
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getAllAsync,
    } as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('H-2: abonada por pago inicial con saldo', async () => {
    montar([fila({ id: 'v1', pagado: 1000 })]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('abonada');
    expect(venta!.pagado).toBe(1000);
    expect(venta!.saldo).toBe(4000);
  });

  test('H-2: una cuota vencida prevalece sobre abonada', async () => {
    montar([fila({ id: 'v1', pagado: 1000 })], [{ venta_id: 'v1' }]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('vencida');
  });

  test('H-2: saldo cero deriva pagada', async () => {
    montar([fila({ id: 'v1', pagado: 5000 })]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('pagada');
    expect(venta!.saldo).toBe(0);
  });

  test('H-2: sin pagos ni vencidas deriva pendiente', async () => {
    montar([fila({ id: 'v1', pagado: 0 })]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('pendiente');
  });

  test('H-2/RF-16: contado pagada aunque el valor almacenado difiera', async () => {
    montar([fila({ id: 'v1', modalidad: 'contado', estado: 'pendiente', pagado: 5000 })]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('pagada');
  });

  test('H-2/RF-19 CA4: la venta anulada se conserva con saldo cero', async () => {
    montar([fila({ id: 'v1', estado: 'anulada', pagado: 1000 })]);
    const [venta] = await listarVentas();
    expect(venta!.estado).toBe('anulada');
    expect(venta!.saldo).toBe(0);
  });

  test('RF-19 CA1: cliente nulo se presenta como «Sin cliente»', async () => {
    montar([fila({ id: 'v1', cliente_nombre: null, cliente_id: null, pagado: 0 })]);
    const [venta] = await listarVentas();
    expect(venta!.clienteNombre).toBe('Sin cliente');
  });

  test('B-4: el pagado y las vencidas solo consideran abonos vigentes', async () => {
    montar([fila({ id: 'v1', pagado: 0 })]);
    await listarVentas();

    const sqlVentas = String(getAllAsync.mock.calls[0]![0]);
    expect(sqlVentas).toContain("a.estado = 'vigente'");
    const sqlVencidas = String(getAllAsync.mock.calls[1]![0]);
    expect(sqlVencidas).toContain("a.estado = 'vigente'");
    expect(sqlVencidas).toContain('SUM(CASE WHEN a.estado');
  });

  test('B-1: el «hoy» de las vencidas usa la zona del perfil', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T02:00:00Z')); // 04/12 en Guayaquil.
    perfilSeguro.mockResolvedValue(PERFIL);
    montar([fila({ id: 'v1' })]);
    await listarVentas();
    expect(getAllAsync.mock.calls[1]![1]).toBe('2026-12-04');

    jest.clearAllMocks();
    perfilSeguro.mockResolvedValue({
      ...PERFIL,
      perfil: { ...PERFIL.perfil, zonaHoraria: 'UTC' },
    });
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getAllAsync,
    } as never);
    montar([fila({ id: 'v1' })]);
    await listarVentas();
    expect(getAllAsync.mock.calls[1]![1]).toBe('2026-12-05');
  });
});
