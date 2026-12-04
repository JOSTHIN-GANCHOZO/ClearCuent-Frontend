import { useEffect, useState } from 'react';

import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Alert, Text } from 'react-native';

import ConfirmarCodigoRoute from '../app/confirmar-codigo';
import LoginRoute from '../app/login';
import NuevaContrasenaRoute from '../app/nueva-contrasena';
import RecuperarContrasenaRoute from '../app/recuperar-contrasena';
import {
  ProveedorRecuperacionContrasena,
  useFlujoRecuperacionContrasena,
} from '@/features/cuenta/components/ProveedorRecuperacionContrasena';

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockDispatch = jest.fn();
let mockFocusActivo = true;
let antesDeSalir: ((evento: EventoAntesDeSalir) => void) | undefined;

type EventoAntesDeSalir = {
  data: { action: { type: string } };
  preventDefault: jest.Mock;
};

const mockNavigation = {
  addListener: (_evento: string, listener: (evento: EventoAntesDeSalir) => void) => {
    antesDeSalir = listener;
    return jest.fn();
  },
  dispatch: mockDispatch,
};

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (callback: () => void | (() => void)) => {
      React.useEffect(() => {
        if (mockFocusActivo) return callback();
        return undefined;
      }, [callback]);
    },
    useNavigation: () => mockNavigation,
    useRouter: () => ({ dismissTo: mockDismissTo, push: mockPush, replace: mockReplace }),
  };
});

jest.mock('@/features/cuenta/hooks/useRecuperacionAutenticacionViewModel', () => ({
  useRecuperacionAutenticacionViewModel: () => ({
    solicitar: async () => ({ tipo: 'exito' as const }),
    confirmar: async () => ({
      tipo: 'exito' as const,
      comprobanteRecuperacion: 'comprobante-sintetico',
      expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    }),
    restablecer: async () => ({ tipo: 'exito' as const }),
  }),
}));

function Sembrar({
  children,
  comprobante,
  correo,
}: {
  children: React.ReactNode;
  comprobante?: string;
  correo?: string;
}) {
  const flujo = useFlujoRecuperacionContrasena();
  const [listo, setListo] = useState(false);

  useEffect(() => {
    if (correo) flujo.guardarCorreo(correo);
    if (comprobante) {
      flujo.guardarComprobante(comprobante, new Date(Date.now() + 10 * 60 * 1000).toISOString());
    }
    setListo(true);
    // La semilla se aplica una sola vez para representar el estado en memoria de las rutas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return listo ? children : null;
}

const conFlujo = (contenido: React.ReactNode, correo?: string, comprobante?: string) => (
  <ProveedorRecuperacionContrasena>
    <Sembrar comprobante={comprobante} correo={correo}>
      {contenido}
    </Sembrar>
  </ProveedorRecuperacionContrasena>
);

function CorreoEnMemoria() {
  const flujo = useFlujoRecuperacionContrasena();
  return <Text>{flujo.correo ?? 'sin-correo'}</Text>;
}

function ComprobanteEnMemoria() {
  const flujo = useFlujoRecuperacionContrasena();
  return <Text>{flujo.comprobante ? 'con-comprobante' : 'sin-comprobante'}</Text>;
}

describe('Rutas RF-03 — navegación protegida', () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockDispatch.mockReset();
    mockFocusActivo = true;
    antesDeSalir = undefined;
  });

  test('RF-03 CA2: confirmar código sin correo vuelve al primer paso', async () => {
    await render(conFlujo(<ConfirmarCodigoRoute />));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/recuperar-contrasena'));
  });

  test('RF-03 CA2: nueva contraseña sin comprobante vuelve al primer paso', async () => {
    await render(conFlujo(<NuevaContrasenaRoute />, 'comerciante@example.com'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/recuperar-contrasena'));
  });

  test('RF-03 CA2: el gesto de salida confirma antes de abandonar el código', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(conFlujo(<ConfirmarCodigoRoute />, 'comerciante@example.com'));
    await waitFor(() => expect(antesDeSalir).toBeDefined());
    const evento: EventoAntesDeSalir = {
      data: { action: { type: 'GO_BACK' } },
      preventDefault: jest.fn(),
    };

    await act(async () => antesDeSalir?.(evento));

    expect(evento.preventDefault).toHaveBeenCalledTimes(1);
    expect(alerta).toHaveBeenCalledWith(
      '¿Salir de la recuperación?',
      'Se borrarán los datos de este proceso.',
      expect.any(Array),
    );
    const acciones = alerta.mock.calls[0]?.[2];
    const confirmar = acciones?.find((accion) => accion.text === 'Salir');
    await act(async () => confirmar?.onPress?.());
    expect(mockDispatch).toHaveBeenCalledWith(evento.data.action);
    alerta.mockRestore();
  });

  test('RF-03 CA2/CA3: tras cambiar la contraseña vuelve al login sin iniciar sesión', async () => {
    const vista = await render(
      conFlujo(
        <NuevaContrasenaRoute />,
        'comerciante@example.com',
        'comprobante-sintetico',
      ),
    );

    await fireEvent.changeText(vista.getByLabelText('Nueva contraseña'), 'ClaveNuevaSegura2!');
    await fireEvent.changeText(
      vista.getByLabelText('Confirmar contraseña'),
      'ClaveNuevaSegura2!',
    );
    await fireEvent.press(vista.getByRole('button', { name: 'Cambiar contraseña' }));

    await waitFor(() =>
      expect(mockDismissTo).toHaveBeenCalledWith('/login'),
    );
    // RF-03 CA2: el guard no debe devolver al primer paso después del éxito.
    expect(mockReplace).not.toHaveBeenCalledWith('/recuperar-contrasena');
    expect(mockPush).not.toHaveBeenCalledWith('/recuperar-contrasena');
    expect(mockDismissTo).not.toHaveBeenCalledWith('/recuperar-contrasena');
  });

  test('RF-03 CA2/CA3: con código montado detrás, el éxito sale a login con correo y sin rebote', async () => {
    // La pantalla Código permanece montada pero desenfocada debajo de Nueva contraseña/Login.
    mockFocusActivo = false;
    const vista = await render(
      conFlujo(
        <>
          <ConfirmarCodigoRoute />
          <NuevaContrasenaRoute />
          <LoginRoute />
          <CorreoEnMemoria />
          <ComprobanteEnMemoria />
        </>,
        'comerciante@example.com',
        'comprobante-sintetico',
      ),
    );

    await fireEvent.changeText(vista.getByLabelText('Nueva contraseña'), 'ClaveNuevaSegura2!');
    await fireEvent.changeText(
      vista.getByLabelText('Confirmar contraseña'),
      'ClaveNuevaSegura2!',
    );
    await fireEvent.press(vista.getByRole('button', { name: 'Cambiar contraseña' }));

    await waitFor(() =>
      expect(mockDismissTo).toHaveBeenCalledWith('/login'),
    );
    expect(await vista.findByText('Contraseña actualizada')).toBeOnTheScreen();
    expect(vista.getByLabelText('Correo electrónico')).toHaveProp(
      'value',
      'comerciante@example.com',
    );
    expect(await vista.findByText('comerciante@example.com')).toBeOnTheScreen();
    expect(await vista.findByText('sin-comprobante')).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalledWith('/recuperar-contrasena');
    expect(mockPush).not.toHaveBeenCalledWith('/recuperar-contrasena');
  });

  test('RF-03 CA2: volver al login desde el correo limpia el estado en memoria', async () => {
    const vista = await render(
      conFlujo(
        <>
          <RecuperarContrasenaRoute />
          <CorreoEnMemoria />
        </>,
        'comerciante@example.com',
      ),
    );

    expect(vista.getByText('comerciante@example.com')).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Volver a iniciar sesión' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(await vista.findByText('sin-correo')).toBeOnTheScreen();
  });
});
