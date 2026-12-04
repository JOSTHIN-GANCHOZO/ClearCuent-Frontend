import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import CuentaCreadaRoute from '../app/cuenta-creada';
import LoginRoute from '../app/login';
import RegistroRoute from '../app/registro';
import { authService } from '@/services/auth.service';
import { ProveedorRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';

const NOMBRE = 'Comerciante sintetico';
const NEGOCIO = 'Negocio sintetico';
const CORREO = 'comerciante@example.test';
const CONTRASENA = 'Clave-Sintetica-1';
const CODIGO = '123456';
const COMPROBANTE = 'c'.repeat(43);

const CASILLAS = [
  'Acepto la política de privacidad',
  'Acepto los términos de uso',
  'Declaro que soy mayor de edad',
] as const;

// Router simulado del proyecto, con la misma forma usada en rf-02-ca1-navegacion-panel.test.tsx.
const mockReplace = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

describe('Rutas de RF-01 CA1 — cableado con router simulado', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  test('RF-01 CA1: el boton «Crear cuenta» del login envia a /registro', async () => {
    const vista = await render(
      <ProveedorRecuperacionContrasena>
        <LoginRoute />
      </ProveedorRecuperacionContrasena>,
    );

    // El enlace del login no exige credenciales: solo comprueba el cableado de la ruta.
    await fireEvent.press(vista.getByRole('button', { name: /Crear cuenta/ }));

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/registro');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('RF-01 CA1: un registro correcto reemplaza el formulario por /cuenta-creada', async () => {
    const solicitar = jest
      .spyOn(authService, 'solicitarCodigoVerificacion')
      .mockResolvedValue({ tipo: 'exito' });
    const confirmar = jest
      .spyOn(authService, 'confirmarCodigoVerificacion')
      .mockResolvedValue({ tipo: 'exito', comprobanteVerificacion: COMPROBANTE });
    const registrar = jest
      .spyOn(authService, 'registrar')
      .mockResolvedValue({ tipo: 'exito' });
    const vista = await render(<RegistroRoute />);

    await fireEvent.changeText(vista.getByLabelText('Correo'), CORREO);
    await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));
    await vista.findByText('Revisa tu correo');

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), CODIGO);
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar código' }));
    await vista.findByText('Completa tu cuenta');

    await fireEvent.changeText(vista.getByLabelText('Nombre y apellido'), NOMBRE);
    await fireEvent.changeText(vista.getByLabelText('Nombre del negocio'), NEGOCIO);
    await fireEvent.changeText(vista.getByLabelText('Contraseña'), CONTRASENA);
    await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), CONTRASENA);
    for (const etiqueta of CASILLAS) {
      await fireEvent.press(vista.getByRole('checkbox', { name: etiqueta }));
    }

    await fireEvent.press(vista.getByRole('button', { name: 'Crear cuenta' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/cuenta-creada'));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expect(solicitar).toHaveBeenCalledWith(CORREO);
    expect(confirmar).toHaveBeenCalledWith(CORREO, CODIGO);
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ correo: CORREO, comprobanteVerificacion: COMPROBANTE }),
    );
  });

  test('RF-01 CA1: el enlace «¿Ya tienes cuenta? Inicia sesión» reemplaza por /login', async () => {
    const vista = await render(<RegistroRoute />);

    await fireEvent.press(
      vista.getByRole('button', { name: '¿Ya tienes cuenta? Inicia sesión' }),
    );

    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/login');
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('RF-01 CA1: «Ir al panel» de la cuenta creada reemplaza por /panel', async () => {
    const vista = await render(<CuentaCreadaRoute />);

    await fireEvent.press(vista.getByRole('button', { name: 'Ir al panel' }));

    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/panel');
    expect(mockPush).not.toHaveBeenCalled();
  });
});
