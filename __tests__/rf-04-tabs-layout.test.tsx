import { cleanup, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import type { ReactNode } from 'react';

import TabsLayout from '../app/(tabs)/_layout';

type PropsTabs = {
  children?: ReactNode;
  screenOptions?: Record<string, unknown>;
  tabBar?: (props: Record<string, unknown>) => ReactNode;
};

jest.mock('expo-router/tabs', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    Tabs: Object.assign(
      ({ children, tabBar }: PropsTabs) =>
        React.createElement('tabs-host', { tabBar }, children),
      {
        Screen: ({ name }: { name: string }) => React.createElement('tabs-screen', { name }),
      },
    ),
  };
});

describe('RF-04 CA1/UI — Layout de pestañas', () => {
  afterEach(async () => {
    await cleanup();
  });

  test('RF-04 CA1/RF-10/RF-17: el layout registra Panel, Clientes, Ventas y Perfil y conserva la barra propia', async () => {
    const vista = await render(<TabsLayout />);

    const pantallas = vista.container.queryAll((nodo) => nodo.type === 'tabs-screen');
    expect(pantallas.map((pantalla) => pantalla.props.name)).toStrictEqual([
      'panel',
      'clientes',
      'ventas',
      'egresos',
      'perfil',
    ]);

    const [host] = vista.container.queryAll((nodo) => nodo.type === 'tabs-host');
    expect(typeof host?.props.tabBar).toBe('function');
  });
});
