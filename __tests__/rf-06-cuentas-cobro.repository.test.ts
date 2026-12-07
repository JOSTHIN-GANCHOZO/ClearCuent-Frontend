import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import {
  conTransaccionLocal,
  obtenerBaseDatosLocal,
  obtenerUsuarioIdActivo,
} from '@/db/baseDatos';
import {
  limpiarCuentasCobroLocal,
  listarCuentasCobroLocal,
  obtenerEstadoCopiaCuentasCobro,
  reemplazarCuentasCobroLocal,
  type CuentaCobroEntrante,
} from '@/db/cuentasCobro.repository';

jest.mock('@/db/baseDatos', () => ({
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
  conTransaccionLocal: jest.fn(),
}));

const USUARIO = '77777777-7777-4777-8777-777777777777';
const OTRO = '88888888-8888-4888-8888-888888888888';
const TS = '2026-12-07T00:00:00.000Z';

type CuentaFila = {
  id: string;
  usuario_id: string;
  posicion: number;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  actualizado_en: string;
};
type EstadoFila = { usuario_id: string; actualizado_en: string };

// Fake SQLite en memoria que implementa las consultas usadas por el repositorio.
const tablas = {
  cuentas: [] as CuentaFila[],
  estados: [] as EstadoFila[],
};
const ordenSql: string[] = [];

const dbFake = {
  getAllAsync: jest.fn(async (sql: string, ...params: unknown[]) => {
    ordenSql.push(String(sql));
    const [usuario] = params as string[];
    if (String(sql).includes('FROM cuentas_cobro ') && String(sql).includes('ORDER BY posicion')) {
      return tablas.cuentas
        .filter((fila) => fila.usuario_id === usuario)
        .slice()
        .sort((a, b) => a.posicion - b.posicion)
        .map((fila) => ({ ...fila }));
    }
    throw new Error(`sql_no_simulada:${String(sql)}`);
  }),
  getFirstAsync: jest.fn(async (sql: string, ...params: unknown[]) => {
    ordenSql.push(String(sql));
    const [usuario] = params as string[];
    if (String(sql).includes('FROM cuentas_cobro_estado')) {
      const fila = tablas.estados.find((estado) => estado.usuario_id === usuario);
      return fila ? { actualizado_en: fila.actualizado_en } : null;
    }
    throw new Error(`sql_no_simulada:${String(sql)}`);
  }),
  runAsync: jest.fn(async (sql: string, ...params: unknown[]) => {
    const consulta = String(sql);
    ordenSql.push(consulta);
    if (consulta.startsWith('DELETE FROM cuentas_cobro_estado')) {
      const [usuario] = params as string[];
      tablas.estados = tablas.estados.filter((estado) => estado.usuario_id !== usuario);
      return {};
    }
    if (consulta.startsWith('DELETE FROM cuentas_cobro')) {
      const [usuario] = params as string[];
      tablas.cuentas = tablas.cuentas.filter((fila) => fila.usuario_id !== usuario);
      return {};
    }
    if (consulta.includes('INSERT INTO cuentas_cobro(')) {
      const [id, usuario_id, posicion, banco, tipo_cuenta, numero_cuenta, titular, actualizado_en] =
        params as [string, string, number, string, string, string, string, string];
      tablas.cuentas.push({
        id,
        usuario_id,
        posicion,
        banco,
        tipo_cuenta,
        numero_cuenta,
        titular,
        actualizado_en,
      });
      return {};
    }
    if (consulta.includes('INSERT INTO cuentas_cobro_estado')) {
      const [usuario_id, actualizado_en] = params as [string, string];
      tablas.estados = tablas.estados.filter((estado) => estado.usuario_id !== usuario_id);
      tablas.estados.push({ usuario_id, actualizado_en });
      return {};
    }
    throw new Error(`sql_no_simulada:${String(sql)}`);
  }),
};

let usuarioActivo = USUARIO;

const entrante = (posicion: number, extra: Partial<CuentaCobroEntrante> = {}): CuentaCobroEntrante => ({
  id: `00000000-0000-4000-8000-00000000000${posicion}`,
  posicion,
  banco: `Banco ${posicion}`,
  tipoCuenta: 'Ahorros',
  numeroCuenta: `00012${posicion}`,
  titular: `Titular ${posicion}`,
  ...extra,
});

describe('RF-06 — repositorio local de cuentas de cobro', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    tablas.cuentas = [];
    tablas.estados = [];
    ordenSql.length = 0;
    usuarioActivo = USUARIO;

    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue(
      dbFake as never,
    );
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockImplementation(
      async () => usuarioActivo,
    );
    (conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(
      async (tarea) => tarea(dbFake as never),
    );
  });

  test('RF-06 CA1: el reemplazo es completo y dentro de una transacción', async () => {
    await reemplazarCuentasCobroLocal([entrante(1), entrante(2)], TS);
    await reemplazarCuentasCobroLocal([entrante(3)], TS);

    const lista = await listarCuentasCobroLocal();
    expect(lista.map((cuenta) => cuenta.id)).toEqual([entrante(3).id]);
    // Una sola transacción por reemplazo; el DELETE precede a los INSERT.
    expect(conTransaccionLocal).toHaveBeenCalledTimes(2);
    const borrado = ordenSql.findIndex((sql) => sql.startsWith('DELETE FROM cuentas_cobro WHERE'));
    const insertado = ordenSql.findIndex((sql) => sql.includes('INSERT INTO cuentas_cobro('));
    expect(borrado).toBeGreaterThanOrEqual(0);
    expect(insertado).toBeGreaterThan(borrado);
  });

  test('RF-06 CA1/CA3: lista ordenada por posicion, no por orden de llegada', async () => {
    await reemplazarCuentasCobroLocal([entrante(3), entrante(1), entrante(2)], TS);

    const lista = await listarCuentasCobroLocal();
    expect(lista.map((cuenta) => cuenta.posicion)).toEqual([1, 2, 3]);
    expect(lista.map((cuenta) => cuenta.banco)).toEqual(['Banco 1', 'Banco 2', 'Banco 3']);
  });

  test('RF-06 CA1/RNF-03: la copia se aísla por usuario_id activo', async () => {
    await reemplazarCuentasCobroLocal([entrante(1), entrante(2)], TS);

    usuarioActivo = OTRO;
    expect(await listarCuentasCobroLocal()).toEqual([]);
    await reemplazarCuentasCobroLocal([entrante(4, { banco: 'Banco Otro' })], TS);
    expect((await listarCuentasCobroLocal()).map((cuenta) => cuenta.banco)).toEqual(['Banco Otro']);

    usuarioActivo = USUARIO;
    expect((await listarCuentasCobroLocal()).map((cuenta) => cuenta.id)).toEqual([
      entrante(1).id,
      entrante(2).id,
    ]);
  });

  test('RF-06: una lista vacía confirmada limpia filas pero conserva el estado', async () => {
    await reemplazarCuentasCobroLocal([entrante(1)], TS);
    await reemplazarCuentasCobroLocal([], TS);

    expect(await listarCuentasCobroLocal()).toEqual([]);
    await expect(obtenerEstadoCopiaCuentasCobro()).resolves.toEqual({
      tipo: 'copia',
      actualizadoEn: TS,
    });
  });

  test('RF-06: sin fila de estado devuelve sinCopia', async () => {
    await expect(obtenerEstadoCopiaCuentasCobro()).resolves.toEqual({ tipo: 'sinCopia' });
  });

  test('RF-06: limpiarCuentasCobroLocal borra filas y estado solo del usuario activo', async () => {
    await reemplazarCuentasCobroLocal([entrante(1)], TS);
    usuarioActivo = OTRO;
    await reemplazarCuentasCobroLocal([entrante(2)], TS);

    usuarioActivo = USUARIO;
    await limpiarCuentasCobroLocal();

    await expect(obtenerEstadoCopiaCuentasCobro()).resolves.toEqual({ tipo: 'sinCopia' });
    expect(await listarCuentasCobroLocal()).toEqual([]);

    usuarioActivo = OTRO;
    expect((await listarCuentasCobroLocal()).map((cuenta) => cuenta.id)).toEqual([entrante(2).id]);
    await expect(obtenerEstadoCopiaCuentasCobro()).resolves.toEqual({
      tipo: 'copia',
      actualizadoEn: TS,
    });
  });

  test('RF-06: la segunda lectura devuelve lo insertado (persistencia tras reinicio)', async () => {
    await reemplazarCuentasCobroLocal([entrante(1), entrante(2)], TS);

    const primera = await listarCuentasCobroLocal();
    const segunda = await listarCuentasCobroLocal();
    expect(segunda).toEqual(primera);
    expect(segunda).toEqual([
      expect.objectContaining({
        id: entrante(1).id,
        posicion: 1,
        banco: 'Banco 1',
        tipoCuenta: 'Ahorros',
        numeroCuenta: '000121',
        titular: 'Titular 1',
        actualizadoEn: TS,
      }),
      expect.objectContaining({ id: entrante(2).id, posicion: 2 }),
    ]);
  });
});
