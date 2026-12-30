import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { usePerfilViewModel } from '@/features/cuenta/hooks/usePerfilViewModel';
import * as SesionService from '@/services/sesion.service';

type EfectoFoco = () => void | (() => void);
const mockUseFocusEffect = jest.fn<(efecto: EfectoFoco) => void>();

jest.mock('expo-router', () => ({
  useFocusEffect: (efecto: EfectoFoco) => mockUseFocusEffect(efecto),
}));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/sync/estadoOffline.service', () => ({
  obtenerEstadoOffline: jest.fn(async () => ({ nivel: 'normal', diasSinSincronizar: 0 })),
}));
jest.mock('@/sync/precondicionesLogout.service', () => ({
  comprobarPendientesLogout: jest.fn(async () => ({ tipo: 'sinPendientes' })),
}));

const obtenerPerfil = SesionService.obtenerPerfilSeguro as jest.MockedFunction<
  typeof SesionService.obtenerPerfilSeguro
>;

const PERFIL = {
  id: '77777777-7777-4777-8777-777777777777',
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'foco@example.test',
  rol: 'MERCHANT' as const,
  zonaHoraria: 'America/Guayaquil',
};

describe('Enmienda A3/UI — recarga de Perfil al foco', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  test('RF-04 CA1 (H-2): volver desde A3 recarga Perfil al recuperar el foco', async () => {
    obtenerPerfil
      .mockResolvedValueOnce({ tipo: 'sinPerfil' })
      .mockResolvedValueOnce({ tipo: 'perfil', perfil: PERFIL });
    const vista = await renderHook(() => usePerfilViewModel());
    const efectoFoco = mockUseFocusEffect.mock.calls[0]?.[0];
    expect(efectoFoco).toBeDefined();

    const limpiarPrimerFoco = efectoFoco?.();
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(vista.result.current.estado).toStrictEqual({ tipo: 'recuperable' });

    limpiarPrimerFoco?.();
    await act(async () => {
      efectoFoco?.();
      await jest.runOnlyPendingTimersAsync();
    });

    expect(obtenerPerfil).toHaveBeenCalledTimes(2);
    expect(vista.result.current.estado).toStrictEqual({ tipo: 'listo', perfil: PERFIL });
  });
});
