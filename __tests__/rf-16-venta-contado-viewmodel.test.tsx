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

async function completarFormulario(vista: Awaited<ReturnType<typeof montar>>) {
  await act(() => vista.result.current.actualizarItem(0, { concepto: 'Producto', precioUnitario: 500 }));
  await act(() => vista.result.current.setMetodoPago('efectivo'));
}

describe('RF-16 — ViewModel de venta al contado (VTA-06)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listar.mockResolvedValue([ANA]);
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    crear.mockResolvedValue({ id: 'venta', idOperacion: 'op', estadoSync: 'pendiente' });
  });

  afterEach(async () => cleanup());

  test('RF-16 CA1/CA2: estado inicial sin cliente, un ítem vacío, sin método y sin poder revisar', async () => {
    const vista = await montar();
    expect(vista.result.current.clienteId).toBe('');
    expect(vista.result.current.items).toHaveLength(1);
    expect(vista.result.current.metodoPago).toBeUndefined();
    expect(vista.result.current.puedeRevisar).toBe(false);
    expect(vista.result.current.online).toBe(true);
    expect(listar).toHaveBeenCalledWith('');
  });

  test('RF-16 CA2: el cliente es opcional: seleccionar y quitar', async () => {
    const vista = await montar();
    expect(vista.result.current.clientes).toEqual([ANA]);

    await act(() => vista.result.current.seleccionarCliente(ANA.id));
    expect(vista.result.current.clienteId).toBe(ANA.id);
    expect(vista.result.current.clienteNombre).toBe('Ana Cliente');

    await act(() => vista.result.current.quitarCliente());
    expect(vista.result.current.clienteId).toBe('');
    expect(vista.result.current.clienteNombre).toBe('');
  });

  test('RF-16 CA2: la búsqueda vuelve a consultar clientes con el texto', async () => {
    const vista = await montar();
    listar.mockResolvedValueOnce([ANA]);
    await act(async () => {
      vista.result.current.buscar('Ana');
      await Promise.resolve();
    });
    expect(vista.result.current.busqueda).toBe('Ana');
    expect(listar).toHaveBeenCalledWith('Ana');
  });

  test('H-1: el cliente inicial se preselecciona y resuelve su nombre', async () => {
    const vista = await montar(ANA.id);
    expect(vista.result.current.clienteId).toBe(ANA.id);
    expect(vista.result.current.clienteNombre).toBe('Ana Cliente');
  });

  test('B-3: elegir efectivo limpia la referencia y no la incluye en los datos', async () => {
    const vista = await montar();
    await completarFormulario(vista);

    await act(() => vista.result.current.setMetodoPago('transferencia'));
    await act(() => vista.result.current.setReferencia('REF-9'));
    expect(vista.result.current.referencia).toBe('REF-9');

    await act(() => vista.result.current.setMetodoPago('efectivo'));
    expect(vista.result.current.referencia).toBe('');
    expect(vista.result.current.datos.referencia).toBeUndefined();

    await act(async () => {
      await vista.result.current.confirmar();
    });
    const enviado = crear.mock.calls[0]![0];
    expect(enviado.metodoPago).toBe('efectivo');
    expect(enviado.referencia).toBeUndefined();
  });

  test('RF-15 CA1: agregar, editar y quitar ítems recalcula el total', async () => {
    const vista = await montar();

    await act(() => vista.result.current.agregarItem());
    expect(vista.result.current.items).toHaveLength(2);

    await act(() => vista.result.current.actualizarItem(0, { concepto: 'Producto', precioUnitario: 500 }));
    await act(() => vista.result.current.actualizarItem(1, { concepto: 'Otro', cantidad: 2, precioUnitario: 300 }));
    expect(vista.result.current.total).toBe(1100);

    await act(() => vista.result.current.quitarItem(0));
    expect(vista.result.current.items).toHaveLength(1);
    expect(vista.result.current.items[0]!.concepto).toBe('Otro');
    expect(vista.result.current.total).toBe(600);
  });

  test('RF-16 CA1: el método de pago es obligatorio para revisar', async () => {
    const vista = await montar();
    await act(() => vista.result.current.actualizarItem(0, { concepto: 'Producto', precioUnitario: 500 }));
    expect(vista.result.current.puedeRevisar).toBe(false);

    await act(() => vista.result.current.setMetodoPago('efectivo'));
    expect(vista.result.current.puedeRevisar).toBe(true);
  });

  test('RF-15 CA2: un ítem inválido deja el total en 0 y no permite revisar', async () => {
    const vista = await montar();
    await act(() => vista.result.current.actualizarItem(0, { concepto: 'Producto', precioUnitario: 0 }));
    await act(() => vista.result.current.setMetodoPago('efectivo'));
    expect(vista.result.current.total).toBe(0);
    expect(vista.result.current.puedeRevisar).toBe(false);
  });

  test('RF-16 CA3: la referencia es opcional y se normaliza con trim en los datos', async () => {
    const vista = await montar();
    await completarFormulario(vista);
    await act(() => vista.result.current.setMetodoPago('transferencia'));
    expect(vista.result.current.puedeRevisar).toBe(true);

    await act(() => vista.result.current.setReferencia('  REF-9  '));
    expect(vista.result.current.datos.referencia).toBe('REF-9');
  });

  test('RF-16 CA4: confirmar llama a crearVentaContadoLocal y marca éxito', async () => {
    const vista = await montar();
    await completarFormulario(vista);
    await act(async () => {
      await vista.result.current.confirmar();
    });

    expect(crear).toHaveBeenCalledTimes(1);
    const enviado = crear.mock.calls[0]![0];
    expect(enviado).toEqual(expect.objectContaining({ metodoPago: 'efectivo' }));
    expect(enviado.clienteId).toBeUndefined();
    expect(vista.result.current.resultado).toBe('exito');
    expect(vista.result.current.guardando).toBe(false);
  });

  test('RF-16 CA4: un doble toque no registra dos veces', async () => {
    const vista = await montar();
    await completarFormulario(vista);

    let resolver!: (valor: unknown) => void;
    crear.mockReturnValueOnce(
      new Promise<unknown>((res) => {
        resolver = res;
      }) as never,
    );

    await act(async () => {
      void vista.result.current.confirmar();
      void vista.result.current.confirmar();
    });
    expect(crear).toHaveBeenCalledTimes(1);
    expect(vista.result.current.guardando).toBe(true);

    await act(async () => {
      resolver({ id: 'venta', idOperacion: 'op', estadoSync: 'pendiente' });
    });
    expect(vista.result.current.guardando).toBe(false);
    expect(vista.result.current.resultado).toBe('exito');
  });

  test('RF-16: sin conexión se marca offline y el guardado local sigue funcionando', async () => {
    conexion.mockResolvedValue(false);
    const vista = await montar();
    expect(vista.result.current.online).toBe(false);

    await completarFormulario(vista);
    await act(async () => {
      await vista.result.current.confirmar();
    });
    expect(crear).toHaveBeenCalledTimes(1);
    expect(vista.result.current.resultado).toBe('exito');
  });

  test('RF-16: un error conserva los datos y permite reintentar', async () => {
    const vista = await montar();
    await completarFormulario(vista);
    crear.mockRejectedValueOnce(new Error('sqlite'));

    await act(async () => {
      await vista.result.current.confirmar();
    });
    expect(vista.result.current.resultado).toBe('error');
    expect(vista.result.current.items[0]!.concepto).toBe('Producto');

    await act(async () => {
      await vista.result.current.confirmar();
    });
    expect(crear).toHaveBeenCalledTimes(2);
    expect(vista.result.current.resultado).toBe('exito');
  });

  test('RF-16: revisar exige datos válidos y volver a editar cierra el resumen', async () => {
    const vista = await montar();
    await act(() => vista.result.current.irAResumen());
    expect(vista.result.current.mostrarResumen).toBe(false);

    await completarFormulario(vista);
    await act(() => vista.result.current.irAResumen());
    expect(vista.result.current.mostrarResumen).toBe(true);

    await act(() => vista.result.current.volverAEditar());
    expect(vista.result.current.mostrarResumen).toBe(false);
    expect(vista.result.current.resultado).toBeNull();
  });
});
