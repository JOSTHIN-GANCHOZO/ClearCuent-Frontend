import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import {
  listarClientes,
  listarHistorialCliente,
  obtenerCreditosActivosCliente,
} from '@/db/clientes.repository';

jest.mock('@/db/baseDatos', () => ({
  obtenerBaseDatosLocal: jest.fn(),
  obtenerUsuarioIdActivo: jest.fn(),
}));

const USUARIO = '77777777-7777-4777-8777-777777777777';
const OTRO = '88888888-8888-4888-8888-888888888888';

type ClienteFx = {
  id: string;
  usuario_id: string;
  nombre: string;
  telefono: string;
  direccion: string | null;
  notas: string | null;
  recordatorios_activos: number;
  creado_en: string;
  actualizado_en: string;
  estado_sync: 'pendiente' | 'sincronizado' | 'error';
};
type VentaFx = {
  id: string;
  usuario_id: string;
  cliente_id: string | null;
  fecha: string;
  creado_en: string;
  total: number;
  modalidad: 'contado' | 'credito';
  estado: string;
  motivo_anulacion?: string | null;
  codigo_comprobante?: string | null;
  codigo_provisional?: string | null;
};
type AbonoFx = {
  id: string;
  usuario_id: string;
  venta_id: string;
  fecha: string;
  creado_en: string;
  monto: number;
  tipo: 'contado' | 'pago_inicial' | 'abono';
  metodo_pago: 'efectivo' | 'transferencia';
  estado: 'vigente' | 'anulado';
  referencia?: string | null;
  motivo_anulacion?: string | null;
  codigo_comprobante?: string | null;
  codigo_provisional?: string | null;
};
type CuotaFx = {
  id: string;
  usuario_id: string;
  venta_id: string;
  numero: number;
  fecha_vencimiento: string;
  monto: number;
  monto_pagado: number;
};
type AplicacionFx = {
  usuario_id: string;
  abono_id: string;
  cuota_id: string;
  monto_aplicado: number;
};
type Fixture = {
  clientes: ClienteFx[];
  ventas: VentaFx[];
  abonos: AbonoFx[];
  cuotas: CuotaFx[];
  aplicaciones: AplicacionFx[];
};

const getFirstAsync = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const getAllAsync = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();

const cliente = (id: string, nombre: string, usuario = USUARIO): ClienteFx => ({
  id,
  usuario_id: usuario,
  nombre,
  telefono: '+593990000000',
  direccion: null,
  notas: null,
  recordatorios_activos: 1,
  creado_en: '2026-11-01T10:00:00.000Z',
  actualizado_en: '2026-11-01T10:00:00.000Z',
  estado_sync: 'sincronizado',
});

const venta = (cambios: Partial<VentaFx> & Pick<VentaFx, 'id' | 'cliente_id' | 'total'>): VentaFx => ({
  usuario_id: USUARIO,
  fecha: '2026-12-01',
  creado_en: '2026-12-01T10:00:00.000Z',
  modalidad: 'credito',
  estado: 'pendiente',
  motivo_anulacion: null,
  codigo_comprobante: null,
  codigo_provisional: null,
  ...cambios,
});

const abono = (cambios: Partial<AbonoFx> & Pick<AbonoFx, 'id' | 'venta_id' | 'monto'>): AbonoFx => ({
  usuario_id: USUARIO,
  fecha: '2026-12-01',
  creado_en: '2026-12-01T10:00:00.000Z',
  tipo: 'abono',
  metodo_pago: 'efectivo',
  estado: 'vigente',
  referencia: null,
  motivo_anulacion: null,
  codigo_comprobante: null,
  codigo_provisional: null,
  ...cambios,
});

const cuota = (cambios: Partial<CuotaFx> & Pick<CuotaFx, 'id' | 'venta_id' | 'numero'>): CuotaFx => ({
  usuario_id: USUARIO,
  fecha_vencimiento: '2026-12-10',
  monto: 4000,
  monto_pagado: 0,
  ...cambios,
});

// Simula las consultas SQL del repositorio sobre un fixture sintético. Cada rama
// imita los filtros del SQL real (cuenta, no anuladas, abonos vigentes); las
// aserciones complementarias comprueban que el SQL conserva esos filtros.
function montar(fx: Fixture) {
  const ventaPorId = (id: string) => fx.ventas.find((item) => item.id === id);
  const pagadoVenta = (usuario: string, ventaId: string) =>
    fx.abonos
      .filter(
        (item) =>
          item.usuario_id === usuario &&
          item.venta_id === ventaId &&
          item.estado === 'vigente' &&
          ['contado', 'pago_inicial', 'abono'].includes(item.tipo),
      )
      .reduce((suma, item) => suma + item.monto, 0);

  const ventasDelCliente = (usuario: string, clienteId: string) =>
    fx.ventas.filter(
      (item) => item.usuario_id === usuario && item.cliente_id === clienteId,
    );

  const saldoCliente = (usuario: string, clienteId: string) =>
    ventasDelCliente(usuario, clienteId)
      .filter((item) => item.modalidad === 'credito' && item.estado !== 'anulada')
      .reduce(
        (suma, item) => suma + Math.max(0, item.total - pagadoVenta(usuario, item.id)),
        0,
      );

  const ultimaActividad = (usuario: string, clienteId: string) =>
    ventasDelCliente(usuario, clienteId)
      .filter((item) => item.estado !== 'anulada')
      .reduce<string | null>(
        (maximo, item) => (maximo === null || item.fecha > maximo ? item.fecha : maximo),
        null,
      );

  getAllAsync.mockImplementation(async (query, ...argumentos) => {
    const sql = String(query);
    const params = argumentos as (string | undefined)[];

    if (sql.includes('FROM clientes')) {
      const [usuario, texto] = params as [string, string];
      const buscado = (texto ?? '').toLowerCase();
      return fx.clientes
        .filter(
          (item) =>
            item.usuario_id === usuario &&
            (item.nombre.toLowerCase().includes(buscado) || item.telefono.includes(texto ?? '')),
        )
        .map((item) => ({
          ...item,
          saldo_pendiente: saldoCliente(usuario, item.id),
          ultima_actividad: ultimaActividad(usuario, item.id),
        }));
    }

    if (sql.includes('FROM cuotas q')) {
      const [usuario, clienteId] = params as [string, string | undefined];
      return fx.cuotas
        .filter((item) => {
          if (item.usuario_id !== usuario) return false;
          const deVenta = ventaPorId(item.venta_id);
          return Boolean(
            deVenta &&
              deVenta.usuario_id === usuario &&
              deVenta.modalidad === 'credito' &&
              deVenta.estado !== 'anulada' &&
              (!clienteId || deVenta.cliente_id === clienteId),
          );
        })
        .map((item) => {
          const aplicaciones = fx.aplicaciones.filter(
            (aplicacion) => aplicacion.cuota_id === item.id && aplicacion.usuario_id === usuario,
          );
          const pagado =
            aplicaciones.length === 0
              ? item.monto_pagado
              : Math.min(
                  item.monto,
                  aplicaciones.reduce((suma, aplicacion) => {
                    const origen = fx.abonos.find(
                      (candidato) =>
                        candidato.id === aplicacion.abono_id && candidato.usuario_id === usuario,
                    );
                    return suma + (origen?.estado === 'vigente' ? aplicacion.monto_aplicado : 0);
                  }, 0),
                );
          return {
            venta_id: item.venta_id,
            numero: item.numero,
            fecha_vencimiento: item.fecha_vencimiento,
            monto: item.monto,
            pagado,
          };
        });
    }

    if (sql.includes('COALESCE(p.pagado')) {
      // Parámetros: [usuario(subconsulta), usuario(venta), clienteId?].
      const usuario = params[1] as string;
      const clienteId = params[2];
      return fx.ventas
        .filter(
          (item) =>
            item.usuario_id === usuario &&
            item.modalidad === 'credito' &&
            item.estado !== 'anulada' &&
            (!clienteId || item.cliente_id === clienteId),
        )
        .map((item) => ({
          id: item.id,
          cliente_id: item.cliente_id,
          fecha: item.fecha,
          total: item.total,
          pagado: pagadoVenta(usuario, item.id),
        }));
    }

    if (sql.includes('v.motivo_anulacion')) {
      const [usuario, clienteId] = params as [string, string];
      return ventasDelCliente(usuario, clienteId).map((item) => ({
        id: item.id,
        fecha: item.fecha,
        creado_en: item.creado_en,
        total: item.total,
        estado: item.estado,
        motivo_anulacion: item.motivo_anulacion ?? null,
        codigo_comprobante: item.codigo_comprobante ?? null,
        codigo_provisional: item.codigo_provisional ?? null,
      }));
    }

    if (sql.includes('a.metodo_pago')) {
      const [usuario, clienteId] = params as [string, string];
      return fx.abonos
        .filter((item) => {
          const deVenta = ventaPorId(item.venta_id);
          return Boolean(
            item.usuario_id === usuario &&
              deVenta &&
              deVenta.usuario_id === usuario &&
              deVenta.cliente_id === clienteId,
          );
        })
        .map((item) => ({
          id: item.id,
          venta_id: item.venta_id,
          fecha: item.fecha,
          creado_en: item.creado_en,
          monto: item.monto,
          estado: item.estado,
          tipo: item.tipo,
          metodo_pago: item.metodo_pago,
          referencia: item.referencia ?? null,
          motivo_anulacion: item.motivo_anulacion ?? null,
          codigo_comprobante: item.codigo_comprobante ?? null,
          codigo_provisional: item.codigo_provisional ?? null,
        }));
    }

    throw new Error(`sql_no_simulada:${sql}`);
  });
}

const llamadasSql = () => getAllAsync.mock.calls.map((llamada) => String(llamada[0]));

describe('RF-12/RF-13 — consultas locales de clientes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAllAsync.mockReset();
    getFirstAsync.mockReset();
    (obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({
      getAllAsync,
      getFirstAsync,
    } as never);
    (obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(
      USUARIO,
    );
  });

  describe('RF-12 CA3/RF-13 CA1 — listarClientes', () => {
    const HOY = '2026-12-07';

    test('RF-13 CA1: devuelve próxima cuota, cuota vencida y datos incompletos sin duplicar montos', async () => {
      montar({
        clientes: [cliente('c1', 'Ana'), cliente('c2', 'Beto'), cliente('c3', 'Carla', OTRO)],
        ventas: [
          venta({ id: 'v1', cliente_id: 'c1', total: 10000, fecha: '2026-12-01' }),
          venta({
            id: 'v-contado',
            cliente_id: 'c1',
            total: 3000,
            modalidad: 'contado',
            estado: 'pagada',
            fecha: '2026-12-02',
          }),
          venta({
            id: 'v-anulada',
            cliente_id: 'c1',
            total: 9000,
            estado: 'anulada',
            fecha: '2026-12-03',
          }),
          venta({ id: 'v2', cliente_id: 'c2', total: 7000, fecha: '2026-12-01' }),
          venta({ id: 'v-otro', cliente_id: 'c3', total: 50000, usuario_id: OTRO }),
        ],
        abonos: [
          abono({ id: 'a1', venta_id: 'v1', monto: 2000, tipo: 'pago_inicial' }),
          abono({ id: 'a2', venta_id: 'v1', monto: 4500 }),
          // Un abono anulado no resta al saldo.
          abono({ id: 'a3', venta_id: 'v1', monto: 9999, estado: 'anulado' }),
        ],
        cuotas: [
          cuota({ id: 'q1', venta_id: 'v1', numero: 1, fecha_vencimiento: '2026-11-15', monto_pagado: 4000 }),
          // Cuota parcial vencida: es la próxima cuota del cliente.
          cuota({ id: 'q2', venta_id: 'v1', numero: 2, fecha_vencimiento: '2026-11-20', monto_pagado: 500 }),
          cuota({ id: 'q3', venta_id: 'v1', numero: 3, fecha_vencimiento: '2026-12-20', monto_pagado: 3000 }),
        ],
        aplicaciones: [],
      });

      const resultado = await listarClientes('', HOY);

      expect(resultado.map((item) => item.nombre)).toEqual(['Ana', 'Beto']);
      const ana = resultado[0]!;
      const beto = resultado[1]!;

      // Saldo de una sola fuente: total menos pagos vigentes, aunque haya varias cuotas.
      expect(ana.saldoPendiente).toBe(3500);
      expect(ana.proximaCuota).toEqual({ fecha: '2026-11-20', numero: 2, pendiente: 3500 });
      expect(ana.tieneCuotaVencida).toBe(true);
      expect(ana.datosIncompletos).toBe(false);

      // Crédito activo sin cronograma con saldo → datos incompletos.
      expect(beto.saldoPendiente).toBe(7000);
      expect(beto.proximaCuota).toBeNull();
      expect(beto.tieneCuotaVencida).toBe(false);
      expect(beto.datosIncompletos).toBe(true);

      const sqlClientes = llamadasSql().find((sql) => sql.includes('FROM clientes'))!;
      // RF-12 CA1: el saldo no se une con cuotas ni suma pagos anulados/otras cuentas.
      expect(sqlClientes).not.toContain('JOIN cuotas');
      expect(sqlClientes).toContain("modalidad = 'credito'");
      expect(sqlClientes).toContain("estado <> 'anulada'");
      expect(sqlClientes).toContain("a.estado = 'vigente'");
      const sqlCuotas = llamadasSql().find((sql) => sql.includes('FROM cuotas q'))!;
      expect(sqlCuotas).toContain('q.usuario_id = ?');
      expect(sqlCuotas).toContain('v.usuario_id = q.usuario_id');
      expect(sqlCuotas).toContain("a.estado = 'vigente'");
    });

    test('RF-12 CA1: el saldo consolidado ignora contado, anuladas y otra cuenta; el abono anulado no resta', async () => {
      montar({
        clientes: [cliente('c1', 'Ana'), cliente('c-otro', 'Carla', OTRO)],
        ventas: [
          venta({ id: 'v1', cliente_id: 'c1', total: 10000 }),
          venta({
            id: 'v-contado',
            cliente_id: 'c1',
            total: 3000,
            modalidad: 'contado',
            estado: 'pagada',
          }),
          venta({ id: 'v-anulada', cliente_id: 'c1', total: 8000, estado: 'anulada' }),
          venta({ id: 'v-otro', cliente_id: 'c-otro', total: 90000, usuario_id: OTRO }),
        ],
        abonos: [
          abono({ id: 'a-vigente', venta_id: 'v1', monto: 4000 }),
          abono({ id: 'a-anulado', venta_id: 'v1', monto: 5000, estado: 'anulado' }),
          abono({ id: 'a-otro', venta_id: 'v1', monto: 1000, usuario_id: OTRO }),
        ],
        cuotas: [],
        aplicaciones: [],
      });

      const resultado = await listarClientes('', HOY);
      const ana = resultado.find((item) => item.id === 'c1')!;

      // 10000 - 4000 = 6000; el contado, la anulada y el abono anulado no cuentan.
      expect(ana.saldoPendiente).toBe(6000);
      expect(resultado.some((item) => item.id === 'c-otro')).toBe(false);
    });
  });

  describe('RF-12 CA3 — obtenerCreditosActivosCliente', () => {
    test('RF-12 CA3: solo créditos con saldo, ordenados, con próxima cuota vencida/parcial y datos incompletos', async () => {
      montar({
        clientes: [cliente('c1', 'Ana')],
        ventas: [
          venta({ id: 'vA', cliente_id: 'c1', total: 10000, fecha: '2026-12-01' }),
          // Crédito pagado: saldo 0, no es activo.
          venta({ id: 'vB', cliente_id: 'c1', total: 4000, fecha: '2026-11-10', estado: 'abonada' }),
          // Crédito activo sin cronograma.
          venta({ id: 'vC', cliente_id: 'c1', total: 7000, fecha: '2026-11-01' }),
          // Venta de otro cliente y otra cuenta, no debe aparecer.
          venta({ id: 'vX', cliente_id: 'c9', total: 5000 }),
          venta({ id: 'vY', cliente_id: 'c1', total: 3000, usuario_id: OTRO }),
        ],
        abonos: [
          abono({ id: 'aA', venta_id: 'vA', monto: 1000 }),
          abono({ id: 'aB', venta_id: 'vB', monto: 4000 }),
        ],
        cuotas: [
          // Parcial vencida: primera pendiente del crédito vA.
          cuota({ id: 'qA1', venta_id: 'vA', numero: 1, fecha_vencimiento: '2026-12-05', monto: 5000, monto_pagado: 1000 }),
          cuota({ id: 'qA2', venta_id: 'vA', numero: 2, fecha_vencimiento: '2026-12-20', monto: 5000 }),
          // La cuota de vB está pagada: no queda pendiente.
          cuota({ id: 'qB1', venta_id: 'vB', numero: 1, fecha_vencimiento: '2026-11-15', monto: 4000, monto_pagado: 4000 }),
        ],
        aplicaciones: [],
      });

      const creditos = await obtenerCreditosActivosCliente('c1');

      expect(creditos.map((item) => item.ventaId)).toEqual(['vC', 'vA']);
      const incompleto = creditos[0]!;
      expect(incompleto.saldo).toBe(7000);
      expect(incompleto.cuotasPendientes).toBe(0);
      expect(incompleto.proximaCuota).toBeNull();
      expect(incompleto.datosIncompletos).toBe(true);

      const activo = creditos[1]!;
      expect(activo.saldo).toBe(9000);
      expect(activo.cuotasPendientes).toBe(2);
      expect(activo.proximaCuota).toEqual({
        numero: 1,
        fechaVencimiento: '2026-12-05',
        pendiente: 4000,
      });
      expect(activo.datosIncompletos).toBe(false);
    });
  });

  describe('RF-12 CA2 — listarHistorialCliente', () => {
    test('RF-12 CA2: una fila por evento (venta, contado, inicial y abonos), orden estable y anulados con motivo', async () => {
      montar({
        clientes: [cliente('c1', 'Ana'), cliente('c-otro', 'Carla')],
        ventas: [
          venta({
            id: 'vA',
            cliente_id: 'c1',
            total: 10000,
            fecha: '2026-12-01',
            creado_en: '2026-12-01T10:00:00.000Z',
            codigo_provisional: 'P-000001',
          }),
          venta({
            id: 'vContado',
            cliente_id: 'c1',
            total: 3000,
            modalidad: 'contado',
            estado: 'pagada',
            fecha: '2026-12-03',
            creado_en: '2026-12-03T11:00:00.000Z',
            codigo_comprobante: '000123',
          }),
          venta({
            id: 'vAnulada',
            cliente_id: 'c1',
            total: 5000,
            estado: 'anulada',
            motivo_anulacion: 'Error de registro',
            fecha: '2026-12-04',
            creado_en: '2026-12-04T12:00:00.000Z',
          }),
          // Venta de otro cliente: no debe aparecer.
          venta({ id: 'vOtro', cliente_id: 'c-otro', total: 9999, fecha: '2026-12-06' }),
          // Venta del mismo cliente pero de otra cuenta: tampoco.
          venta({ id: 'vOtraCuenta', cliente_id: 'c1', total: 7777, usuario_id: OTRO, fecha: '2026-12-06' }),
        ],
        abonos: [
          abono({ id: 'aInicial', venta_id: 'vA', monto: 2000, tipo: 'pago_inicial', fecha: '2026-12-01', creado_en: '2026-12-01T10:05:00.000Z' }),
          abono({ id: 'aAbono', venta_id: 'vA', monto: 1500, fecha: '2026-12-02', creado_en: '2026-12-02T09:00:00.000Z' }),
          abono({ id: 'aContado', venta_id: 'vContado', monto: 3000, tipo: 'contado', fecha: '2026-12-03', creado_en: '2026-12-03T11:00:00.000Z' }),
          abono({
            id: 'aAnulado',
            venta_id: 'vA',
            monto: 1000,
            estado: 'anulado',
            motivo_anulacion: 'Pago duplicado',
            fecha: '2026-12-05',
            creado_en: '2026-12-05T09:00:00.000Z',
          }),
        ],
        cuotas: [],
        aplicaciones: [],
      });

      const historial = await listarHistorialCliente('c1');

      // Orden: fecha DESC, creado_en DESC, tipo DESC (venta antes que pago), id DESC.
      expect(historial.map((evento) => evento.id)).toEqual([
        'aAnulado',
        'vAnulada',
        'vContado',
        'aContado',
        'aAbono',
        'aInicial',
        'vA',
      ]);

      // Una sola fila por venta (3 ventas del cliente) aunque tengan inicial y abonos.
      expect(historial.filter((evento) => evento.tipo === 'venta')).toHaveLength(3);
      expect(historial.some((evento) => evento.id === 'vOtro')).toBe(false);
      expect(historial.some((evento) => evento.id === 'vOtraCuenta')).toBe(false);

      const anulada = historial.find((evento) => evento.id === 'vAnulada')!;
      expect(anulada.esAnulado).toBe(true);
      expect(anulada.motivoAnulacion).toBe('Error de registro');

      const anulado = historial.find((evento) => evento.id === 'aAnulado')!;
      expect(anulado.tipo).toBe('pago');
      expect(anulado.tipoPago).toBe('abono');
      expect(anulado.esAnulado).toBe(true);
      expect(anulado.motivoAnulacion).toBe('Pago duplicado');

      const inicial = historial.find((evento) => evento.id === 'aInicial')!;
      expect(inicial.tipoPago).toBe('pago_inicial');
      expect(inicial.esAnulado).toBe(false);

      const ventaVista = historial.find((evento) => evento.id === 'vA')!;
      expect(ventaVista.importe).toBe(10000);
      expect(ventaVista.codigoProvisional).toBe('P-000001');

      const sqlVentas = llamadasSql().find((sql) => sql.includes('v.motivo_anulacion'))!;
      expect(sqlVentas).toContain('v.usuario_id = ?');
      expect(sqlVentas).toContain('v.cliente_id = ?');
      const sqlAbonos = llamadasSql().find((sql) => sql.includes('a.metodo_pago'))!;
      expect(sqlAbonos).toContain('a.usuario_id = ?');
      expect(sqlAbonos).toContain('v.cliente_id = ?');
    });
  });
});
