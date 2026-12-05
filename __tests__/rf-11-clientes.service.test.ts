import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { aplicarClienteServidor } from '@/db/clientes.repository';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import {
  cambiarRecordatoriosClienteOnline,
  editarClienteOnline,
  hayConexion,
} from '@/services/clientes.service';
import * as Network from 'expo-network';

jest.mock('expo-network', () => ({ getNetworkStateAsync: jest.fn() }));
jest.mock('@/db/clientes.repository', () => ({ aplicarClienteServidor: jest.fn() }));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));

const obtenerRed = Network.getNetworkStateAsync as jest.MockedFunction<
  typeof Network.getNetworkStateAsync
>;
const aplicar = aplicarClienteServidor as jest.MockedFunction<typeof aplicarClienteServidor>;
const crearApi = crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>;
const patch = jest.fn<(...argumentos: unknown[]) => Promise<{ data: unknown }>>();

const CLIENTE = {
  id: '2f38f532-5f88-4a69-accc-b2fb8919c22f',
  usuario_id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatorios_activos: true,
  creado_en: '2026-12-04T10:00:00.000Z',
  actualizado_en: '2026-12-04T10:01:00.000Z',
};

const red = (conectada: boolean) => ({
  isConnected: conectada,
  isInternetReachable: conectada,
  type: conectada ? 'WIFI' : 'NONE',
}) as Awaited<ReturnType<typeof Network.getNetworkStateAsync>>;

describe('RF-11 CA1-CA3 — edición online', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtenerRed.mockReset();
    crearApi.mockReturnValue({ patch } as never);
    obtenerRed.mockResolvedValue(red(true));
  });

  test('confirma el PATCH antes de aplicar la respuesta en SQLite', async () => {
    patch.mockResolvedValue({ data: { cliente: CLIENTE } });

    await expect(editarClienteOnline(CLIENTE.id, { nombre: 'Ana' })).resolves.toBe('exito');
    expect(patch).toHaveBeenCalledWith(
      `/api/v1/clientes/${CLIENTE.id}`,
      { nombre: 'Ana' },
      { reintentoSesionAutorizado: true },
    );
    expect(aplicar).toHaveBeenCalledWith(CLIENTE);
  });

  test('sin conexión no llama a la API ni escribe localmente', async () => {
    obtenerRed.mockResolvedValue(red(false));

    await expect(editarClienteOnline(CLIENTE.id, { nombre: 'Otro' })).resolves.toBe(
      'sinConexionAntes',
    );
    expect(patch).not.toHaveBeenCalled();
    expect(aplicar).not.toHaveBeenCalled();
  });

  test('una caída durante PATCH queda sin confirmar y no actualiza SQLite', async () => {
    patch.mockRejectedValue(new AxiosError('red'));

    await expect(editarClienteOnline(CLIENTE.id, { notas: null })).resolves.toBe('sinConfirmacion');
    expect(aplicar).not.toHaveBeenCalled();
  });

  test('un timeout sin respuesta queda incierto aunque la red siga conectada', async () => {
    patch.mockRejectedValue(new AxiosError('timeout', 'ECONNABORTED'));

    await expect(editarClienteOnline(CLIENTE.id, { nombre: 'Ana 2' })).resolves.toBe(
      'sinConfirmacion',
    );
    expect(aplicar).not.toHaveBeenCalled();
  });

  test('un 404 se presenta como cliente inexistente sin escritura local', async () => {
    patch.mockRejectedValue(
      new AxiosError(
        '404',
        undefined,
        undefined,
        undefined,
        { status: 404, data: {}, headers: {}, config: {}, statusText: 'No encontrado' } as AxiosResponse,
      ),
    );

    await expect(editarClienteOnline(CLIENTE.id, { nombre: 'Otro' })).resolves.toBe(
      'inexistente',
    );
    expect(aplicar).not.toHaveBeenCalled();
  });

  test('hayConexion acepta alcance desconocido cuando el dispositivo está conectado', async () => {
    obtenerRed.mockResolvedValue({ ...red(true), isInternetReachable: undefined });
    await expect(hayConexion()).resolves.toBe(true);
  });
});

describe('RF-14 CA1-CA3 — recordatorios por cliente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtenerRed.mockReset();
    crearApi.mockReturnValue({ patch } as never);
    obtenerRed.mockResolvedValue(red(true));
  });

  test.each([false, true])(
    'confirma recordatorios_activos=%s antes de aplicar la respuesta local',
    async (activos) => {
      const confirmado = { ...CLIENTE, recordatorios_activos: activos };
      patch.mockResolvedValue({ data: { cliente: confirmado } });

      await expect(cambiarRecordatoriosClienteOnline(CLIENTE.id, activos)).resolves.toBe('exito');
      expect(patch).toHaveBeenCalledWith(
        `/api/v1/clientes/${CLIENTE.id}`,
        { recordatorios_activos: activos },
        { reintentoSesionAutorizado: true },
      );
      expect(aplicar).toHaveBeenCalledWith(confirmado);
    },
  );

  test('RF-14 CA3: sin conexión no llama al PATCH ni modifica SQLite', async () => {
    obtenerRed.mockResolvedValue(red(false));

    await expect(cambiarRecordatoriosClienteOnline(CLIENTE.id, false)).resolves.toBe(
      'sinConexion',
    );
    expect(patch).not.toHaveBeenCalled();
    expect(aplicar).not.toHaveBeenCalled();
  });

  test('un error del servidor conserva el valor local anterior', async () => {
    patch.mockRejectedValue(
      new AxiosError(
        '500',
        undefined,
        undefined,
        undefined,
        { status: 500, data: {}, headers: {}, config: {}, statusText: 'Error' } as AxiosResponse,
      ),
    );

    await expect(cambiarRecordatoriosClienteOnline(CLIENTE.id, false)).resolves.toBe('error');
    expect(aplicar).not.toHaveBeenCalled();
  });
});
