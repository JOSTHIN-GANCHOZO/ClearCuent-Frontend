import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { conTransaccionLocal, obtenerBaseDatosLocal } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarClientes } from '@/sync/clientesSync.service';
import { sincronizarVentas } from '@/sync/ventasSync.service';

jest.mock('@/db/baseDatos', () => ({
  conTransaccionLocal: jest.fn(),
  obtenerBaseDatosLocal: jest.fn(),
}));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('@/sync/ventasSync.service', () => ({ sincronizarVentas: jest.fn() }));

const transaccion = conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>;
const obtenerDb = obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>;
const crearApi = crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>;
const sincronizarComercial = sincronizarVentas as jest.MockedFunction<typeof sincronizarVentas>;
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
    sincronizarComercial.mockResolvedValue();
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
        null,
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

  test('RF-10 CA1/RF-49: delega la descarga al sync comercial de cursor único', async () => {
    getAllAsync.mockResolvedValue([]);
    await expect(sincronizarClientes()).resolves.toEqual({
      envio: 'sinPendientes',
      descarga: 'completa',
    });
    expect(sincronizarComercial).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
  });

  test('RF-05/RF-49: un error «ajeno» de la descarga se re-lanza, no se silencia como parcial', async () => {
    post.mockResolvedValue({ data: respuestaPush('aceptada') });
    // RF-05: una fila de otro usuario es una violación de aislamiento, no una descarga incompleta.
    sincronizarComercial.mockRejectedValueOnce(new Error('registro_ajeno'));

    await expect(sincronizarClientes()).rejects.toThrow('registro_ajeno');
  });

  test('RF-49 CA3: confirma el push aunque después falle la descarga y reporta descarga fallida', async () => {
    post.mockResolvedValue({ data: respuestaPush('aceptada') });
    sincronizarComercial.mockRejectedValueOnce(new Error('red durante descarga'));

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
      null,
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
