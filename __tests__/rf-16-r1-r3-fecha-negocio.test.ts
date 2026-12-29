import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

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

const perfil = (zonaHoraria: string) => ({
  tipo: 'perfil' as const,
  perfil: {
    id: USUARIO,
    nombre: 'Comerciante',
    negocio: 'Negocio sintético',
    correo: 'comerciante@example.test',
    rol: 'MERCHANT' as const,
    zonaHoraria,
  },
});

describe('R-1/R-3 — fecha de negocio desde el perfil persistido', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.requireMock<{ randomUUID: jest.Mock }>('expo-crypto').randomUUID.mockImplementation(
      () => '00000000-0000-4000-8000-000000000001',
    );
    obtenerUsuario.mockResolvedValue(USUARIO);
    getFirstAsync.mockResolvedValue({ maximo: 0 });
    transaccion.mockImplementation(async (tarea) => tarea({ runAsync, getFirstAsync } as never));
    runAsync.mockResolvedValue({});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test.each([
    ['sinPerfil', { tipo: 'sinPerfil' as const }],
    ['perfilCorrupto', { tipo: 'perfilCorrupto' as const }],
    ['errorLectura', { tipo: 'errorLectura' as const }],
    ['inconsistente', { tipo: 'inconsistente' as const }],
  ])('R-1/VTA-04: venta al contado con perfil %s lanza perfil_no_disponible sin escribir', async (_caso, resultado) => {
    obtenerPerfil.mockResolvedValue(resultado);
    await expect(crearVentaContadoLocal(CONTADO)).rejects.toThrow('perfil_no_disponible');
    expect(transaccion).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  test('R-1/VTA-04: venta a crédito sin perfil lanza perfil_no_disponible sin escribir ni encolar', async () => {
    obtenerPerfil.mockResolvedValue({ tipo: 'sinPerfil' });
    await expect(crearVentaCreditoLocal(CREDITO)).rejects.toThrow('perfil_no_disponible');
    expect(transaccion).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
    expect(runAsync.mock.calls.some((c) => String(c[0]).includes('cola_operaciones'))).toBe(false);
  });

  test('R-3/VTA-04: respeta la zona del perfil (UTC vs America/Guayaquil) para el mismo instante', async () => {
    // 03:30Z del 01/07/2026: día 01/07 en UTC y 30/06 en Ecuador (UTC-5).
    jest.useFakeTimers().setSystemTime(new Date('2026-07-01T03:30:00Z'));

    obtenerPerfil.mockResolvedValue(perfil('UTC'));
    await crearVentaContadoLocal(CONTADO);
    const fechaUtc = runAsync.mock.calls.find((c) =>
      String(c[0]).includes('INSERT INTO ventas'),
    )![5];

    runAsync.mockClear();
    getFirstAsync.mockClear();
    obtenerPerfil.mockResolvedValue(perfil('America/Guayaquil'));
    await crearVentaContadoLocal(CONTADO);
    const fechaGuayaquil = runAsync.mock.calls.find((c) =>
      String(c[0]).includes('INSERT INTO ventas'),
    )![5];

    expect(fechaUtc).toBe('2026-07-01');
    expect(fechaGuayaquil).toBe('2026-06-30');
    expect(fechaUtc).not.toBe(fechaGuayaquil);
    // Se leyó el perfil persistido en cada escritura (una por venta), no un default fijo.
    expect(obtenerPerfil).toHaveBeenCalledTimes(2);
  });
});
