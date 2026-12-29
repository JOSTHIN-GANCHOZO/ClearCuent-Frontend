import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { ClienteResumen } from '@/db/clientes.repository';
import { listarClientes } from '@/db/clientes.repository';
import { crearVentaContadoLocal } from '@/db/ventas.repository';
import { useVentaContadoViewModel } from '@/features/ventas/hooks/useVentaContadoViewModel';
import { hayConexion, observarConexion } from '@/services/conexion.service';

jest.mock('@/db/clientes.repository', () => ({ listarClientes: jest.fn() }));
jest.mock('@/db/ventas.repository', () => ({ crearVentaContadoLocal: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({ hayConexion: jest.fn(), observarConexion: jest.fn() }));

const listar = listarClientes as jest.MockedFunction<typeof listarClientes>;
const crear = crearVentaContadoLocal as jest.MockedFunction<typeof crearVentaContadoLocal>;
const conexion = hayConexion as jest.MockedFunction<typeof hayConexion>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;

const ANA: ClienteResumen = {
  id: '11111111-1111-4111-8111-111111111111',
  usuarioId: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Ana Cliente',
  telefono: '+593999999999',
  direccion: null,
  notas: null,
  recordatoriosActivos: true,
  creadoEn: '2026-12-01T00:00:00.000Z',
  actualizadoEn: '2026-12-01T00:00:00.000Z',
  estadoSync: 'sincronizado',
  saldoPendiente: 0,
  ultimaActividad: null,
};

async function montar(clienteInicial?: string) {
  const vista = await renderHook(() => useVentaContadoViewModel(clienteInicial));
  await act(async () => {
    await Promise.resolve();
  });
  return vista;
}

describe('RF-16 — ViewModel de venta al contado en 3 pasos con cliente obligatorio', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listar.mockResolvedValue([ANA]);
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    crear.mockResolvedValue({ id: 'venta-1', idOperacion: 'op', estadoSync: 'pendiente' });
  });

  afterEach(async () => cleanup());

  test('Caso 01: sin clienteInicial inicia en Paso 1 sin selección, carrito vacío y sin método', async () => {
    const vista = await montar();
    expect(vista.result.current.paso).toBe(1);
    expect(vista.result.current.clienteId).toBe('');
    expect(vista.result.current.items).toHaveLength(0);
    expect(vista.result.current.metodoPago).toBeUndefined();
    expect(vista.result.current.puedeConfirmar).toBe(false);
    expect(listar).toHaveBeenCalledWith('');
  });

  test('Caso 05: con clienteInicial inicia directo en Paso 2 (Productos) con cliente elegido', async () => {
    const vista = await montar(ANA.id);
    expect(vista.result.current.paso).toBe(2);
    expect(vista.result.current.clienteId).toBe(ANA.id);
  });

  test('Caso 10: calculadora de efectivo ($2,50 con vacío, $2,00, $2,50 y $5,00) y Exacto', async () => {
    const vista = await montar(ANA.id);
    await act(() => {
      vista.result.current.agregarItem({ concepto: 'Colonia', cantidad: 1, precioUnitario: 250 });
      vista.result.current.setMetodoPago('efectivo');
    });

    expect(vista.result.current.efectivoListo).toBe(false);
    expect(vista.result.current.puedeConfirmar).toBe(false);

    await act(() => vista.result.current.cambiarDineroRecibido(200));
    expect(vista.result.current.faltanteEfectivo).toBe(50);
    expect(vista.result.current.efectivoListo).toBe(false);

    await act(() => vista.result.current.aplicarMontoExacto());
    expect(vista.result.current.dineroRecibido).toBe(250);
    expect(vista.result.current.cambioEfectivo).toBe(0);
    expect(vista.result.current.efectivoListo).toBe(true);
    expect(vista.result.current.usoExacto).toBe(true);

    // Si sube el total, Exacto se desmarca y exige reconfirmar
    await act(() => vista.result.current.actualizarItem(0, { cantidad: 2 }));
    expect(vista.result.current.total).toBe(500);
    expect(vista.result.current.usoExacto).toBe(false);
    expect(vista.result.current.efectivoListo).toBe(false);

    // Con $10,00 recibidos para $5,00 -> cambio $5,00, pero pago guardado = total ($5,00)
    await act(() => vista.result.current.cambiarDineroRecibido(1000));
    expect(vista.result.current.cambioEfectivo).toBe(500);
    expect(vista.result.current.puedeConfirmar).toBe(true);

    await act(async () => {
      await vista.result.current.confirmar();
    });
    expect(crear).toHaveBeenCalledWith(
      expect.objectContaining({
        clienteId: ANA.id,
        metodoPago: 'efectivo',
        items: [expect.objectContaining({ concepto: 'Colonia', cantidad: 2, precioUnitario: 250 })],
      }),
    );
  });

  test('Caso 11: cambiar de transferencia a efectivo limpia referencia y comprobante', async () => {
    const vista = await montar(ANA.id);
    await act(() => {
      vista.result.current.agregarItem({ concepto: 'Colonia', cantidad: 1, precioUnitario: 250 });
      vista.result.current.setMetodoPago('transferencia');
      vista.result.current.setReferencia('REF-777');
      vista.result.current.setComprobanteUri('file://pago.jpg');
    });

    await act(() => vista.result.current.setMetodoPago('efectivo'));
    expect(vista.result.current.referencia).toBe('');
    expect(vista.result.current.comprobanteUri).toBeNull();
  });

  test('Caso 12: editar desde Cobro -> cancelar restaura snapshot; guardar vuelve a Cobro', async () => {
    const vista = await montar(ANA.id);
    await act(() => {
      vista.result.current.setPaso(3);
      vista.result.current.agregarItem({ concepto: 'Colonia', cantidad: 1, precioUnitario: 250 });
    });

    await act(() => vista.result.current.iniciarEdicionDesdeRevision(2));
    await act(() => vista.result.current.agregarItem({ concepto: 'Extra', cantidad: 1, precioUnitario: 100 }));
    await act(() => vista.result.current.cancelarEdicionDesdeRevision());

    expect(vista.result.current.paso).toBe(3);
    expect(vista.result.current.total).toBe(250);

    await act(() => vista.result.current.iniciarEdicionDesdeRevision(2));
    await act(() => vista.result.current.agregarItem({ concepto: 'Extra', cantidad: 1, precioUnitario: 100 }));
    await act(() => vista.result.current.guardarEdicionDesdeRevision());

    expect(vista.result.current.paso).toBe(3);
    expect(vista.result.current.total).toBe(350);
  });

  test('Caso 14: doble toque rápido en confirmar ejecuta una sola venta y reiniciarNuevaVenta limpia todo', async () => {
    let resolver!: (v: { id: string; idOperacion: string; estadoSync: 'pendiente' }) => void;
    crear.mockImplementation(
      () =>
        new Promise((res) => {
          resolver = res;
        }),
    );

    const vista = await montar(ANA.id);
    await act(() => {
      vista.result.current.agregarItem({ concepto: 'Colonia', cantidad: 1, precioUnitario: 250 });
      vista.result.current.setMetodoPago('efectivo');
    });
    await act(() => {
      vista.result.current.aplicarMontoExacto();
    });

    await act(async () => {
      const p1 = vista.result.current.confirmar();
      const p2 = vista.result.current.confirmar();
      resolver({ id: 'v-99', idOperacion: 'op-99', estadoSync: 'pendiente' });
      await Promise.all([p1, p2]);
    });

    expect(crear).toHaveBeenCalledTimes(1);
    expect(vista.result.current.resultado).toBe('exito');
    expect(vista.result.current.ventaRegistrada?.id).toBe('v-99');

    await act(() => vista.result.current.reiniciarNuevaVenta());
    expect(vista.result.current.paso).toBe(1);
    expect(vista.result.current.clienteId).toBe('');
    expect(vista.result.current.items).toHaveLength(0);
    expect(vista.result.current.resultado).toBeNull();
  });
});
