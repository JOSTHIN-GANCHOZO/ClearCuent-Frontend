import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import {
  listarCuentasCobroLocal,
  obtenerEstadoCopiaCuentasCobro,
  type CuentaCobroLocal,
} from '@/db/cuentasCobro.repository';
import { observarConexion } from '@/services/conexion.service';
import {
  crearCuentaCobroOnline,
  editarCuentaCobroOnline,
  eliminarCuentaCobroOnline,
  gestionDisponible,
  listarCuentasCobroOnline,
} from '@/services/cuentasCobro.service';
import {
  mensajeResultadoCuenta,
  useCuentasCobroViewModel,
} from '@/features/cuenta/hooks/useCuentasCobroViewModel';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/cuentasCobro.repository', () => ({
  listarCuentasCobroLocal: jest.fn(),
  obtenerEstadoCopiaCuentasCobro: jest.fn(),
}));
jest.mock('@/services/cuentasCobro.service', () => ({
  crearCuentaCobroOnline: jest.fn(),
  editarCuentaCobroOnline: jest.fn(),
  eliminarCuentaCobroOnline: jest.fn(),
  gestionDisponible: jest.fn(),
  listarCuentasCobroOnline: jest.fn(),
}));
jest.mock('@/services/conexion.service', () => ({ observarConexion: jest.fn() }));

const CUENTA: CuentaCobroLocal = {
  id: '43210000-0000-4000-8000-000000000001',
  posicion: 1,
  banco: 'Banco Ejemplo',
  tipoCuenta: 'Ahorros',
  numeroCuenta: '000123',
  titular: 'Persona Ejemplo',
  actualizadoEn: '2026-12-07T00:00:00.000Z',
};
const OTRA: CuentaCobroLocal = { ...CUENTA, id: '43210000-0000-4000-8000-000000000002', posicion: 2 };
const VALIDO = {
  banco: 'Banco Ejemplo',
  tipoCuenta: 'Ahorros',
  numeroCuenta: '000123',
  titular: 'Persona Ejemplo',
};

const listarLocalMock = listarCuentasCobroLocal as jest.MockedFunction<
  typeof listarCuentasCobroLocal
>;
const estadoMock = obtenerEstadoCopiaCuentasCobro as jest.MockedFunction<
  typeof obtenerEstadoCopiaCuentasCobro
>;
const observarMock = observarConexion as jest.MockedFunction<typeof observarConexion>;
const gestionMock = gestionDisponible as jest.MockedFunction<typeof gestionDisponible>;
const listarOnlineMock = listarCuentasCobroOnline as jest.MockedFunction<
  typeof listarCuentasCobroOnline
>;
const crearMock = crearCuentaCobroOnline as jest.MockedFunction<typeof crearCuentaCobroOnline>;
const editarMock = editarCuentaCobroOnline as jest.MockedFunction<typeof editarCuentaCobroOnline>;
const eliminarMock = eliminarCuentaCobroOnline as jest.MockedFunction<
  typeof eliminarCuentaCobroOnline
>;

async function montar() {
  const vista = await renderHook(() => useCuentasCobroViewModel());
  await act(async () => {
    await vista.result.current.cargar();
  });
  return vista;
}

describe('RF-06 — ViewModel de cuentas de cobro', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listarLocalMock.mockResolvedValue([CUENTA]);
    estadoMock.mockResolvedValue({ tipo: 'copia', actualizadoEn: CUENTA.actualizadoEn });
    observarMock.mockReturnValue(() => undefined);
    gestionMock.mockResolvedValue(true);
    listarOnlineMock.mockResolvedValue({ tipo: 'exito', cuentas: [CUENTA, OTRA] });
    crearMock.mockResolvedValue('exito');
    editarMock.mockResolvedValue('exito');
    eliminarMock.mockResolvedValue('exito');
  });

  afterEach(async () => cleanup());

  test('RF-06 CA2: lee primero la copia local y luego refresca online', async () => {
    const orden: string[] = [];
    listarLocalMock.mockImplementation(async () => {
      orden.push('local');
      return [CUENTA];
    });
    listarOnlineMock.mockImplementation(async () => {
      orden.push('online');
      return { tipo: 'exito', cuentas: [CUENTA, OTRA] };
    });

    const vista = await montar();

    expect(orden).toEqual(['local', 'online']);
    expect(vista.result.current.cuentas.map((cuenta) => cuenta.id)).toEqual([
      CUENTA.id,
      OTRA.id,
    ]);
    expect(vista.result.current.sinCopia).toBe(false);
    expect(vista.result.current.cargando).toBe(false);
  });

  test('RF-06 CA4: sin conexión marca `sinConexion` y usa el mensaje exacto', async () => {
    gestionMock.mockResolvedValue(false);
    listarOnlineMock.mockResolvedValue({ tipo: 'sinConexion' });

    const vista = await montar();

    expect(vista.result.current.sinConexion).toBe(true);
    expect(listarOnlineMock).not.toHaveBeenCalled();
    expect(vista.result.current.cuentas).toEqual([CUENTA]);
    expect(mensajeResultadoCuenta('sinConexion')).toBe(
      'Necesitas conexión para gestionar tus cuentas de cobro',
    );
  });

  test('RF-06 CA1: crear recarga la lista tras el éxito', async () => {
    const vista = await montar();
    const lecturasIniciales = listarLocalMock.mock.calls.length;

    let exito!: boolean;
    await act(async () => {
      exito = await vista.result.current.crear(VALIDO);
    });

    expect(exito).toBe(true);
    expect(crearMock).toHaveBeenCalledWith(VALIDO);
    expect(listarLocalMock.mock.calls.length).toBeGreaterThan(lecturasIniciales);
    expect(estadoMock.mock.calls.length).toBeGreaterThan(1);
  });

  test('RF-06 CA3: editar recarga la lista con los cambios', async () => {
    const vista = await montar();
    const lecturasIniciales = listarLocalMock.mock.calls.length;

    let exito!: boolean;
    await act(async () => {
      exito = await vista.result.current.editar(CUENTA, {
        ...VALIDO,
        titular: 'Nuevo titular',
      });
    });

    expect(exito).toBe(true);
    expect(editarMock).toHaveBeenCalledWith(CUENTA.id, { titular: 'Nuevo titular' });
    expect(listarLocalMock.mock.calls.length).toBeGreaterThan(lecturasIniciales);
  });

  test('RF-06 CA3: eliminar recarga la lista tras el éxito', async () => {
    const vista = await montar();
    const lecturasIniciales = listarLocalMock.mock.calls.length;

    let exito!: boolean;
    await act(async () => {
      exito = await vista.result.current.eliminar(CUENTA);
    });

    expect(exito).toBe(true);
    expect(eliminarMock).toHaveBeenCalledWith(CUENTA.id);
    expect(listarLocalMock.mock.calls.length).toBeGreaterThan(lecturasIniciales);
  });

  test('RF-06: una operación concurrente no se duplica', async () => {
    const vista = await montar();
    let resolver!: (resultado: 'exito') => void;
    crearMock.mockReturnValueOnce(
      new Promise<'exito'>((res) => {
        resolver = res;
      }),
    );

    let primera!: Promise<boolean>;
    let segunda!: Promise<boolean>;
    await act(async () => {
      primera = vista.result.current.crear(VALIDO);
      segunda = vista.result.current.crear(VALIDO);
    });

    expect(crearMock).toHaveBeenCalledTimes(1);
    expect(vista.result.current.guardando).toBe(true);

    await act(async () => {
      resolver('exito');
      await primera;
      await segunda;
    });
    expect(vista.result.current.guardando).toBe(false);
  });

  test('RF-06: la validación local impide llamar al servicio', async () => {
    const vista = await montar();

    let exito!: boolean;
    await act(async () => {
      exito = await vista.result.current.crear({ ...VALIDO, banco: '' });
    });

    expect(exito).toBe(false);
    expect(crearMock).not.toHaveBeenCalled();
    expect(vista.result.current.errorGuardado).toBe('datosInvalidos');
  });

  test('RF-06: copiaDesactualizada cierra el guardado, recarga y avisa lo exacto', async () => {
    const vista = await montar();
    crearMock.mockResolvedValueOnce('copiaDesactualizada');
    const lecturasIniciales = listarLocalMock.mock.calls.length;

    let exito!: boolean;
    await act(async () => {
      exito = await vista.result.current.crear(VALIDO);
    });

    expect(exito).toBe(true);
    expect(vista.result.current.guardando).toBe(false);
    expect(listarLocalMock.mock.calls.length).toBeGreaterThan(lecturasIniciales);
    expect(vista.result.current.aviso).toBe(
      'Guardamos el cambio, pero no pudimos actualizar la lista. Revisa tu conexión.',
    );
    expect(vista.result.current.errorGuardado).toBeNull();
  });
});
