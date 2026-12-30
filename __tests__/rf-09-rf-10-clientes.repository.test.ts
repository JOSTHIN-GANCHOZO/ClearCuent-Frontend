import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import {
  aplicarClienteServidor,
  buscarClientePorTelefono,
  crearClienteLocal,
  listarClientes,
} from '@/db/clientes.repository';
import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));
jest.mock('@/sync/estadoOffline.service', () => ({
  exigirRegistroOfflinePermitido: jest.fn(async () => undefined),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: jest
    .fn()
    .mockReturnValueOnce('11111111-1111-4111-8111-111111111111')
    .mockReturnValueOnce('22222222-2222-4222-8222-222222222222'),
}));

const transaccion = conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>;
const obtenerDb = obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>;
const obtenerUsuario = obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>;
const getAllAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown[]>>();
const getFirstAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>();
const runAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>();
const db = { getAllAsync, getFirstAsync, runAsync };
const USUARIO_ID = '70d81b48-f0dc-4fee-8a3b-700a6a32cb32';
const FILA = {
  id: '11111111-1111-4111-8111-111111111111',
  usuario_id: USUARIO_ID,
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatorios_activos: 1,
  creado_en: '2026-12-04T10:00:00.000Z',
  actualizado_en: '2026-12-04T10:00:00.000Z',
  estado_sync: 'pendiente',
} as const;

describe('RF-09/RF-10 — repositorio local de clientes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtenerDb.mockResolvedValue(db as never);
    obtenerUsuario.mockResolvedValue(USUARIO_ID);
    transaccion.mockImplementation(async (tarea) => tarea(db as never));
  });

  test('RF-10 CA1-CA2: lista por cuenta y delega el filtro case-insensitive por nombre', async () => {
    getAllAsync.mockResolvedValue([FILA]);
    await expect(listarClientes('  anA ')).resolves.toEqual([
      expect.objectContaining({ nombre: 'Ana', usuarioId: USUARIO_ID }),
    ]);
    expect(getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('instr(lower(nombre), lower(?))'),
      USUARIO_ID,
      'anA',
      'anA',
    );
  });

  test('RF-09 CA3: busca duplicado por E.164 exacto dentro de la cuenta', async () => {
    getFirstAsync.mockResolvedValue(FILA);
    await expect(buscarClientePorTelefono('+593991234567')).resolves.toEqual(
      expect.objectContaining({ id: FILA.id }),
    );
    expect(getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining('telefono = ?'),
      USUARIO_ID,
      '+593991234567',
    );
  });

  test('RF-09 CA1/CA4: crea cliente y operación en una única transacción', async () => {
    getFirstAsync.mockResolvedValue(FILA);
    const cliente = await crearClienteLocal({ nombre: 'Ana', telefono: '+593991234567' });

    expect(cliente.estadoSync).toBe('pendiente');
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(runAsync).toHaveBeenCalledTimes(2);
    expect(runAsync.mock.calls[0]?.[0]).toEqual(expect.stringContaining('INSERT INTO clientes'));
    expect(runAsync.mock.calls[1]?.[0]).toEqual(expect.stringContaining('INSERT INTO cola_operaciones'));
    expect(runAsync.mock.calls[1]?.slice(1, 4)).toEqual([
      '22222222-2222-4222-8222-222222222222',
      'cliente.crear',
      '11111111-1111-4111-8111-111111111111',
    ]);
    expect(runAsync.mock.calls[0]?.[8]).toBe(runAsync.mock.calls[0]?.[9]);
  });

  test('RF-10 aislamiento: rechaza un cambio del servidor perteneciente a otra cuenta', async () => {
    await expect(
      aplicarClienteServidor({
        id: FILA.id,
        usuario_id: 'bfe7b9ea-3534-49d5-ae2c-e032725b8c0b',
        nombre: 'Ajeno',
        telefono: '+593992345678',
        direccion: null,
        notas: null,
        recordatorios_activos: true,
        creado_en: FILA.creado_en,
        actualizado_en: FILA.actualizado_en,
      }),
    ).rejects.toThrow('cliente_ajeno');
    expect(runAsync).not.toHaveBeenCalled();
  });

  test('RF-10 CA1: aplica el cambio autorizado y lo marca sincronizado', async () => {
    await aplicarClienteServidor({
      id: FILA.id,
      usuario_id: USUARIO_ID,
      nombre: 'Ana actualizada',
      telefono: FILA.telefono,
      direccion: null,
      notas: null,
      recordatorios_activos: true,
      creado_en: FILA.creado_en,
      actualizado_en: '2026-12-04T11:00:00.000Z',
    });
    expect(runAsync.mock.calls[0]?.[0]).toEqual(
      expect.stringContaining("estado_sync='sincronizado'"),
    );
    expect(runAsync.mock.calls[0]?.slice(1)).toEqual([
      FILA.id,
      USUARIO_ID,
      'Ana actualizada',
      FILA.telefono,
      null,
      null,
      1,
      null,
      FILA.creado_en,
      '2026-12-04T11:00:00.000Z',
    ]);
  });
});
