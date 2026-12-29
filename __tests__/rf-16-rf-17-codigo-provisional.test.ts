import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { crearVentaContadoLocal, crearVentaCreditoLocal } from '@/db/ventas.repository';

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

const CONTADO = {
  clienteId: CLIENTE,
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  metodoPago: 'efectivo' as const,
};
const CREDITO = {
  clienteId: CLIENTE,
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  pagoInicial: 0,
  numeroCuotas: 2,
  frecuencia: 'mensual' as const,
  fechaPrimeraCuota: '2026-12-10',
};

// Máximo simulado de la tabla; se actualiza al insertar una venta, como haría SQLite.
let maximo = 0;
const codigosVenta = () =>
  runAsync.mock.calls
    .filter((c) => String(c[0]).includes('INSERT INTO ventas'))
    .map((c) => String(c.at(-1)));

describe('VTA-12/RF-53 — código provisional local', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    maximo = 0;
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
      String(sql).includes('AS maximo') ? { maximo } : { id: CLIENTE },
    );
    runAsync.mockImplementation(async (sql, ...args) => {
      if (String(sql).includes('INSERT INTO ventas')) {
        maximo = Number(String(args.at(-1)).slice(2));
      }
      return {};
    });
    transaccion.mockImplementation(async (tarea) => tarea({ runAsync, getFirstAsync } as never));
  });

  test('VTA-12: ventas offline contado y crédito obtienen códigos consecutivos únicos P-000001, P-000002, P-000003', async () => {
    await crearVentaContadoLocal(CONTADO);
    await crearVentaContadoLocal(CONTADO);
    await crearVentaCreditoLocal(CREDITO);

    const codigos = codigosVenta();
    expect(codigos).toEqual(['P-000001', 'P-000002', 'P-000003']);
    expect(new Set(codigos).size).toBe(3);
  });

  test('VTA-12: el máximo considera códigos ya existentes (ventas y abonos) y mantiene 6 dígitos', async () => {
    // Simula que la consulta combinada ya encontró un P-000999 en ventas o abonos.
    maximo = 999;
    await crearVentaContadoLocal(CONTADO);
    const [codigo] = codigosVenta();
    expect(codigo).toBe('P-001000');
    expect(codigo).toMatch(/^P-\d{6}$/);

    const consulta = getFirstAsync.mock.calls
      .map((c) => String(c[0]))
      .find((sql) => sql.includes('AS maximo'))!;
    expect(consulta).toContain('FROM ventas');
    expect(consulta).toContain('FROM abonos');
    expect(consulta).toContain("codigo_provisional LIKE 'P-%'");
  });

  test('VTA-12: al superar 999999 lanza codigo_provisional_agotado y no escribe', async () => {
    maximo = 999999;
    await expect(crearVentaContadoLocal(CONTADO)).rejects.toThrow('codigo_provisional_agotado');
    expect(runAsync).not.toHaveBeenCalled();
  });

  test.each([
    ['contado', 'P-000001'],
    ['crédito', 'P-000001'],
  ] as const)('VTA-12: el payload de %s incluye codigo_provisional y coincide con el persistido', async (modalidad, esperado) => {
    if (modalidad === 'contado') await crearVentaContadoLocal(CONTADO);
    else await crearVentaCreditoLocal(CREDITO);

    const venta = runAsync.mock.calls.find((c) => String(c[0]).includes('INSERT INTO ventas'))!;
    const cola = runAsync.mock.calls.at(-1)!;
    const payload = JSON.parse(String(cola[3])) as { codigo_provisional?: string };

    expect(payload.codigo_provisional).toBe(esperado);
    expect(String(venta.at(-1))).toBe(esperado);
  });
});
