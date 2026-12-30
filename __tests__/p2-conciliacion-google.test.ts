import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

const mockEnviarCola = jest.fn<(...args: unknown[]) => Promise<{ enviados: number }>>();
const mockSeleccionarGoogle = jest.fn<() => Promise<unknown>>();
const mockObtenerEstadoLocal = jest.fn<() => Promise<unknown>>();

jest.mock('@/services/controlOperaciones.service', () => ({
  aceptarYTransferirControlAWeb: jest.fn(),
  consultarEstadoControlServidor: jest.fn(async () => ({})),
  enviarColaPendienteAConciliacion: (...args: unknown[]) => mockEnviarCola(...args),
  obtenerEstadoControlLocal: () => mockObtenerEstadoLocal(),
  rechazarSolicitudWebMovil: jest.fn(),
  recuperarControlEnCelular: jest.fn(),
}));
jest.mock('@/services/googleSignIn.service', () => ({
  seleccionarCuentaGoogle: () => mockSeleccionarGoogle(),
}));

import { useControlOperaciones } from '@/features/cuenta/hooks/useControlOperaciones';

describe('P2-07 — teléfono recuperado: envío a conciliación con contraseña y Google', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockObtenerEstadoLocal.mockResolvedValue({
      estado: 'web_activo',
      titular: 'web',
      version: 3,
      bloqueadoEscritura: true,
    });
  });

  afterEach(async () => {
    await cleanup();
  });

  test('P2-07a: cuenta con Google reautentica con id_token_google y envía cola sin reactivar escritura', async () => {
    mockSeleccionarGoogle.mockResolvedValueOnce({
      tipo: 'exito',
      idToken: 'google-id-token-valido',
      correo: 'merchant@example.test',
    });
    mockEnviarCola.mockResolvedValueOnce({ enviados: 2 });

    const hook = await renderHook(() => useControlOperaciones());
    let resultado!: { ok: boolean; enviados: number };
    await act(async () => {
      resultado = await hook.result.current.enviarPendientesConGoogle();
    });

    expect(resultado).toEqual({ ok: true, enviados: 2 });
    expect(mockEnviarCola).toHaveBeenCalledWith({ id_token_google: 'google-id-token-valido' });
  });

  test('P2-07b: cuenta con contraseña envía cola con contrasena y cancelación de Google no envía nada', async () => {
    mockSeleccionarGoogle.mockResolvedValueOnce({ tipo: 'cancelado' });
    const hook = await renderHook(() => useControlOperaciones());

    let cancelado!: { ok: boolean; enviados: number; mensaje?: string };
    await act(async () => {
      cancelado = await hook.result.current.enviarPendientesConGoogle();
    });
    expect(cancelado.ok).toBe(false);
    expect(mockEnviarCola).not.toHaveBeenCalled();

    mockEnviarCola.mockResolvedValueOnce({ enviados: 1 });
    let okPass!: { ok: boolean; enviados: number };
    await act(async () => {
      okPass = await hook.result.current.enviarPendientesAConciliacion('MiClaveSegura1!');
    });
    expect(okPass).toEqual({ ok: true, enviados: 1 });
    expect(mockEnviarCola).toHaveBeenCalledWith({ contrasena: 'MiClaveSegura1!' });
  });
});
