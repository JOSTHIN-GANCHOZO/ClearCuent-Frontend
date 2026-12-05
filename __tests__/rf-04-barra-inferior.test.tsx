import { cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { StyleSheet, Text, type ViewStyle } from 'react-native';

import { BarraInferior } from '@/shared/components/BarraInferior';
import { ProveedorBarraInferior, useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { colores } from '@/shared/theme/colores';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

type PropsBarra = {
  index: number;
  navigateToTab?: jest.Mock;
};

const NOMBRES_PESTANAS = [
  'Panel',
  'Clientes',
  'Ventas',
  'Egresos, próximamente, no disponible',
  'Perfil',
];

function crearPropsBarra({ index, navigateToTab = jest.fn() }: PropsBarra) {
  return {
    state: {
      index,
      routes: [
        { key: 'panel-key', name: 'panel' },
        { key: 'clientes-key', name: 'clientes' },
        { key: 'ventas-key', name: 'ventas' },
        { key: 'perfil-key', name: 'perfil' },
      ],
    },
    navigateToTab,
  } as unknown as Parameters<typeof BarraInferior>[0];
}

async function renderBarra({ index, navigateToTab = jest.fn() }: PropsBarra) {
  const vista = await render(
    <ProveedorBarraInferior>
      <BarraInferior {...crearPropsBarra({ index, navigateToTab })} />
    </ProveedorBarraInferior>,
  );
  return { ...vista, navigateToTab };
}

type VistaBarra = Awaited<ReturnType<typeof renderBarra>>;

function obtenerPildora(vista: VistaBarra, nombreAccesible: string) {
  const pestana = vista.getByRole('tab', { name: nombreAccesible });
  // RN #52415: la píldora debe conservar el View nativo (collapsable={false}).
  // Se filtra por radio 14 para no confundirla con la pestaña, que también es colapsable={false}.
  const [pildora] = pestana.queryAll(
    (nodo) =>
      nodo.props.collapsable === false &&
      (StyleSheet.flatten(nodo.props.style) as ViewStyle | undefined)?.borderRadius === 14,
  );
  if (!pildora) throw new Error(`No se encontró la píldora de ${nombreAccesible}`);
  return {
    instancia: pildora,
    estilo: (StyleSheet.flatten(pildora.props.style) ?? {}) as ViewStyle,
  };
}

function ControlOcultar() {
  const { setOculta } = useBarraInferior();
  return <Text onPress={() => setOculta(true)}>ocultar</Text>;
}

describe('RF-04 CA1/UI — Barra inferior persistente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(async () => {
    await cleanup();
  });

  test('RF-04 CA1/RF-10: muestra 5 pestañas con Panel, Clientes y Perfil seleccionables', async () => {
    const { getAllByRole, getByLabelText, getByRole } = await renderBarra({ index: 0 });
    const tabs = getAllByRole('tab');

    expect(tabs).toHaveLength(5);
    expect(getByLabelText('Navegación principal')).toHaveProp('accessibilityRole', 'tablist');
    expect(getByRole('tab', { name: 'Panel' })).toHaveProp('accessibilityState', {
      disabled: undefined,
      selected: true,
    });
    expect(getByRole('tab', { name: 'Perfil' })).toHaveProp('accessibilityState', {
      disabled: undefined,
      selected: false,
    });
    expect(getByRole('tab', { name: 'Clientes' })).toHaveProp('accessibilityState', {
      disabled: undefined,
      selected: false,
    });
  });

  test('RF-04 CA1/RF-17: Ventas está disponible y Egresos sigue deshabilitado', async () => {
    const navigateToTab = jest.fn();
    const { getByRole } = await renderBarra({ index: 0, navigateToTab });

    const ventas = getByRole('tab', { name: 'Ventas' });
    expect(ventas).toHaveProp('accessibilityState', { disabled: undefined, selected: false });
    await fireEvent.press(ventas);
    expect(navigateToTab).toHaveBeenCalledWith('ventas-key');

    const egresos = getByRole('tab', { name: 'Egresos, próximamente, no disponible' });
    expect(egresos).toHaveProp('accessibilityState', { disabled: true, selected: false });
    await fireEvent.press(egresos);
    expect(navigateToTab).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1/RF-10: tocar una pestaña disponible navega solo cuando no está seleccionada', async () => {
    const navigateToTab = jest.fn();
    const { getByRole } = await renderBarra({ index: 0, navigateToTab });

    await fireEvent.press(getByRole('tab', { name: 'Panel' }));
    expect(navigateToTab).not.toHaveBeenCalled();

    await fireEvent.press(getByRole('tab', { name: 'Clientes' }));
    expect(navigateToTab).toHaveBeenCalledTimes(1);
    expect(navigateToTab).toHaveBeenCalledWith('clientes-key');
  });

  test('RF-04 CA1: la barra se oculta cuando el contexto la marca como oculta', async () => {
    const props = {
      state: {
        index: 0,
        routes: [
          { key: 'panel-key', name: 'panel' },
          { key: 'clientes-key', name: 'clientes' },
          { key: 'ventas-key', name: 'ventas' },
          { key: 'perfil-key', name: 'perfil' },
        ],
      },
      navigateToTab: jest.fn(),
    } as unknown as Parameters<typeof BarraInferior>[0];

    const vista = await render(
      <ProveedorBarraInferior>
        <ControlOcultar />
        <BarraInferior {...props} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByLabelText('Navegación principal')).toBeOnTheScreen();
    await fireEvent.press(vista.getByText('ocultar'));
    expect(vista.queryByLabelText('Navegación principal')).toBeNull();
  });

  test('RF-04 CA1 (RN #52415): la píldora mantiene fondo base y la activa usa mentaClaro', async () => {
    const vista = await renderBarra({ index: 0 });
    const pildoras = NOMBRES_PESTANAS.map((nombre) => obtenerPildora(vista, nombre));

    for (const { instancia, estilo } of pildoras) {
      // El fondo debe existir desde el montaje: undefined/transparente pierde el radio en Android.
      expect(estilo.backgroundColor).toBeDefined();
      expect(estilo.backgroundColor).not.toBe('transparent');
      expect(estilo.borderRadius).toBe(14);
      expect(estilo.overflow).toBe('hidden');
      expect(estilo.width).toBe(40);
      expect(estilo.height).toBe(28);
      expect(instancia).toHaveProp('collapsable', false);
    }

    expect(pildoras[0]?.estilo.backgroundColor).toBe(colores.mentaClaro);
    for (const inactiva of pildoras.slice(1)) {
      expect(inactiva.estilo.backgroundColor).toBe(colores.superficie);
    }

    await vista.rerender(
      <ProveedorBarraInferior>
        <BarraInferior {...crearPropsBarra({ index: 3 })} />
      </ProveedorBarraInferior>,
    );

    expect(obtenerPildora(vista, 'Panel').estilo.backgroundColor).toBe(colores.superficie);
    const pildoraPerfil = obtenerPildora(vista, 'Perfil');
    expect(pildoraPerfil.estilo.backgroundColor).toBe(colores.mentaClaro);
    expect(pildoraPerfil.instancia).toHaveProp('collapsable', false);
  });

  test('RF-04 CA1: el auxiliar Próximamente se ve pero no duplica el anuncio accesible', async () => {
    const vista = await renderBarra({ index: 0 });

    expect(vista.queryByText('Próximamente')).toBeNull();
    const auxiliares = vista.getAllByText('Próximamente', { includeHiddenElements: true });
    expect(auxiliares).toHaveLength(1);
    for (const auxiliar of auxiliares) {
      expect(auxiliar).toHaveProp('accessibilityElementsHidden', true);
      expect(auxiliar).toHaveProp('importantForAccessibility', 'no-hide-descendants');
    }
  });
});
