import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import {
  listarCuotasAtencion,
  listarHistorialMovimientos,
  obtenerIndicadoresPanel,
} from '@/db/panel.repository';

jest.mock('@/db/baseDatos', () => ({
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));

const USUARIO = '77777777-7777-4777-8777-777777777777';
const OTRO = '88888888-8888-4888-8888-888888888888';

const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();

type VentaFx = {
  id: string;
  usuarioId: string;
  fecha: string;
  total: number;
  modalidad: 'contado' | 'credito';
  estado: string;
};
type AbonoFx = {
  ventaId: string;
  usuarioId: string;
  fecha: string;
  monto: number;
  metodoPago: 'efectivo' | 'transferencia';
  tipo: 'contado' | 'pago_inicial' | 'abono';
  estado: 'vigente' | 'anulado';
};
type FixtureIndicadores = { ventas: VentaFx[]; abonos: AbonoFx[] };

// Simula las consultas agregadas del repositorio desde un fixture sintético.
// Permite demostrar filtros y el caso de referencia sin una base real.
function montarIndicadores(fx: FixtureIndicadores) {
  const ventaPorId = new Map(fx.ventas.map((venta) => [venta.id, venta]));
  const abonosVigentes = (usuario: string, ventaId?: string) =>
    fx.abonos.filter(
      (abono) =>
        abono.usuarioId === usuario &&
        abono.estado === 'vigente' &&
        (ventaId === undefined || abono.ventaId === ventaId) &&
        ventaPorId.get(abono.ventaId)?.estado !== 'anulada',
    );

  getFirstAsync.mockImplementation(async (sql, ...params) => {
    const [usuario, desde, hasta] = params as string[];
    const consulta = String(sql);
    if (consulta.includes('SUM(total)')) {
      const total = fx.ventas
        .filter(
          (venta) =>
            venta.usuarioId === usuario &&
            venta.fecha >= desde &&
            venta.fecha <= hasta &&
            venta.estado !== 'anulada',
        )
        .reduce((suma, venta) => suma + venta.total, 0);
      return { total };
    }
    if (consulta.includes('AS deuda')) {
      const deuda = fx.ventas
        .filter(
          (venta) =>
            venta.usuarioId === usuario &&
            venta.modalidad === 'credito' &&
            venta.estado !== 'anulada',
        )
        .reduce((suma, venta) => {
          const pagado = abonosVigentes(usuario, venta.id).reduce(
            (total, abono) => total + abono.monto,
            0,
          );
          return suma + Math.max(0, venta.total - pagado);
        }, 0);
      // El contraste por cuotas devuelve un valor distinto a propósito:
      // el resultado no debe descontar abonos y cuotas a la vez.
      return { deuda: consulta.includes('LEFT JOIN (') ? deuda : deuda + 999 };
    }
    throw new Error('sql_no_simulada');
  });

  getAllAsync.mockImplementation(async (sql, ...params) => {
    const [usuario, desde, hasta] = params as string[];
    const consulta = String(sql);
    if (consulta.includes('GROUP BY a.metodo_pago')) {
      const grupos = new Map<string, number>();
      for (const abono of abonosVigentes(usuario).filter(
        (abono) =>
          abono.fecha >= desde &&
          abono.fecha <= hasta &&
          ['contado', 'pago_inicial', 'abono'].includes(abono.tipo),
      )) {
        grupos.set(abono.metodoPago, (grupos.get(abono.metodoPago) ?? 0) + abono.monto);
      }
      return [...grupos].map(([metodo_pago, total]) => ({ metodo_pago, total }));
    }
    if (consulta.includes('FROM egresos')) {
      return [];
    }
    throw new Error('sql_no_simulada');
  });
}

const REFERENCIA: FixtureIndicadores = {
  ventas: [
    {
      id: 'v-credito',
      usuarioId: USUARIO,
      fecha: '2026-12-01',
      total: 10000,
      modalidad: 'credito',
      estado: 'abonada',
    },
    {
      id: 'v-anulada',
      usuarioId: USUARIO,
      fecha: '2026-12-07',
      total: 50000,
      modalidad: 'credito',
      estado: 'anulada',
    },
    {
      id: 'v-otro-usuario',
      usuarioId: OTRO,
      fecha: '2026-12-07',
      total: 90000,
      modalidad: 'credito',
      estado: 'pendiente',
    },
  ],
  abonos: [
    {
      ventaId: 'v-credito',
      usuarioId: USUARIO,
      fecha: '2026-12-01',
      monto: 2000,
      metodoPago: 'efectivo',
      tipo: 'pago_inicial',
      estado: 'vigente',
    },
    {
      ventaId: 'v-credito',
      usuarioId: USUARIO,
      fecha: '2026-12-07',
      monto: 1500,
      metodoPago: 'transferencia',
      tipo: 'abono',
      estado: 'vigente',
    },
    {
      ventaId: 'v-credito',
      usuarioId: USUARIO,
      fecha: '2026-12-07',
      monto: 9000,
      metodoPago: 'efectivo',
      tipo: 'abono',
      estado: 'anulado',
    },
    {
      ventaId: 'v-anulada',
      usuarioId: USUARIO,
      fecha: '2026-12-07',
      monto: 5000,
      metodoPago: 'efectivo',
      tipo: 'abono',
      estado: 'vigente',
    },
    {
      ventaId: 'v-otro-usuario',
      usuarioId: OTRO,
      fecha: '2026-12-07',
      monto: 1000,
      metodoPago: 'efectivo',
      tipo: 'abono',
      estado: 'vigente',
    },
  ],
};

const llamadaSql = (includes: string, excluye?: string): string => {
  const encontrada = getFirstAsync.mock.calls
    .map((llamada) => String(llamada[0]))
    .concat(getAllAsync.mock.calls.map((llamada) => String(llamada[0])))
    .find((sql) => sql.includes(includes) && (!excluye || !sql.includes(excluye)));
  if (!encontrada) throw new Error(`sql_no_encontrada:${includes}`);
  return encontrada;
};

describe('RF-32 CA1-CA6/RF-35 — repositorio del panel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getFirstAsync.mockReset();
    getAllAsync.mockReset();
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getFirstAsync,
      getAllAsync,
    } as never);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(
      USUARIO,
    );
  });

  test('RF-32 CA1/CA5/CA6 y referencia: día 7 no suma la venta del día 1 y cobra solo el abono', async () => {
    montarIndicadores(REFERENCIA);

    const dia7 = await obtenerIndicadoresPanel('2026-12-07', '2026-12-07');

    expect(dia7).toEqual({
      ventas: 0,
      cobrado: 1500,
      deuda: 6500,
      efectivo: 0,
      transferencia: 1500,
      gastos: 0,
      inversiones: 0,
    });
  });

  test('RF-32 CA3/CA4/CA6 y referencia: periodo 1–7 suma venta, pago inicial y abono; la deuda no cambia', async () => {
    montarIndicadores(REFERENCIA);

    const periodo = await obtenerIndicadoresPanel('2026-12-01', '2026-12-07');

    expect(periodo).toEqual({
      ventas: 10000,
      cobrado: 3500,
      deuda: 6500,
      efectivo: 2000,
      transferencia: 1500,
      gastos: 0,
      inversiones: 0,
    });
    expect(periodo.cobrado).toBe(periodo.efectivo + periodo.transferencia);
  });

  test('RF-32 CA2/RN 5.1.6: ventas y abonos anulados no suman', async () => {
    montarIndicadores(REFERENCIA);

    const resultado = await obtenerIndicadoresPanel('2026-12-07', '2026-12-07');
    expect(resultado.ventas).toBe(0);
    expect(resultado.cobrado).toBe(1500);
    expect(resultado.efectivo).toBe(0);

    const sqlVentas = llamadaSql('SUM(total)');
    expect(sqlVentas).toContain("estado <> 'anulada'");
    const sqlCobrado = llamadaSql('GROUP BY a.metodo_pago');
    expect(sqlCobrado).toContain("a.estado = 'vigente'");
    expect(sqlCobrado).toContain("v.estado <> 'anulada'");
    expect(sqlCobrado).toContain("a.tipo IN ('contado', 'pago_inicial', 'abono')");
  });

  test('RF-32 CA3: deuda consolidada sin importar periodo, acotada a cero y sin doble descuento', async () => {
    montarIndicadores(REFERENCIA);

    const corto = await obtenerIndicadoresPanel('2026-12-07', '2026-12-07');
    const largo = await obtenerIndicadoresPanel('2026-12-01', '2026-12-31');

    expect(corto.deuda).toBe(6500);
    expect(largo.deuda).toBe(6500);
    const sqlDeuda = llamadaSql('AS deuda');
    expect(sqlDeuda).not.toContain('BETWEEN');
    expect(sqlDeuda).toContain("modalidad = 'credito'");
    expect(sqlDeuda).toContain('GROUP BY a.venta_id');
    expect(sqlDeuda).toContain('CASE WHEN v.total > COALESCE(p.pagado, 0)');
    expect(sqlDeuda).not.toContain('venta_items');
    // RF-32 CA3: una sola fuente de descuento (abonos vigentes); no se unen cuotas.
    expect(sqlDeuda).not.toContain('cuotas');
  });

  test('RF-32 CA3: un abono mayor que la venta no genera saldo a favor', async () => {
    montarIndicadores({
      ventas: [
        {
          id: 'v1',
          usuarioId: USUARIO,
          fecha: '2026-12-01',
          total: 1000,
          modalidad: 'credito',
          estado: 'pendiente',
        },
      ],
      abonos: [
        {
          ventaId: 'v1',
          usuarioId: USUARIO,
          fecha: '2026-12-02',
          monto: 1500,
          metodoPago: 'efectivo',
          tipo: 'abono',
          estado: 'vigente',
        },
      ],
    });

    const resultado = await obtenerIndicadoresPanel('2026-12-01', '2026-12-31');
    expect(resultado.deuda).toBe(0);
  });

  test('RF-32/RF-35/RN 5.5.1: todas las consultas aíslan por usuario_id', async () => {
    montarIndicadores(REFERENCIA);
    await obtenerIndicadoresPanel('2026-12-01', '2026-12-07');
    getAllAsync
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    await listarCuotasAtencion('2026-12-07');
    await listarHistorialMovimientos('2026-12-01', '2026-12-07', 'todos');

    for (const llamada of [...getFirstAsync.mock.calls, ...getAllAsync.mock.calls]) {
      expect(String(llamada[0])).toContain('usuario_id = ?');
      expect(llamada[1]).toBe(USUARIO);
    }
  });

  test('RF-32 CA5: un rango inválido se rechaza sin consultar la base', async () => {
    await expect(obtenerIndicadoresPanel('2026-12-10', '2026-12-01')).rejects.toThrow(
      'rango_invalido',
    );
    expect(getFirstAsync).not.toHaveBeenCalled();
    expect(getAllAsync).not.toHaveBeenCalled();
  });

  test('RF-32 CA4/CA6: agrupa el cobrado por efectivo y transferencia y los suma', async () => {
    montarIndicadores(REFERENCIA);
    const resultado = await obtenerIndicadoresPanel('2026-12-01', '2026-12-07');
    expect(resultado.efectivo).toBe(2000);
    expect(resultado.transferencia).toBe(1500);
    expect(resultado.cobrado).toBe(3500);
    expect(llamadaSql('GROUP BY a.metodo_pago')).toContain('GROUP BY a.metodo_pago');
  });

  test('RF-32 CA5: sin movimientos devuelve ceros', async () => {
    montarIndicadores({ ventas: [], abonos: [] });
    await expect(obtenerIndicadoresPanel('2026-12-07', '2026-12-07')).resolves.toEqual({
      ventas: 0,
      cobrado: 0,
      deuda: 0,
      efectivo: 0,
      transferencia: 0,
      gastos: 0,
      inversiones: 0,
    });
  });

  test('RF-34 CA1: agrupa cuotas en hoy, próximas (3 días) y vencidas; excluye pagadas', async () => {
    getAllAsync.mockResolvedValueOnce([
      {
        id: 'c-vencida',
        venta_id: 'v1',
        cliente_nombre: 'Ana Vencida',
        fecha_vencimiento: '2026-12-01',
        numero: 1,
        monto: 2500,
        pagado: 0,
      },
      {
        id: 'c-vencida-parcial',
        venta_id: 'v2',
        cliente_nombre: 'Beto Parcial',
        fecha_vencimiento: '2026-12-03',
        numero: 1,
        monto: 2500,
        pagado: 1000,
      },
      {
        id: 'c-hoy',
        venta_id: 'v3',
        cliente_nombre: 'Carla Hoy',
        fecha_vencimiento: '2026-12-07',
        numero: 2,
        monto: 2500,
        pagado: 0,
      },
      {
        id: 'c-hoy-parcial',
        venta_id: 'v4',
        cliente_nombre: 'Diego Hoy',
        fecha_vencimiento: '2026-12-07',
        numero: 1,
        monto: 2000,
        pagado: 500,
      },
      {
        id: 'c-proxima',
        venta_id: 'v5',
        cliente_nombre: 'Elena Próxima',
        fecha_vencimiento: '2026-12-08',
        numero: 1,
        monto: 1000,
        pagado: 0,
      },
      {
        id: 'c-limite',
        venta_id: 'v6',
        cliente_nombre: 'Fabián Límite',
        fecha_vencimiento: '2026-12-10',
        numero: 1,
        monto: 1000,
        pagado: 0,
      },
      {
        id: 'c-pagada',
        venta_id: 'v7',
        cliente_nombre: 'Gloria Pagada',
        fecha_vencimiento: '2026-12-07',
        numero: 1,
        monto: 2500,
        pagado: 2500,
      },
    ]);

    const resultado = await listarCuotasAtencion('2026-12-07');

    expect(resultado.vencidas.map((cuota) => cuota.id)).toEqual([
      'c-vencida',
      'c-vencida-parcial',
    ]);
    expect(resultado.vencidas[1]!.saldo).toBe(1500);
    expect(resultado.hoy.map((cuota) => cuota.id)).toEqual(['c-hoy', 'c-hoy-parcial']);
    expect(resultado.hoy[1]!.saldo).toBe(1500);
    expect(resultado.proximas.map((cuota) => cuota.id)).toEqual(['c-proxima', 'c-limite']);

    const [sql, usuario, limite] = getAllAsync.mock.calls[0]!;
    expect(String(sql)).toContain('fecha_vencimiento <= ?');
    expect(String(sql)).toContain("v.estado <> 'anulada'");
    expect(String(sql)).toContain('GROUP BY q.id');
    expect(usuario).toBe(USUARIO);
    expect(limite).toBe('2026-12-10');
  });

  test('RF-34 CA3: los días de anticipación ajustan el límite inclusive', async () => {
    getAllAsync.mockResolvedValueOnce([]);
    await listarCuotasAtencion('2026-12-07', 0);
    expect(getAllAsync.mock.calls[0]![2]).toBe('2026-12-07');
  });

  test('RF-34: una cuota parcial vencida conserva saldo y se incluye en vencidas', async () => {
    getAllAsync.mockResolvedValueOnce([
      {
        id: 'c1',
        venta_id: 'v1',
        cliente_nombre: 'Ana',
        fecha_vencimiento: '2026-12-06',
        numero: 1,
        monto: 2500,
        pagado: 1500,
      },
    ]);
    const resultado = await listarCuotasAtencion('2026-12-07');
    expect(resultado.vencidas).toHaveLength(1);
    expect(resultado.vencidas[0]).toMatchObject({ saldo: 1000, montoPagado: 1500 });
  });
});

describe('RF-35 CA1-CA3 — historial de movimientos', () => {
  const ventas = [
    {
      id: 'v1',
      cliente_nombre: 'Ana Venta',
      fecha: '2026-12-05',
      creado_en: '2026-12-05T10:00:00.000Z',
      total: 10000,
      estado: 'pendiente',
      codigo_comprobante: null,
      codigo_provisional: 'P-000001',
    },
    {
      id: 'v2',
      cliente_nombre: null,
      fecha: '2026-12-05',
      creado_en: '2026-12-05T11:00:00.000Z',
      total: 5000,
      estado: 'anulada',
      codigo_comprobante: '000123',
      codigo_provisional: null,
    },
  ];
  const abonos = [
    {
      id: 'a1',
      venta_id: 'v1',
      cliente_nombre: 'Ana Venta',
      fecha: '2026-12-06',
      creado_en: '2026-12-06T09:00:00.000Z',
      monto: 1500,
      estado: 'vigente',
      codigo_comprobante: null,
      codigo_provisional: 'P-000002',
    },
    {
      id: 'a2',
      venta_id: 'v1',
      cliente_nombre: 'Ana Venta',
      fecha: '2026-12-05',
      creado_en: '2026-12-05T12:00:00.000Z',
      monto: 999,
      estado: 'anulado',
      codigo_comprobante: null,
      codigo_provisional: null,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    getFirstAsync.mockReset();
    getAllAsync.mockReset();
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getFirstAsync,
      getAllAsync,
    } as never);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(
      USUARIO,
    );
  });

  test('RF-35 CA1: una fila por venta y por abono tipo abono; contado y pago inicial no son filas', async () => {
    getAllAsync.mockResolvedValueOnce(ventas).mockResolvedValueOnce(abonos);
    const resultado = await listarHistorialMovimientos('2026-12-01', '2026-12-10', 'todos');

    expect(resultado.map((movimiento) => `${movimiento.tipo}-${movimiento.id}`)).toEqual([
      'abono-a1',
      'abono-a2',
      'venta-v2',
      'venta-v1',
    ]);
    const [sqlVentas] = getAllAsync.mock.calls[0]!;
    const [sqlAbonos] = getAllAsync.mock.calls[1]!;
    expect(String(sqlVentas)).toContain('FROM ventas v');
    expect(String(sqlVentas)).toContain('BETWEEN ? AND ?');
    expect(String(sqlAbonos)).toContain("a.tipo = 'abono'");
    expect(String(sqlAbonos)).toContain('BETWEEN ? AND ?');
    expect(String(sqlAbonos)).not.toContain('pago_inicial');
  });

  test('RF-35 CA1: ordena por fecha DESC y desempata por creado_en e id', async () => {
    getAllAsync.mockResolvedValueOnce(ventas).mockResolvedValueOnce(abonos);
    const resultado = await listarHistorialMovimientos('2026-12-01', '2026-12-10', 'todos');
    expect(resultado.map((movimiento) => movimiento.id)).toEqual(['a1', 'a2', 'v2', 'v1']);
  });

  test('RF-35 CA1: marca anulados y expone cliente e importe', async () => {
    getAllAsync.mockResolvedValueOnce(ventas).mockResolvedValueOnce(abonos);
    const resultado = await listarHistorialMovimientos('2026-12-01', '2026-12-10', 'todos');

    const ventaAnulada = resultado.find((movimiento) => movimiento.id === 'v2')!;
    const abonoAnulado = resultado.find((movimiento) => movimiento.id === 'a2')!;
    expect(ventaAnulada.esAnulado).toBe(true);
    expect(ventaAnulada.clienteNombre).toBe('Sin cliente');
    expect(ventaAnulada.codigoComprobante).toBe('000123');
    expect(abonoAnulado.esAnulado).toBe(true);
    expect(abonoAnulado.importe).toBe(999);
  });

  test('RF-35 CA2: el filtro por tipo evita la consulta que no corresponde', async () => {
    getAllAsync.mockResolvedValueOnce(ventas);
    const soloVentas = await listarHistorialMovimientos('2026-12-01', '2026-12-10', 'ventas');
    expect(soloVentas.every((movimiento) => movimiento.tipo === 'venta')).toBe(true);
    expect(getAllAsync).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    getAllAsync.mockResolvedValueOnce(abonos);
    const soloAbonos = await listarHistorialMovimientos('2026-12-01', '2026-12-10', 'abonos');
    expect(soloAbonos.every((movimiento) => movimiento.tipo === 'abono')).toBe(true);
    expect(getAllAsync).toHaveBeenCalledTimes(1);
  });

  test('RF-35 CA2: aplica el rango inclusivo y el usuario en ambas consultas', async () => {
    getAllAsync.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await listarHistorialMovimientos('2026-12-05', '2026-12-05', 'todos');

    expect(getAllAsync.mock.calls[0]![1]).toBe(USUARIO);
    expect(getAllAsync.mock.calls[0]![2]).toBe('2026-12-05');
    expect(getAllAsync.mock.calls[0]![3]).toBe('2026-12-05');
    expect(getAllAsync.mock.calls[1]![1]).toBe(USUARIO);
    expect(getAllAsync.mock.calls[1]![2]).toBe('2026-12-05');
    expect(getAllAsync.mock.calls[1]![3]).toBe('2026-12-05');
  });

  test('RF-35 CA2: un rango inválido se rechaza sin consultar la base', async () => {
    await expect(
      listarHistorialMovimientos('2026-12-10', '2026-12-01', 'todos'),
    ).rejects.toThrow('rango_invalido');
    expect(getAllAsync).not.toHaveBeenCalled();
  });
});
