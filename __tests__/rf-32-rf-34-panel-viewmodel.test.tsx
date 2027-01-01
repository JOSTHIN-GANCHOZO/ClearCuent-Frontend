import { useEffect } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AppState } from 'react-native';

import {
  listarCuotasAtencion,
  obtenerIndicadoresPanel,
} from '@/db/panel.repository';
import { usePanelViewModel } from '@/features/panel/hooks/usePanelViewModel';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { useFocusEffect } from 'expo-router';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/panel.repository', () => ({
  obtenerIndicadoresPanel: jest.fn(),
  listarCuotasAtencion: jest.fn(),
}));
jest.mock('@/services/conexion.service', () => ({
  hayConexion: jest.fn(),
  observarConexion: jest.fn(),
}));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/sync/estadoOffline.service', () => ({
  obtenerEstadoOffline: jest.fn(async () => ({ nivel: 'normal', diasSinSincronizar: 0 })),
}));
jest.mock('@/db/recordatorios.repository', () => ({
  CONFIG_RECORDATORIOS_DEFECTO: {
    diasAntes: 3,
    avisoDiaVencimiento: true,
    frecuenciaMora: 3,
    maxRecordatorios: 5,
    horaEnvio: '09:00',
    plantillaMensaje: '',
  },
  obtenerConfigRecordatoriosLocal: jest.fn(async () => ({
    diasAntes: 3,
    avisoDiaVencimiento: true,
    frecuenciaMora: 3,
    maxRecordatorios: 5,
    horaEnvio: '09:00',
    plantillaMensaje: '',
  })),
}));
jest.mock('@/sync/coordinadorSync.service', () => ({ sincronizarCuenta: jest.fn() }));
jest.mock('@/shared/fechas', () => ({
  ...jest.requireActual<typeof import('@/shared/fechas')>('@/shared/fechas'),
  fechaNegocioEnZona: jest.fn(),
}));

const indicadores = obtenerIndicadoresPanel as jest.MockedFunction<
  typeof obtenerIndicadoresPanel
>;
const cuotas = listarCuotasAtencion as jest.MockedFunction<typeof listarCuotasAtencion>;
const perfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const fechaNegocio = fechaNegocioEnZona as jest.MockedFunction<typeof fechaNegocioEnZona>;
const conexion = hayConexion as jest.MockedFunction<typeof hayConexion>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;
const sincronizarMock = sincronizarCuenta as jest.MockedFunction<typeof sincronizarCuenta>;
const focus = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;

const INDICADORES = {
  ventas: 10000,
  cobrado: 3500,
  deuda: 6500,
  efectivo: 2000,
  transferencia: 1500,
};

const CUOTAS = { hoy: [], proximas: [], vencidas: [] };

const flush = async () => {
  for (let indice = 0; indice < 12; indice += 1) await Promise.resolve();
};

async function montar() {
  const vista = await renderHook(() => usePanelViewModel());
  await waitFor(() => expect(vista.result.current.hoy).toBe('2026-12-09'));
  return vista;
}

describe('RF-32/RF-33/RF-34/RF-49 — ViewModel del panel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fechaNegocio.mockReturnValue('2026-12-09');
    perfil.mockResolvedValue({
      tipo: 'perfil',
      perfil: {
        id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
        nombre: 'Comerciante',
        negocio: 'Negocio sintético',
        correo: 'panel@example.test',
        rol: 'MERCHANT',
        zonaHoraria: 'America/Guayaquil',
      },
    });
    indicadores.mockResolvedValue(INDICADORES);
    cuotas.mockResolvedValue(CUOTAS);
    conexion.mockResolvedValue(true);
    observar.mockReturnValue(() => undefined);
    sincronizarMock.mockResolvedValue({
      estado: 'ok',
      envio: 'sinPendientes',
      descarga: 'completa',
    });
    focus.mockImplementation((cb) => {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useEffect(() => cb() ?? undefined, [cb]);
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  test('RF-32 CA1: inicia en Hoy y consulta solo ese día con la fecha de negocio', async () => {
    const vista = await montar();

    expect(vista.result.current.periodo).toBe('hoy');
    await waitFor(() => {
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-09', '2026-12-09');
      expect(cuotas).toHaveBeenLastCalledWith('2026-12-09', 3);
    });
    expect(vista.result.current.indicadores).toEqual(INDICADORES);
  });

  test('RF-33 CA1: cambiar a Semana recalcula el rango lunes-domingo', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarPeriodo('semana');
      await flush();
    });

    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-07', '2026-12-13'),
    );
    expect(vista.result.current.periodo).toBe('semana');
  });

  test('RF-33 CA1: cambiar a Mes recalcula el calendario completo', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarPeriodo('mes');
      await flush();
    });

    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-01', '2026-12-31'),
    );
  });

  test('RF-33 CA2: un rango personalizado válido se consulta inclusive', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarPersonalizado({
        desde: '2026-12-02',
        hasta: '2026-12-04',
      });
      vista.result.current.cambiarPeriodo('personalizado');
      await flush();
    });

    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-02', '2026-12-04'),
    );
    expect(vista.result.current.errorRango).toBe(false);
  });

  test('RF-33 CA2: un rango personalizado inválido no consulta la base', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarPersonalizado({
        desde: '2026-12-02',
        hasta: '2026-12-04',
      });
      vista.result.current.cambiarPeriodo('personalizado');
      await flush();
    });
    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-02', '2026-12-04'),
    );

    indicadores.mockClear();
    cuotas.mockClear();

    await act(async () => {
      vista.result.current.cambiarPersonalizado({
        desde: '2026-12-10',
        hasta: '2026-12-01',
      });
      await flush();
    });

    await waitFor(() => expect(vista.result.current.errorRango).toBe(true));
    expect(indicadores).not.toHaveBeenCalled();
    expect(cuotas).not.toHaveBeenCalled();
  });

  test('RF-49/RF-32 CA5: al enfocar recarga local y sincroniza sin bloquear', async () => {
    const vista = await montar();
    const callback = (focus.mock.calls.at(-1) as unknown[])[0] as () => void;

    await act(async () => {
      callback();
      await flush();
    });

    await waitFor(() => expect(sincronizarMock).toHaveBeenCalledTimes(1));
    expect(vista.result.current.sincronizando).toBe(false);
    expect(vista.result.current.errorSync).toBe(false);
  });

  test('RF-49: al recuperar conexión se sincroniza y recarga', async () => {
    await montar();
    const aviso = observar.mock.calls.at(-1)![0] as (estado: string) => void;
    indicadores.mockClear();

    await act(async () => {
      aviso('conectado');
      await flush();
    });

    expect(sincronizarMock).toHaveBeenCalled();
    expect(indicadores).toHaveBeenCalled();
  });

  test('RF-32 CA5/RF-49: un fallo de sincronización no rompe los datos locales', async () => {
    const vista = await montar();
    await waitFor(() => expect(vista.result.current.sincronizando).toBe(false));
    sincronizarMock.mockResolvedValueOnce({
      estado: 'error',
      envio: 'sinPendientes',
      descarga: 'fallida',
    });

    await act(async () => {
      await vista.result.current.sincronizar();
    });

    expect(vista.result.current.errorSync).toBe(true);
    expect(vista.result.current.indicadores).toEqual(INDICADORES);
  });

  test('RF-32 CA1/RF-34: al cambiar el día de negocio se recarga con la nueva fecha', async () => {
    const escuchas: ((estado: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _tipo: string,
      escucha: (estado: string) => void,
    ) => {
      escuchas.push(escucha);
      return { remove: jest.fn() };
    }) as never);

    const vista = await montar();
    fechaNegocio.mockReturnValue('2026-12-10');

    await act(async () => {
      escuchas.at(-1)!('active');
      await flush();
    });

    await waitFor(() => expect(vista.result.current.hoy).toBe('2026-12-10'));
    await waitFor(() =>
      expect(indicadores).toHaveBeenLastCalledWith('2026-12-10', '2026-12-10'),
    );
  });

  test('RF-32 CA5: un error de lectura expone el estado de error', async () => {
    indicadores.mockRejectedValue(new Error('sqlite'));
    const vista = await montar();
    await waitFor(() => expect(vista.result.current.error).toBe(true));
    expect(vista.result.current.cargando).toBe(false);
  });
});
