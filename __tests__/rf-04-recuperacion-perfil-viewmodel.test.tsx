import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { useRecuperacionPerfilViewModel } from '@/features/cuenta/hooks/useRecuperacionPerfilViewModel';
import * as PerfilSesionService from '@/services/perfil-sesion.service';

jest.mock('@/services/perfil-sesion.service', () => ({
  prepararRecuperacionPerfil: jest.fn(),
  recuperarPerfilSesion: jest.fn(),
}));

const preparar = PerfilSesionService.prepararRecuperacionPerfil as jest.MockedFunction<
  typeof PerfilSesionService.prepararRecuperacionPerfil
>;
const recuperar = PerfilSesionService.recuperarPerfilSesion as jest.MockedFunction<
  typeof PerfilSesionService.recuperarPerfilSesion
>;

async function montar() {
  const onExito = jest.fn();
  const vista = await renderHook(() => useRecuperacionPerfilViewModel({ onExito }));
  await waitFor(() => expect(vista.result.current.estado.tipo).not.toBe('comprobando'));
  await act(async () => {
    vista.result.current.register('contrasena');
  });
  return { ...vista, onExito };
}

async function enviar(result: Awaited<ReturnType<typeof montar>>, contrasena = 'Clave-Sintetica-1') {
  await act(async () => {
    result.result.current.setValue('contrasena', contrasena);
  });
  await act(async () => {
    await result.result.current.enviar();
  });
}

describe('Enmienda A3 — ViewModel de recuperación de perfil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    preparar.mockResolvedValue({ tipo: 'lista' });
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  test.each([
    ['credencialesIncorrectas', 'credencialesIncorrectas'],
    ['sinConexion', 'sinConexion'],
    ['errorGuardado', 'errorGuardado'],
    ['errorTecnico', 'errorRecuperable'],
  ] as const)('RF-04 CA1 (Enmienda A3): representa %s y limpia la contraseña', async (tipo, aviso) => {
    recuperar.mockResolvedValueOnce({ tipo });
    const vista = await montar();
    await enviar(vista);

    expect(vista.result.current.estado).toMatchObject({ tipo: 'formulario', aviso });
    expect(vista.result.current.getValues('contrasena')).toBe('');
    expect(vista.onExito).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (Enmienda A3): 429 con Retry-After bloquea y habilita al terminar', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    const detenerIntervalo = jest.spyOn(globalThis, 'clearInterval');
    recuperar.mockResolvedValueOnce({ tipo: 'espera', reintentarEnSegundos: 2 });
    const onExito = jest.fn();
    const vistaHook = await renderHook(() => useRecuperacionPerfilViewModel({ onExito }));
    await act(async () => jest.runOnlyPendingTimers());
    await act(async () => {
      vistaHook.result.current.register('contrasena');
    });
    const vista = { ...vistaHook, onExito };
    await enviar(vista);

    expect(vista.result.current.estado).toMatchObject({
      tipo: 'formulario',
      aviso: 'espera',
      segundosRestantes: 2,
    });
    expect(vista.result.current.envioBloqueado).toBe(true);
    await act(async () => jest.advanceTimersByTimeAsync(2000));
    expect(vista.result.current.envioBloqueado).toBe(false);
    expect(vista.result.current.estado).toMatchObject({ segundosRestantes: 0 });
    expect(detenerIntervalo).toHaveBeenCalled();
    const detencionesAlLlegarACero = detenerIntervalo.mock.calls.length;
    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(vista.result.current.estado).toMatchObject({ segundosRestantes: 0 });
    expect(detenerIntervalo).toHaveBeenCalledTimes(detencionesAlLlegarACero);
  });

  test('RF-04 CA1 (Enmienda A3): 429 sin Retry-After no inventa contador y mantiene bloqueo', async () => {
    recuperar.mockResolvedValueOnce({ tipo: 'espera' });
    const vista = await montar();
    await enviar(vista);

    expect(vista.result.current.estado).toMatchObject({ tipo: 'formulario', aviso: 'espera' });
    expect(
      vista.result.current.estado.tipo === 'formulario'
        ? vista.result.current.estado.segundosRestantes
        : null,
    ).toBeUndefined();
    expect(vista.result.current.envioBloqueado).toBe(true);
  });

  test('RF-04 CA1 (Enmienda A3): renovación fallida bloquea el formulario y no ejecuta A3', async () => {
    preparar.mockResolvedValueOnce({ tipo: 'renovacionFallida' });
    const vista = await montar();

    expect(vista.result.current.estado).toStrictEqual({ tipo: 'renovacionFallida' });
    expect(vista.result.current.envioBloqueado).toBe(true);
    expect(recuperar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (Enmienda A3): éxito limpia contraseña y vuelve directamente a Perfil', async () => {
    recuperar.mockResolvedValueOnce({ tipo: 'exito' });
    const vista = await montar();
    await enviar(vista);

    expect(vista.onExito).toHaveBeenCalledTimes(1);
    expect(vista.result.current.getValues('contrasena')).toBe('');
  });

  test('RF-04 CA1 (H-3): perfil ya válido sale de A3 sin mostrar formulario ni hacer POST', async () => {
    preparar.mockResolvedValueOnce({ tipo: 'perfilValido' });
    const onExito = jest.fn();
    const onPerfilValido = jest.fn();
    await renderHook(() => useRecuperacionPerfilViewModel({ onExito, onPerfilValido }));

    await waitFor(() => expect(onPerfilValido).toHaveBeenCalledTimes(1));
    expect(onExito).not.toHaveBeenCalled();
    expect(recuperar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (H-3): marca concurrente mantiene A3 bloqueado sin POST', async () => {
    preparar.mockResolvedValueOnce({ tipo: 'noElegible' });
    const vista = await montar();

    expect(vista.result.current.estado).toStrictEqual({ tipo: 'noElegible' });
    expect(vista.result.current.envioBloqueado).toBe(true);
    expect(recuperar).not.toHaveBeenCalled();
  });
});
