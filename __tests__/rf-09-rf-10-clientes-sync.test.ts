import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { aplicarClienteServidor } from '@/db/clientes.repository';
import { conTransaccionLocal, obtenerBaseDatosLocal } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarClientes } from '@/sync/clientesSync.service';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
}));
jest.mock('@/db/clientes.repository', () => ({ aplicarClienteServidor: jest.fn() }));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));

const transaccion = conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>;
const obtenerDb = obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>;
const aplicar = aplicarClienteServidor as jest.MockedFunction<typeof aplicarClienteServidor>;
const crearApi = crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>;
const getFirstAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown[]>>();
const runAsync = jest.fn<(...argumentos: unknown[]) => Promise<unknown>>();
const post = jest.fn<(...argumentos: unknown[]) => Promise<{ data: unknown }>>();
const get = jest.fn<(...argumentos: unknown[]) => Promise<{ data: unknown }>>();
const OPERACION_ID = '22222222-2222-4222-8222-222222222222';
const CLIENTE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuario_id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana', telefono: '+593991234567', direccion: null, notas: null,
  recordatorios_activos: true,
  creado_en: '2026-12-04T10:00:00.000Z', actualizado_en: '2026-12-04T10:00:00.000Z',
};
const COLA = [{
  orden_local: 1, id_operacion: OPERACION_ID, tipo: 'cliente.crear', entidad_id: CLIENTE.id,
  datos: JSON.stringify({ nombre: CLIENTE.nombre, telefono: CLIENTE.telefono }),
  creado_en: CLIENTE.creado_en,
}];

const respuestaPush = (resultado: 'aceptada' | 'duplicada' | 'rechazada') => ({
  resultados: [{
    id_operacion: OPERACION_ID,
    resultado,
    resultado_original: resultado === 'duplicada' ? 'aceptada' : null,
    codigo: resultado === 'rechazada' ? 'datos_invalidos' : null,
    motivo: resultado === 'rechazada' ? 'Inválido' : null,
    registros: resultado === 'rechazada' ? null : { cliente: CLIENTE },
  }],
});

describe('RF-09/RF-10 — sincronización de clientes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtenerDb.mockResolvedValue({ getFirstAsync, getAllAsync, runAsync } as never);
    transaccion.mockImplementation(async (tarea) =>
      tarea({ runAsync } as never),
    );
    crearApi.mockReturnValue({ post, get } as never);
    getFirstAsync.mockResolvedValue({ dispositivo_id: '33333333-3333-4333-8333-333333333333', siguiente_cursor: null });
    getAllAsync.mockResolvedValue(COLA);
    get.mockResolvedValue({ data: { version_contrato: 1, cambios: { clientes: [] }, siguiente_cursor: 'cursor-final', hay_mas: false } });
  });

  test.each(['aceptada', 'duplicada'] as const)(
    'RF-09 idempotencia: %s aplica el servidor y elimina la cola atómicamente',
    async (resultado) => {
      post.mockResolvedValue({ data: respuestaPush(resultado) });
      await sincronizarClientes();
      expect(transaccion).toHaveBeenCalledTimes(1);
      expect(runAsync.mock.calls[0]?.[0]).toEqual(
        expect.stringContaining("estado_sync='sincronizado'"),
      );
      expect(runAsync.mock.calls[0]?.slice(1)).toEqual([
        CLIENTE.nombre,
        CLIENTE.telefono,
        null,
        null,
        1,
        CLIENTE.creado_en,
        CLIENTE.actualizado_en,
        CLIENTE.id,
      ]);
      expect(runAsync).toHaveBeenCalledWith('DELETE FROM cola_operaciones WHERE id_operacion=?', OPERACION_ID);
    },
  );

  test('RF-09: un rechazo conserva la operación y marca cliente y cola con error', async () => {
    post.mockResolvedValue({ data: respuestaPush('rechazada') });
    await sincronizarClientes();
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado='error'"), 'datos_invalidos', 'Inválido', OPERACION_ID,
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("SET estado_sync='error'"), OPERACION_ID,
    );
    expect(transaccion).not.toHaveBeenCalled();
  });

  test('RF-09 CA4: un fallo de red deja intactas la fila local y la cola', async () => {
    post.mockRejectedValue(new Error('red'));
    await expect(sincronizarClientes()).rejects.toThrow('red');
    expect(transaccion).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  test('RF-10 CA1: recorre todas las páginas y persiste solo el cursor final', async () => {
    getAllAsync.mockResolvedValue([]);
    get
      .mockResolvedValueOnce({ data: { version_contrato: 1, cambios: { clientes: [CLIENTE] }, siguiente_cursor: 'cursor-1', hay_mas: true } })
      .mockResolvedValueOnce({ data: { version_contrato: 1, cambios: { clientes: [{ ...CLIENTE, nombre: 'Ana 2' }] }, siguiente_cursor: 'cursor-2', hay_mas: false } });
    await sincronizarClientes();
    expect(aplicar).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/sync/cambios', {
      params: { version_contrato: 1, limite: 500, desde: 'cursor-1' },
    });
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE estado_sync SET siguiente_cursor='),
      'cursor-2',
      expect.any(String),
    );
  });

  test('RF-49 CA3: confirma el push aunque después falle la descarga y reporta descarga fallida', async () => {
    post.mockResolvedValue({ data: respuestaPush('aceptada') });
    get.mockRejectedValueOnce(new Error('red durante descarga'));

    await expect(sincronizarClientes()).resolves.toEqual({
      envio: 'procesado',
      descarga: 'fallida',
    });

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("estado_sync='sincronizado'"),
      CLIENTE.nombre,
      CLIENTE.telefono,
      null,
      null,
      1,
      CLIENTE.creado_en,
      CLIENTE.actualizado_en,
      CLIENTE.id,
    );
    expect(runAsync).toHaveBeenCalledWith(
      'DELETE FROM cola_operaciones WHERE id_operacion=?',
      OPERACION_ID,
    );
  });
});
