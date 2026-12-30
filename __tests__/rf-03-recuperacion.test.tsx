import { useEffect, useState } from 'react';

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, jest, test } from '@jest/globals';

import {
  CodigoRecuperacionScreen,
  CorreoRecuperacionScreen,
  NuevaContrasenaScreen,
} from '@/features/cuenta/components/RecuperacionContrasenaScreen';
import {
  ProveedorRecuperacionContrasena,
  useFlujoRecuperacionContrasena,
} from '@/features/cuenta/components/ProveedorRecuperacionContrasena';

const mockSolicitar = jest.fn(async (_correo: string) => ({ tipo: 'exito' as const }));
const mockConfirmar = jest.fn(async (_correo: string, _codigo: string) => ({
  tipo: 'exito' as const,
  comprobanteRecuperacion: 'comprobante-sintetico',
  expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
}));
const mockRestablecer = jest.fn(
  async (_comprobante: string, _nueva: string, _confirmar: string) => ({ tipo: 'exito' as const }),
);

jest.mock('@/features/cuenta/hooks/useRecuperacionAutenticacionViewModel', () => ({
  useRecuperacionAutenticacionViewModel: () => ({
    solicitar: mockSolicitar,
    confirmar: mockConfirmar,
    restablecer: mockRestablecer,
  }),
}));

const CORREO = 'comerciante@example.com';
const CONTRASENA = 'ClaveNuevaSegura2!';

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

describe('Recuperación de contraseña RF-03 v0.2', () => {
  test('RF-03 CA1: el correo usa un solo título, sin marca y con placeholder aprobado', async () => {
    const onCodigo = jest.fn();
    const vista = await render(
      conFlujo(<CorreoRecuperacionScreen onCodigo={onCodigo} onLogin={jest.fn()} />),
    );

    expect(vista.getAllByRole('header')).toHaveLength(1);
    expect(vista.getByText('Recupera tu contraseña')).toBeOnTheScreen();
    expect(vista.queryByText('ClearCuent')).toBeNull();
    expect(vista.getByPlaceholderText('Escribe el correo asociado a tu cuenta')).toBeOnTheScreen();

    await fireEvent.changeText(vista.getByLabelText('Correo'), 'correo-invalido');
    expect(await vista.findByText('Ingresa un correo válido.')).toBeOnTheScreen();

    await fireEvent.changeText(vista.getByLabelText('Correo'), CORREO);
    await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));

    await waitFor(() => expect(onCodigo).toHaveBeenCalledTimes(1));
    expect(mockSolicitar).toHaveBeenCalledWith(CORREO);
  });

  test('RF-03 CA1: la solicitud exitosa avanza solo al confirmar el código', async () => {
    const onNuevaContrasena = jest.fn();
    const vista = await render(
      conFlujo(
        <CodigoRecuperacionScreen
          onCambiarCorreo={jest.fn()}
          onNuevaContrasena={onNuevaContrasena}
        />,
        CORREO,
      ),
    );

    expect(vista.getByText('Confirma el código')).toBeOnTheScreen();
    expect(vista.getByLabelText('Código de 6 dígitos')).toBeOnTheScreen();
    expect(vista.getByText('Ingresa los 6 dígitos que recibiste por correo.')).toBeOnTheScreen();
    expect(
      vista.getByText('Si el correo está registrado, recibirás un código.'),
    ).toBeOnTheScreen();
    expect(vista.queryByText('ClearCuent')).toBeNull();

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), '123');
    await fireEvent.press(vista.getByRole('button', { name: 'Confirmar código' }));
    expect(await vista.findByText('Ingresa los 6 dígitos.')).toBeOnTheScreen();
    expect(mockConfirmar).not.toHaveBeenCalled();

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), '123456');
    await fireEvent.press(vista.getByRole('button', { name: 'Confirmar código' }));

    await waitFor(() => expect(onNuevaContrasena).toHaveBeenCalledTimes(1));
    expect(mockConfirmar).toHaveBeenCalledWith(CORREO, '123456');
  });

  test('RF-03 CA4: un código inválido se muestra sin avanzar y permite reenviar', async () => {
    mockConfirmar.mockResolvedValueOnce({ tipo: 'codigoInvalidoOVencido' } as never);
    const onNuevaContrasena = jest.fn();
    const vista = await render(
      conFlujo(
        <CodigoRecuperacionScreen
          onCambiarCorreo={jest.fn()}
          onNuevaContrasena={onNuevaContrasena}
        />,
        CORREO,
      ),
    );

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), '000000');
    await fireEvent.press(vista.getByRole('button', { name: 'Confirmar código' }));

    expect(
      await vista.findByText('El código es inválido o venció. Solicita uno nuevo.'),
    ).toBeOnTheScreen();
    expect(onNuevaContrasena).not.toHaveBeenCalled();
    expect(vista.getByRole('button', { name: /Reenviar en/ })).toBeDisabled();
  });

  test('RF-03 CA2: la nueva contraseña reutiliza las reglas del registro sin mostrar el máximo como logro', async () => {
    const onExito = jest.fn();
    const vista = await render(
      conFlujo(<NuevaContrasenaScreen onExito={onExito} />, CORREO, 'comprobante-sintetico'),
    );

    expect(vista.getByText('Crea una nueva contraseña')).toBeOnTheScreen();
    expect(vista.getByPlaceholderText('Escribe una nueva contraseña')).toBeOnTheScreen();
    expect(vista.getByPlaceholderText('Vuelve a escribir la nueva contraseña')).toBeOnTheScreen();
    expect(vista.queryByText('ClearCuent')).toBeNull();
    expect(vista.queryByText(/64/)).toBeNull();
    expect(vista.getByLabelText('Al menos 10 caracteres: pendiente')).toBeOnTheScreen();

    await fireEvent.changeText(vista.getByLabelText('Nueva contraseña'), CONTRASENA);
    expect(vista.getByLabelText('Al menos 10 caracteres: cumplido')).toBeOnTheScreen();
    expect(vista.getByLabelText('Una letra mayúscula: cumplido')).toBeOnTheScreen();
    expect(vista.getByLabelText('Una letra minúscula: cumplido')).toBeOnTheScreen();
    expect(vista.getByLabelText('Un número: cumplido')).toBeOnTheScreen();
    expect(vista.getByLabelText('Un símbolo: cumplido')).toBeOnTheScreen();
    expect(vista.queryByText(/64/)).toBeNull();

    await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), 'Distinta1!');
    expect(vista.getByText('Las contraseñas no coinciden.')).toBeOnTheScreen();
    expect(mockRestablecer).not.toHaveBeenCalled();

    await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), CONTRASENA);
    await fireEvent.press(vista.getByRole('button', { name: 'Cambiar contraseña' }));

    await waitFor(() => expect(onExito).toHaveBeenCalledTimes(1));
    expect(mockRestablecer).toHaveBeenCalledWith('comprobante-sintetico', CONTRASENA, CONTRASENA);
  });

  test('RF-03 CA2: el máximo de 64 solo aparece como error cuando se supera', async () => {
    const onExito = jest.fn();
    const vista = await render(
      conFlujo(<NuevaContrasenaScreen onExito={onExito} />, CORREO, 'comprobante-sintetico'),
    );
    const excedida = `Aa1!${'x'.repeat(61)}`;

    await fireEvent.changeText(vista.getByLabelText('Nueva contraseña'), excedida);
    await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), excedida);
    await fireEvent.press(vista.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(
      await vista.findByText('La contraseña no puede superar 64 caracteres.'),
    ).toBeOnTheScreen();
    expect(mockRestablecer).not.toHaveBeenCalled();
    expect(onExito).not.toHaveBeenCalled();
  });
});
