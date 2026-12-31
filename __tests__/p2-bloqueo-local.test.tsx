import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AppState, type AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(async () => undefined),
}));
jest.mock('@/services/sesion.service', () => ({
  obtenerPerfilSeguro: jest.fn(),
}));
jest.mock('@/shared/components/LogoClearCuent', () => ({
  IconoClearCuent: () => null,
}));

import { BloqueoLocalOverlay } from '@/features/cuenta/components/BloqueoLocalOverlay';
import { ModalOnboardingBloqueo } from '@/features/cuenta/components/ModalOnboardingBloqueo';
import { useBloqueoLocal } from '@/features/cuenta/hooks/useBloqueoLocal';
import {
  autenticarDesbloqueoLocal,
  debeBloquearPorInactividad,
  guardarConfigBloqueoLocal,
} from '@/services/bloqueoLocal.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

const mockGetItem = SecureStore.getItemAsync as jest.MockedFunction<typeof SecureStore.getItemAsync>;
const mockPerfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const mockHasHw = LocalAuthentication.hasHardwareAsync as jest.MockedFunction<
  typeof LocalAuthentication.hasHardwareAsync
>;
const mockEnrolled = LocalAuthentication.isEnrolledAsync as jest.MockedFunction<
  typeof LocalAuthentication.isEnrolledAsync
>;
const mockAuth = LocalAuthentication.authenticateAsync as jest.MockedFunction<
  typeof LocalAuthentication.authenticateAsync
>;

describe('P2-04/P2-05/P2-06 — bloqueo local biométrico y por inactividad', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPerfil.mockResolvedValue({
      tipo: 'perfil',
      perfil: {
        id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
        nombre: 'Comerciante',
        negocio: 'Tienda',
        correo: 'c@example.test',
        rol: 'MERCHANT',
        zonaHoraria: 'America/Guayaquil',
      },
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('P2-04: cuando está habilitado arranca bloqueado, desbloquea con éxito y evita prompts simultáneos', async () => {
    mockHasHw.mockResolvedValue(true);
    mockEnrolled.mockResolvedValue(true);
    mockGetItem.mockResolvedValue(JSON.stringify({ habilitado: true, minutosInactividad: 5 }));

    let resolver!: (res: { success: boolean }) => void;
    mockAuth.mockImplementationOnce(
      () => new Promise((resolve) => (resolver = resolve)) as never,
    );

    const p1 = autenticarDesbloqueoLocal();
    const p2 = autenticarDesbloqueoLocal();
    expect(mockAuth).toHaveBeenCalledTimes(1);
    resolver({ success: true });
    await expect(Promise.all([p1, p2])).resolves.toEqual([true, true]);

    mockAuth.mockResolvedValueOnce({ success: true });
    const hook = await renderHook(() => useBloqueoLocal(true));
    await waitFor(() => expect(hook.result.current.bloqueado).toBe(true));

    await act(async () => {
      await hook.result.current.desbloquear();
    });
    expect(hook.result.current.bloqueado).toBe(false);
  });

  test('P2-05: bloquea al pasar a segundo plano y al superar 5 minutos de inactividad', async () => {
    let listenerAppState: ((estado: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, fn) => {
      listenerAppState = fn as (estado: AppStateStatus) => void;
      return { remove: jest.fn() };
    });

    mockHasHw.mockResolvedValue(true);
    mockEnrolled.mockResolvedValue(true);
    mockGetItem.mockResolvedValue(JSON.stringify({ habilitado: true, minutosInactividad: 5 }));
    mockAuth.mockResolvedValue({ success: true });

    const hook = await renderHook(() => useBloqueoLocal(true));
    await waitFor(() => expect(hook.result.current.bloqueado).toBe(true));
    await act(async () => {
      await hook.result.current.desbloquear();
    });
    expect(hook.result.current.bloqueado).toBe(false);

    await act(async () => {
      listenerAppState?.('background');
    });
    expect(hook.result.current.bloqueado).toBe(true);

    expect(debeBloquearPorInactividad(0, 4 * 60_000, 5)).toBe(false);
    expect(debeBloquearPorInactividad(0, 5 * 60_000, 5)).toBe(true);
  });

  test('P2-06: dispositivo sin biometría ni PIN mantiene el acceso sin bloquear ni borrar claves', async () => {
    mockHasHw.mockResolvedValue(false);
    mockEnrolled.mockResolvedValue(false);
    mockGetItem.mockResolvedValue(JSON.stringify({ habilitado: true, minutosInactividad: 5 }));

    const hook = await renderHook(() => useBloqueoLocal(true));
    await waitFor(() => expect(hook.result.current.habilitado).toBe(false));
    expect(hook.result.current.bloqueado).toBe(false);
    expect(hook.result.current.mostrarOnboarding).toBe(false);
  });

  test('BloqueoLocalOverlay muestra saludo personalizado y botón Desbloquear', async () => {
    const onDesbloquear = jest.fn();
    const vista = await render(
      <BloqueoLocalOverlay
        error={null}
        negocio="Tienda Central"
        nombreUsuario="Josthin Ganchozo"
        onDesbloquear={onDesbloquear}
        verificando={false}
      />,
    );
    expect(vista.getByRole('header', { name: 'ClearCuent bloqueado' })).toBeOnTheScreen();
    expect(vista.getByText('Hola, Josthin')).toBeOnTheScreen();
    expect(vista.getByText('Tienda Central • Tu negocio en movimiento')).toBeOnTheScreen();
    expect(vista.getByText('Huella o PIN')).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Desbloquear' }));
    expect(onDesbloquear).toHaveBeenCalledTimes(1);
  });

  test('onboarding biométrico opcional se muestra una vez si está disponible y permite activar u omitir', async () => {
    mockHasHw.mockResolvedValue(true);
    mockEnrolled.mockResolvedValue(true);
    mockGetItem.mockResolvedValue(null);
    mockAuth.mockResolvedValue({ success: true });

    const hook = await renderHook(() => useBloqueoLocal(true));
    await waitFor(() => expect(hook.result.current.mostrarOnboarding).toBe(true));

    mockGetItem.mockImplementation(async (clave: string) =>
      clave.includes('bloqueo_onboarding')
        ? '1'
        : JSON.stringify({ habilitado: true, minutosInactividad: 5 }),
    );
    await act(async () => {
      const res = await hook.result.current.activarBloqueoOnboarding(5);
      expect(res).toEqual({ ok: true });
    });
    expect(hook.result.current.mostrarOnboarding).toBe(false);
    expect(hook.result.current.bloqueado).toBe(false);

    const onActivar = jest.fn(async () => ({ ok: true }));
    const onOmitir = jest.fn(async () => undefined);
    const modal = await render(
      <ModalOnboardingBloqueo onActivar={onActivar} onOmitir={onOmitir} visible />,
    );
    await fireEvent.press(modal.getByText('Ahora no, configurar después'));
    expect(onOmitir).toHaveBeenCalledTimes(1);
  });

  test('activar bloqueo desde Perfil no bloquea inmediatamente la sesión ni durante el prompt biométrico', async () => {
    let listenerAppState: ((estado: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, fn) => {
      listenerAppState = fn as (estado: AppStateStatus) => void;
      return { remove: jest.fn() };
    });

    mockHasHw.mockResolvedValue(true);
    mockEnrolled.mockResolvedValue(true);
    mockGetItem.mockResolvedValue(null);

    const hook = await renderHook(() => useBloqueoLocal(true));
    await waitFor(() => expect(hook.result.current.habilitado).toBe(false));
    expect(hook.result.current.bloqueado).toBe(false);

    mockGetItem.mockResolvedValue(JSON.stringify({ habilitado: true, minutosInactividad: 5 }));
    await act(async () => {
      await guardarConfigBloqueoLocal('70d81b48-f0dc-4fee-8a3b-700a6a32cb32', {
        habilitado: true,
        minutosInactividad: 5,
      });
    });

    await waitFor(() => expect(hook.result.current.habilitado).toBe(true));
    expect(hook.result.current.bloqueado).toBe(false);

    let resolverAuth!: (res: { success: boolean }) => void;
    mockAuth.mockImplementationOnce(
      () => new Promise((resolve) => (resolverAuth = resolve)) as never,
    );
    const authPromesa = autenticarDesbloqueoLocal('Confirmar');
    await act(async () => {
      listenerAppState?.('inactive');
    });
    expect(hook.result.current.bloqueado).toBe(false);
    resolverAuth({ success: true });
    await authPromesa;
  });
});
