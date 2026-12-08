import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import {
  listarClientes,
  listarHistorialCliente,
  obtenerCliente,
  obtenerCreditosActivosCliente,
  obtenerResumenCliente,
  type ClienteResumen,
  type CreditoActivoCliente,
  type EventoHistorialCliente,
} from '@/db/clientes.repository';
import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';
import { useClientesViewModel } from '@/features/clientes/hooks/useClientesViewModel';
import { obtenerHoyNegocio } from '@/features/clientes/utils/hoyNegocio';
import {
  cambiarRecordatoriosClienteOnline,
  hayConexion,
} from '@/services/clientes.service';
import { observarConexion } from '@/services/conexion.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { useFocusEffect } from 'expo-router';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/clientes.repository', () => ({
  listarClientes: jest.fn(),
  obtenerCliente: jest.fn(),
  obtenerResumenCliente: jest.fn(),
  obtenerCreditosActivosCliente: jest.fn(),
  listarHistorialCliente: jest.fn(),
}));
jest.mock('@/features/clientes/utils/hoyNegocio', () => ({ obtenerHoyNegocio: jest.fn() }));
jest.mock('@/services/clientes.service', () => ({
  hayConexion: jest.fn(),
  cambiarRecordatoriosClienteOnline: jest.fn(),
}));
jest.mock('@/services/conexion.service', () => ({ observarConexion: jest.fn() }));
jest.mock('@/sync/coordinadorSync.service', () => ({ sincronizarCuenta: jest.fn() }));

const listar = listarClientes as jest.MockedFunction<typeof listarClientes>;
const hoyNegocio = obtenerHoyNegocio as jest.MockedFunction<typeof obtenerHoyNegocio>;
const conexion = hayConexion as jest.MockedFunction<typeof hayConexion>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;
const sincronizar = sincronizarCuenta as jest.MockedFunction<typeof sincronizarCuenta>;
const focus = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;
const obtener = obtenerCliente as jest.MockedFunction<typeof obtenerCliente>;
const obtenerResumen = obtenerResumenCliente as jest.MockedFunction<typeof obtenerResumenCliente>;
const obtenerCreditos = obtenerCreditosActivosCliente as jest.MockedFunction<
  typeof obtenerCreditosActivosCliente
>;
const listarHistorial = listarHistorialCliente as jest.MockedFunction<
  typeof listarHistorialCliente
>;
const cambiar = cambiarRecordatoriosClienteOnline as jest.MockedFunction<
  typeof cambiarRecordatoriosClienteOnline
>;

const CLIENTE_BASE = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana',
  telefono: '+593991234567',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-11-01T10:00:00.000Z',
  actualizadoEn: '2026-11-01T10:00:00.000Z',
  estadoSync: 'sincronizado' as const,
};

const clienteResumen = (cambios: Partial<ClienteResumen> = {}): ClienteResumen => ({
  ...CLIENTE_BASE,
  saldoPendiente: 2500,
  ultimaActividad: '2026-12-01',
  proximaCuota: { fecha: '2026-12-07', numero: 1, pendiente: 2500 },
  tieneCuotaVencida: false,
  datosIncompletos: false,
  ...cambios,
});

const flush = async () => {
  for (let indice = 0; indice < 12; indice += 1) await Promise.resolve();
};

const efectoFoco = () => focus.mock.calls.at(-1)?.[0] as (() => void) | undefined;

describe('RF-13 CA1 — ViewModel de la lista de clientes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hoyNegocio.mockResolvedValue('2026-12-07');
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    sincronizar.mockResolvedValue({ estado: 'ok', envio: 'sinPendientes', descarga: 'completa' });
    focus.mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  test('RF-13 CA1: clasifica cada cliente con el "hoy" de la zona del perfil', async () => {
    listar.mockResolvedValue([
      clienteResumen({ id: 'c1', nombre: 'Ana', tieneCuotaVencida: true }),
      clienteResumen({
        id: 'c2',
        nombre: 'Beto',
        proximaCuota: { fecha: '2026-12-07', numero: 2, pendiente: 1000 },
      }),
      clienteResumen({ id: 'c3', nombre: 'Carla', saldoPendiente: 0, proximaCuota: null }),
    ]);

    const vista = await renderHook(() => useClientesViewModel());
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    expect(vista.result.current.hoy).toBe('2026-12-07');
    expect(listar).toHaveBeenCalledWith('', '2026-12-07');
    const clasificacion = (id: string) => {
      const estado = vista.result.current.estado;
      if (estado.tipo !== 'listo') throw new Error('no_listo');
      return estado.clientes.find((item) => item.id === id)?.clasificacion?.estado;
    };
    expect(clasificacion('c1')).toBe('en_mora');
    expect(clasificacion('c2')).toBe('por_vencer');
    expect(clasificacion('c3')).toBe('al_dia');
  });

  test('RF-49 CA4: si la relectura de la lista falla, «sincronizando» vuelve a false', async () => {
    listar.mockResolvedValue([clienteResumen({ id: 'c1', nombre: 'Ana' })]);
    const vista = await renderHook(() => useClientesViewModel());
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    // La sincronización se confirma, pero la recarga local posterior falla.
    sincronizar.mockResolvedValue({ estado: 'ok', envio: 'procesado', descarga: 'completa' });
    listar.mockRejectedValue(new Error('sqlite'));

    await act(async () => {
      await vista.result.current.sincronizar();
      await flush();
    });

    const estado = vista.result.current.estado;
    if (estado.tipo !== 'listo') throw new Error('no_listo');
    // RF-49: el `finally` evita dejar la lista indefinidamente en «Sincronizando».
    expect(estado.sincronizando).toBe(false);
  });

  test('RF-13 CA1/CA2: el filtro «En mora» deja solo los clientes en mora', async () => {
    listar.mockResolvedValue([
      clienteResumen({ id: 'c1', nombre: 'Ana', tieneCuotaVencida: true }),
      clienteResumen({ id: 'c2', nombre: 'Beto', proximaCuota: { fecha: '2026-12-07', numero: 1, pendiente: 500 } }),
    ]);

    const vista = await renderHook(() => useClientesViewModel());
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    await act(async () => {
      vista.result.current.setFiltro('en_mora');
      await flush();
    });

    expect(vista.result.current.visibles.map((item) => item.id)).toEqual(['c1']);
  });

  test('RF-13 CA1/CA2: al cambiar el día de negocio se recalcula la clasificación', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 1, 12, 0, 0)); // 01/12 local
    listar.mockResolvedValue([
      clienteResumen({
        id: 'c1',
        nombre: 'Ana',
        proximaCuota: { fecha: '2026-12-07', numero: 1, pendiente: 2500 },
      }),
    ]);

    const vista = await renderHook(() => useClientesViewModel());
    await act(async () => {
      // Ejecuta el efecto de revisión del día al montar.
      await jest.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      efectoFoco()?.();
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(vista.result.current.hoy).toBe('2026-12-07');
    const estado = () => {
      const actual = vista.result.current.estado;
      if (actual.tipo !== 'listo') throw new Error('no_listo');
      return actual.clientes[0]!.clasificacion?.estado;
    };
    expect(estado()).toBe('por_vencer');

    // El día avanza; el intervalo de un minuto recalcula sin volver a consultar.
    hoyNegocio.mockResolvedValue('2026-12-08');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });

    expect(vista.result.current.hoy).toBe('2026-12-08');
    await waitFor(() => expect(estado()).toBe('en_mora'));
  });
});

describe('RF-12 CA2/CA3 — ViewModel del detalle del cliente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hoyNegocio.mockResolvedValue('2026-12-07');
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    focus.mockImplementation(() => undefined);
    cambiar.mockResolvedValue('exito');
    obtenerResumen.mockResolvedValue({
      saldoPendiente: 9000,
      ultimaActividad: '2026-12-01',
      creditos: 1,
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  test('RF-12 CA2/CA3 y RF-13: carga créditos e historial y conserva los recordatorios', async () => {
    obtener
      .mockResolvedValueOnce(CLIENTE_BASE)
      .mockResolvedValueOnce({ ...CLIENTE_BASE, recordatoriosActivos: false });
    const creditos: CreditoActivoCliente[] = [
      {
        ventaId: 'v1',
        fecha: '2026-12-01',
        total: 10000,
        saldo: 9000,
        cuotasPendientes: 2,
        proximaCuota: { numero: 1, fechaVencimiento: '2026-12-05', pendiente: 4000 },
        datosIncompletos: false,
      },
    ];
    const historial: EventoHistorialCliente[] = [
      {
        id: 'v1',
        tipo: 'venta',
        ventaId: 'v1',
        fecha: '2026-12-01',
        creadoEn: '2026-12-01T10:00:00.000Z',
        importe: 10000,
        estado: 'abonada',
        esAnulado: false,
        motivoAnulacion: null,
        tipoPago: null,
        metodoPago: null,
        referencia: null,
        codigoComprobante: null,
        codigoProvisional: 'P-000001',
      },
    ];
    obtenerCreditos.mockResolvedValue(creditos);
    listarHistorial.mockResolvedValue(historial);

    const vista = await renderHook(() => useClienteViewModel(CLIENTE_BASE.id));
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    const listo = vista.result.current.estado;
    if (listo.tipo !== 'listo') throw new Error('no_listo');
    expect(listo.creditos).toEqual(creditos);
    expect(listo.historial).toEqual(historial);
    // La próxima cuota ya venció el 05/12: en mora.
    expect(listo.clasificacion?.estado).toBe('en_mora');
    // RF-14: el cliente conserva sus recordatorios.
    expect(listo.cliente.recordatoriosActivos).toBe(true);

    await act(async () => {
      await vista.result.current.cambiarRecordatorios(false);
    });

    expect(cambiar).toHaveBeenCalledWith(CLIENTE_BASE.id, false);
    const actualizado = vista.result.current.estado;
    if (actualizado.tipo !== 'listo') throw new Error('no_listo');
    expect(actualizado.cliente.recordatoriosActivos).toBe(false);
    // RF-12: los créditos e historial cargados permanecen tras el cambio de RF-14.
    expect(actualizado.creditos).toEqual(creditos);
    expect(actualizado.historial).toEqual(historial);
  });

  test('RF-12 CA2/CA3: si las lecturas complementarias fallan el perfil sigue disponible', async () => {
    obtener.mockResolvedValue(CLIENTE_BASE);
    obtenerCreditos.mockRejectedValue(new Error('sqlite'));
    listarHistorial.mockRejectedValue(new Error('sqlite'));

    const vista = await renderHook(() => useClienteViewModel(CLIENTE_BASE.id));
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    const listo = vista.result.current.estado;
    if (listo.tipo !== 'listo') throw new Error('no_listo');
    expect(listo.creditos).toEqual([]);
    expect(listo.historial).toEqual([]);
    expect(listo.cliente.id).toBe(CLIENTE_BASE.id);
  });
});

describe('RF-13 CA2 — Fallback de créditos y cambio de día en el perfil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hoyNegocio.mockResolvedValue('2026-12-07');
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    focus.mockImplementation(() => undefined);
    cambiar.mockResolvedValue('exito');
    obtener.mockResolvedValue(CLIENTE_BASE);
    listarHistorial.mockResolvedValue([]);
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  test('RF-13 CA2: si fallan los créditos con saldo queda pendiente y sin saldo al día', async () => {
    // Caso con deuda: no se puede asegurar «al día» sin leer los créditos.
    obtenerCreditos.mockRejectedValue(new Error('sqlite'));
    obtenerResumen.mockResolvedValue({
      saldoPendiente: 2500,
      ultimaActividad: '2026-12-01',
      creditos: 1,
    });

    const conSaldo = await renderHook(() => useClienteViewModel(CLIENTE_BASE.id));
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(conSaldo.result.current.estado.tipo).toBe('listo'));
    const estadoConSaldo = conSaldo.result.current.estado;
    if (estadoConSaldo.tipo !== 'listo') throw new Error('no_listo');
    expect(estadoConSaldo.clasificacion?.estado).toBe('pendiente_configuracion');
    await cleanup();

    // Caso sin deuda: aunque no se pudieron leer los créditos, no hay saldo.
    obtenerResumen.mockResolvedValue({
      saldoPendiente: 0,
      ultimaActividad: null,
      creditos: 0,
    });

    const sinSaldo = await renderHook(() => useClienteViewModel(CLIENTE_BASE.id));
    await act(async () => {
      efectoFoco()?.();
      await flush();
    });
    await waitFor(() => expect(sinSaldo.result.current.estado.tipo).toBe('listo'));
    const estadoSinSaldo = sinSaldo.result.current.estado;
    if (estadoSinSaldo.tipo !== 'listo') throw new Error('no_listo');
    expect(estadoSinSaldo.clasificacion?.estado).toBe('al_dia');
  });

  test('RF-13 CA2: al cambiar el día de negocio el perfil vuelve a cargar y reclasificar', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 1, 12, 0, 0)); // 01/12 local
    obtenerCreditos.mockResolvedValue([
      {
        ventaId: 'v1',
        fecha: '2026-12-01',
        total: 2500,
        saldo: 2500,
        cuotasPendientes: 1,
        proximaCuota: { numero: 1, fechaVencimiento: '2026-12-07', pendiente: 2500 },
        datosIncompletos: false,
      },
    ]);

    const vista = await renderHook(() => useClienteViewModel(CLIENTE_BASE.id));
    await act(async () => {
      // Ejecuta el efecto de revisión del día al montar.
      await jest.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      efectoFoco()?.();
      await jest.advanceTimersByTimeAsync(0);
    });
    await waitFor(() => expect(vista.result.current.estado.tipo).toBe('listo'));

    const estado = () => {
      const actual = vista.result.current.estado;
      if (actual.tipo !== 'listo') throw new Error('no_listo');
      return actual.clasificacion?.estado;
    };
    // La cuota vence hoy: «por vencer» mientras el día de negocio siga en 07/12.
    expect(estado()).toBe('por_vencer');
    const llamadasCliente = obtener.mock.calls.length;
    const llamadasHoy = hoyNegocio.mock.calls.length;

    // El día de negocio avanza; el intervalo de un minuto detecta el cambio y recarga.
    hoyNegocio.mockResolvedValue('2026-12-08');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });

    await waitFor(() => expect(estado()).toBe('en_mora'));
    // Se vuelve a consultar la fecha y a leer el cliente para reclasificar con el nuevo día.
    expect(hoyNegocio.mock.calls.length).toBeGreaterThan(llamadasHoy);
    expect(obtener.mock.calls.length).toBeGreaterThan(llamadasCliente);
  });
});

