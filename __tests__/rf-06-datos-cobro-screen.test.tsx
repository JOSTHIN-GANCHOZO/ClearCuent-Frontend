import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';

import type { CuentaCobroLocal } from '@/db/cuentasCobro.repository';
import { DatosCobroScreen } from '@/features/cuenta/components/DatosCobroScreen';
import { useCuentasCobroViewModel } from '@/features/cuenta/hooks/useCuentasCobroViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});
jest.mock('@/features/cuenta/hooks/useCuentasCobroViewModel', () => ({
  useCuentasCobroViewModel: jest.fn(),
  mensajeResultadoCuenta: (codigo: string) => codigo,
}));

const usarVm = useCuentasCobroViewModel as jest.MockedFunction<typeof useCuentasCobroViewModel>;

const CUENTA = (posicion: number): CuentaCobroLocal => ({
  id: `43210000-0000-4000-8000-00000000000${posicion}`,
  posicion,
  banco: `Banco ${posicion}`,
  tipoCuenta: 'Ahorros',
  numeroCuenta: `00012${posicion}`,
  titular: `Titular ${posicion}`,
  actualizadoEn: '2026-12-07T00:00:00.000Z',
});

const vm = (cambios: Partial<ReturnType<typeof useCuentasCobroViewModel>> = {}) => {
  const cuentas = cambios.cuentas ?? [CUENTA(1)];
  const modelo: ReturnType<typeof useCuentasCobroViewModel> = {
    cargando: false,
    error: null,
    sinCopia: false,
    sinConexion: false,
    cuentas,
    contador: `${cuentas.length} de 5`,
    guardando: false,
    errorGuardado: null,
    aviso: null,
    cargar: jest.fn(async () => undefined),
    crear: jest.fn(async () => true),
    editar: jest.fn(async () => true),
    eliminar: jest.fn(async () => true),
    reintentar: jest.fn(async () => undefined),
    ...cambios,
  };
  return modelo;
};

async function montar(cambios: Partial<ReturnType<typeof useCuentasCobroViewModel>> = {}) {
  const modelo = vm(cambios);
  usarVm.mockReturnValue(modelo);
  const vista = await render(<DatosCobroScreen />);
  return { vista, modelo };
}

describe('RF-06 — pantalla Datos de cobro', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  afterEach(async () => cleanup());

  test('RF-06 CA1/CA2: lista banco, tipo, número con ceros, titular y el contador', async () => {
    const { vista } = await montar({ cuentas: [CUENTA(1), CUENTA(2)] });

    expect(vista.getByText('Datos de cobro')).toBeOnTheScreen();
    expect(vista.getByText(/2 de 5/)).toBeOnTheScreen();
    expect(vista.getByText('Banco 1')).toBeOnTheScreen();
    expect(vista.getAllByText('Ahorros').length).toBe(2);
    expect(vista.getByText('000121')).toBeOnTheScreen();
    expect(vista.getByText('000122')).toBeOnTheScreen();
    expect(vista.getByText('Titular 1')).toBeOnTheScreen();
    expect(vista.getByText('Titular 2')).toBeOnTheScreen();
  });

  test('RF-06 CA4: sin conexión muestra el aviso exacto y deshabilita la gestión', async () => {
    const { vista } = await montar({ sinConexion: true });

    expect(
      vista.getByText('Necesitas conexión para gestionar tus cuentas de cobro'),
    ).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Agregar cuenta' })).toBeDisabled();
    expect(vista.getByRole('button', { name: 'Editar cuenta Banco 1' })).toBeDisabled();
    expect(vista.getByRole('button', { name: 'Eliminar cuenta Banco 1' })).toBeDisabled();
  });

  test('RF-06 CA3: con cinco cuentas se deshabilita agregar y avisa el máximo', async () => {
    const { vista } = await montar({
      cuentas: [CUENTA(1), CUENTA(2), CUENTA(3), CUENTA(4), CUENTA(5)],
    });

    expect(vista.getByText(/5 de 5/)).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Agregar cuenta' })).toBeDisabled();
    expect(vista.getByText('Alcanzaste el máximo de 5 cuentas de cobro.')).toBeOnTheScreen();
  });

  test('RF-06: estado vacío confirmado', async () => {
    const { vista } = await montar({ cuentas: [], sinCopia: false });
    expect(vista.getByText('No tienes cuentas de cobro')).toBeOnTheScreen();
  });

  test('RF-06: estado «sin copia» cuando no hay descarga previa', async () => {
    const { vista } = await montar({ cuentas: [], sinCopia: true });
    expect(vista.getByText('Aún no hay una copia guardada')).toBeOnTheScreen();
  });

  test('RF-06: error de carga con reintento', async () => {
    const { vista, modelo } = await montar({
      cuentas: [],
      error: 'No pudimos actualizar tus cuentas. Se muestra la última copia guardada.',
    });

    expect(
      vista.getByText('No pudimos actualizar tus cuentas. Se muestra la última copia guardada.'),
    ).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    });
    expect(modelo.reintentar).toHaveBeenCalledTimes(1);
  });

  test('RF-06: con error y copia local presente se muestran el error y la lista', async () => {
    const { vista } = await montar({
      cuentas: [CUENTA(1), CUENTA(2)],
      error: 'No pudimos actualizar tus cuentas. Se muestra la última copia guardada.',
    });

    expect(
      vista.getByText('No pudimos actualizar tus cuentas. Se muestra la última copia guardada.'),
    ).toBeOnTheScreen();
    expect(vista.getByText('Banco 1')).toBeOnTheScreen();
    expect(vista.getByText('Banco 2')).toBeOnTheScreen();
    expect(vista.getByText('000121')).toBeOnTheScreen();
    expect(vista.queryByText('No tienes cuentas de cobro')).toBeNull();
  });

  test('RF-06: con error y sin cuentas no muestra el vacío «No tienes cuentas de cobro»', async () => {
    const { vista } = await montar({
      cuentas: [],
      sinCopia: false,
      error: 'No pudimos actualizar tus cuentas. Se muestra la última copia guardada.',
    });

    expect(
      vista.getByText('No pudimos actualizar tus cuentas. Se muestra la última copia guardada.'),
    ).toBeOnTheScreen();
    expect(vista.queryByText('No tienes cuentas de cobro')).toBeNull();
    expect(vista.getByRole('button', { name: 'Reintentar' })).toBeOnTheScreen();
  });

  test('RF-06: estado de carga', async () => {
    const { vista } = await montar({ cuentas: [], cargando: true });
    expect(vista.getByText('Cargando cuentas de cobro')).toBeOnTheScreen();
  });

  test('RF-06 CA1: el modal de creación valida antes de llamar al servicio', async () => {
    const { vista, modelo } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });
    expect(vista.getByRole('header', { name: 'Agregar cuenta' })).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Guardar' }));
    });

    expect(vista.getByText('Ingresa el banco.')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa el número de cuenta.')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa el titular.')).toBeOnTheScreen();
    expect(modelo.crear).not.toHaveBeenCalled();
  });

  test('RF-06 CA3: editar abre el modal con los datos precargados', async () => {
    const { vista } = await montar({ cuentas: [CUENTA(1)] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Editar cuenta Banco 1' }));
    });

    expect(vista.getByRole('header', { name: 'Editar cuenta' })).toBeOnTheScreen();
    expect(vista.getByDisplayValue('Banco 1')).toBeOnTheScreen();
    expect(vista.getByRole('radio', { name: 'Ahorros', checked: true })).toBeOnTheScreen();
    expect(vista.getByDisplayValue('000121')).toBeOnTheScreen();
    expect(vista.getByDisplayValue('Titular 1')).toBeOnTheScreen();
  });

  test('RF-06: el modal muestra el subtítulo de comprobantes y recordatorios', async () => {
    const { vista } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });

    expect(
      vista.getByText('Se incluirá en tus comprobantes y recordatorios.'),
    ).toBeOnTheScreen();
  });

  test('RF-06 RNF-03: escribir un banco inválido muestra su error sin pulsar Guardar', async () => {
    const { vista, modelo } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });

    await act(async () => {
      fireEvent.changeText(vista.getByLabelText('Banco'), 'Banco\u0000Inválido');
    });

    expect(vista.getByText('El banco contiene caracteres no permitidos.')).toBeOnTheScreen();
    expect(modelo.crear).not.toHaveBeenCalled();
  });

  test('RF-06 RNF-03: un banco con solo espacios muestra su error sin pulsar Guardar', async () => {
    const { vista, modelo } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });

    await act(async () => {
      fireEvent.changeText(vista.getByLabelText('Banco'), '   ');
    });

    // Solo espacios equivale a vacío tras recortar: se marca como obligatorio.
    expect(vista.getByText('Ingresa el banco.')).toBeOnTheScreen();
    expect(modelo.crear).not.toHaveBeenCalled();
  });

  test('RF-06 RNF-03: borrar el banco y salir del campo (blur) muestra el error de obligatorio', async () => {
    const { vista } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });

    const banco = vista.getByLabelText('Banco');
    await act(async () => {
      fireEvent.changeText(banco, 'Banco Ejemplo');
    });
    // Mientras el valor es válido, no se muestra el error.
    expect(vista.queryByText('Ingresa el banco.')).toBeNull();

    await act(async () => {
      fireEvent.changeText(banco, '');
    });
    await act(async () => {
      fireEvent(banco, 'blur');
    });

    expect(vista.getByText('Ingresa el banco.')).toBeOnTheScreen();
  });

  test('RF-06 RNF-03: tras un intento fallido, corregir un campo limpia su error y conserva los demás', async () => {
    const { vista } = await montar({ cuentas: [] });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Agregar cuenta' }));
    });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Guardar' }));
    });

    expect(vista.getByText('Ingresa el banco.')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa el número de cuenta.')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa el titular.')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.changeText(vista.getByLabelText('Banco'), 'Banco Nuevo');
    });

    expect(vista.queryByText('Ingresa el banco.')).toBeNull();
    expect(vista.getByText('Ingresa el número de cuenta.')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa el titular.')).toBeOnTheScreen();
  });

  test('RF-06 CA3: eliminar pide confirmación con Cancelar/Eliminar', async () => {
    const { vista, modelo } = await montar({ cuentas: [CUENTA(1)] });
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation((_titulo, _mensaje, botones) => {
      botones?.find((boton) => boton.text === 'Eliminar')?.onPress?.();
    });

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Eliminar cuenta Banco 1' }));
    });

    expect(alerta).toHaveBeenCalledWith(
      'Eliminar cuenta',
      expect.stringContaining('Banco 1'),
      expect.arrayContaining([
        expect.objectContaining({ text: 'Cancelar', style: 'cancel' }),
        expect.objectContaining({ text: 'Eliminar', style: 'destructive' }),
      ]),
    );
    expect(modelo.eliminar).toHaveBeenCalledWith(expect.objectContaining({ id: CUENTA(1).id }));
    alerta.mockRestore();
  });
});
