import { useEffect } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { listarHistorialMovimientos } from '@/db/panel.repository';
import { useHistorialViewModel } from '@/features/panel/hooks/useHistorialViewModel';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { useFocusEffect } from 'expo-router';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/db/panel.repository', () => ({ listarHistorialMovimientos: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/shared/fechas', () => ({
  ...jest.requireActual<typeof import('@/shared/fechas')>('@/shared/fechas'),
  fechaNegocioEnZona: jest.fn(),
}));

const listar = listarHistorialMovimientos as jest.MockedFunction<
  typeof listarHistorialMovimientos
>;
const perfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const fechaNegocio = fechaNegocioEnZona as jest.MockedFunction<typeof fechaNegocioEnZona>;
const focus = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;

const flush = async () => {
  for (let indice = 0; indice < 10; indice += 1) await Promise.resolve();
};

async function montar() {
  const vista = await renderHook(() => useHistorialViewModel());
  await waitFor(() => {
    expect(vista.result.current.rango.desde).toBe('2026-12-01');
    expect(vista.result.current.rango.hasta).toBe('2026-12-09');
  });
  return vista;
}

describe('RF-35 CA1/CA2 — ViewModel del historial', () => {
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
    listar.mockResolvedValue([]);
    focus.mockImplementation((cb) => {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useEffect(() => cb() ?? undefined, [cb]);
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  test('RF-35 CA1/CA2: inicia en Todos con el mes en curso hasta hoy', async () => {
    const vista = await montar();

    expect(vista.result.current.tipo).toBe('todos');
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith('2026-12-01', '2026-12-09', 'todos'),
    );
    expect(vista.result.current.errorRango).toBe(false);
  });

  test('RF-35 CA2: cambiar el tipo de movimiento vuelve a consultar', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarTipo('ventas');
      await flush();
    });
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith('2026-12-01', '2026-12-09', 'ventas'),
    );

    await act(async () => {
      vista.result.current.cambiarTipo('abonos');
      await flush();
    });
    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith('2026-12-01', '2026-12-09', 'abonos'),
    );
  });

  test('RF-35 CA2: el rango de fechas es inclusivo y se aplica al consultar', async () => {
    const vista = await montar();

    await act(async () => {
      vista.result.current.cambiarDesde('2026-12-03');
      vista.result.current.cambiarHasta('2026-12-05');
      await flush();
    });

    await waitFor(() =>
      expect(listar).toHaveBeenLastCalledWith('2026-12-03', '2026-12-05', 'todos'),
    );
  });

  test('RF-35 CA2: un rango inválido no consulta y expone errorRango', async () => {
    const vista = await montar();
    listar.mockClear();

    await act(async () => {
      vista.result.current.cambiarDesde('2026-12-10');
      await flush();
    });

    await waitFor(() => expect(vista.result.current.errorRango).toBe(true));
    expect(listar).not.toHaveBeenCalled();
  });

  test('RF-35 CA2: un fallo de lectura expone error y apaga la carga', async () => {
    listar.mockRejectedValue(new Error('sqlite'));
    const vista = await montar();
    await waitFor(() => expect(vista.result.current.error).toBe(true));
    expect(vista.result.current.cargando).toBe(false);
  });

  test('RF-35: al enfocar vuelve a cargar el historial', async () => {
    const vista = await montar();
    const callback = (focus.mock.calls.at(-1) as unknown[])[0] as () => void;
    listar.mockClear();

    await act(async () => {
      callback();
      await flush();
    });

    expect(listar).toHaveBeenCalledWith('2026-12-01', '2026-12-09', 'todos');
    expect(vista.result.current.movimientos).toEqual([]);
  });
});
