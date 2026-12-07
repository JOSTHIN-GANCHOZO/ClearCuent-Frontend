import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AccessibilityInfo, Alert, BackHandler, Text } from 'react-native';

import PanelRoute from '../app/(tabs)/panel';
import PerfilRoute from '../app/(tabs)/perfil';
import RecuperarPerfilRoute from '../app/recuperar-perfil';
import { PerfilScreen } from '@/features/cuenta/components/PerfilScreen';
import { RecuperacionPerfilScreen } from '@/features/cuenta/components/RecuperacionPerfilScreen';
import { usePerfilViewModel } from '@/features/cuenta/hooks/usePerfilViewModel';
import { usePanelViewModel } from '@/features/panel/hooks/usePanelViewModel';
import * as PerfilSesionService from '@/services/perfil-sesion.service';
import { ProveedorBarraInferior, useBarraInferior } from '@/shared/components/BarraInferiorContext';

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockDesactivarPrevencion = jest.fn();
const mockUsePreventRemove = jest.fn<
  (habilitado: boolean, callback: (evento?: unknown) => void) => () => void
>();
let mockSuscripcionBackHandler = { remove: jest.fn() };
let mockBackHandlerPress: ((evento?: unknown) => boolean | null | undefined) | undefined;

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => callback(), [callback]);
  },
  usePreventRemove: (habilitado: boolean, callback: () => void) =>
    mockUsePreventRemove(habilitado, callback),
  useRouter: () => ({
    dismissTo: mockDismissTo,
    push: mockPush,
  }),
}));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/features/panel/hooks/usePanelViewModel', () => ({
  usePanelViewModel: jest.fn(),
}));
jest.mock('@/services/perfil-sesion.service', () => ({
  prepararRecuperacionPerfil: jest.fn(),
  recuperarPerfilSesion: jest.fn(),
}));
jest.mock('@/features/cuenta/hooks/usePerfilViewModel', () => ({
  usePerfilViewModel: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

const preparar = PerfilSesionService.prepararRecuperacionPerfil as jest.MockedFunction<
  typeof PerfilSesionService.prepararRecuperacionPerfil
>;
const recuperar = PerfilSesionService.recuperarPerfilSesion as jest.MockedFunction<
  typeof PerfilSesionService.recuperarPerfilSesion
>;
type RetornoPerfilPrueba = Pick<ReturnType<typeof usePerfilViewModel>, 'estado' | 'reintentar'> &
  Partial<Pick<ReturnType<typeof usePerfilViewModel>, 'cerrarSesion' | 'estadoLogout'>>;
const mockUsePerfil = usePerfilViewModel as unknown as jest.MockedFunction<
  () => RetornoPerfilPrueba
>;
const mockUsePanel = usePanelViewModel as jest.MockedFunction<typeof usePanelViewModel>;
const reintentarPerfil = jest.fn(async () => undefined);

const PANEL_VM = {
  periodo: 'hoy' as const,
  cambiarPeriodo: jest.fn(),
  personalizado: { desde: '2026-12-09', hasta: '2026-12-09' },
  cambiarPersonalizado: jest.fn(),
  rango: { desde: '2026-12-09', hasta: '2026-12-09' },
  errorRango: false,
  hoy: '2026-12-09',
  indicadores: {
    ventas: 10000,
    cobrado: 3500,
    deuda: 6500,
    efectivo: 2000,
    transferencia: 1500,
  },
  cuotas: { hoy: [], proximas: [], vencidas: [] },
  cargando: false,
  error: false,
  sincronizando: false,
  errorSync: false,
  cargar: jest.fn(async () => undefined),
  sincronizar: jest.fn(async () => undefined),
};

const PERFIL_SINTETICO = {
  id: '66666666-6666-4666-8666-666666666666',
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'ui@example.test',
  rol: 'MERCHANT' as const,
  zonaHoraria: 'America/Guayaquil',
};

function ProbeBarra() {
  const { oculta } = useBarraInferior();
  return <Text>{oculta ? 'barra-oculta' : 'barra-visible'}</Text>;
}

describe('RF-04 CA1/UI — Perfil, navegación inferior y recuperación', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSuscripcionBackHandler = { remove: jest.fn() };
    mockBackHandlerPress = undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_evento, handler) => {
      mockBackHandlerPress = handler as unknown as (evento?: unknown) => boolean | null | undefined;
      return mockSuscripcionBackHandler as unknown as ReturnType<typeof BackHandler.addEventListener>;
    });
    mockUsePreventRemove.mockReturnValue(mockDesactivarPrevencion);
    preparar.mockResolvedValue({ tipo: 'lista' });
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });
    mockUsePanel.mockReturnValue(PANEL_VM);
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('RF-04 CA1: el Panel funcional muestra resumen e historial y no ofrece Accesos rápidos', async () => {
    const vista = await render(
      <ProveedorBarraInferior>
        <PanelRoute />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByRole('header', { name: 'Panel' })).toBeOnTheScreen();
    expect(vista.getByText('Resumen de tu negocio')).toBeOnTheScreen();
    expect(vista.getByText('Ventas')).toBeOnTheScreen();
    expect(vista.getByText('Dinero cobrado')).toBeOnTheScreen();
    expect(
      vista.getByRole('button', { name: 'Ver historial de movimientos' }),
    ).toBeOnTheScreen();
    expect(vista.queryByText('Información todavía no disponible')).toBeNull();
    expect(vista.queryByRole('button', { name: 'Accesos rápidos' })).toBeNull();
    expect(vista.queryByRole('button', { name: /Accesos rápidos/ })).toBeNull();
    expect(vista.queryByText(/Accesos rápidos/)).toBeNull();
  });

  test('RF-04 CA1: Perfil listo habilita logout temporal y mantiene eliminación inactiva', async () => {
    mockUsePerfil.mockReturnValueOnce({
      estado: {
        tipo: 'listo',
        perfil: {
          id: '66666666-6666-4666-8666-666666666666',
          nombre: 'Comerciante sintetico',
          negocio: 'Negocio sintetico',
          correo: 'ui@example.test',
          rol: 'MERCHANT',
          zonaHoraria: 'America/Guayaquil',
        },
      },
      reintentar: reintentarPerfil,
    });
    const vista = await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByRole('header', { name: 'Perfil' })).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: /Volver/ })).toBeNull();
    expect(vista.getByRole('button', { name: /Cerrar sesión/ })).toBeEnabled();
    // La fila de riesgo es el contenedor accesible directo del texto (a diferencia de FilaAjuste).
    expect(vista.getByText('Eliminar cuenta').parent).toBeDisabled();
  });

  test('RF-04 CA1: Perfil válido muestra identidad, cuatro datos accesibles y ajustes agrupados', async () => {
    mockUsePerfil.mockReturnValueOnce({
      estado: { tipo: 'listo', perfil: PERFIL_SINTETICO },
      reintentar: reintentarPerfil,
    });
    const vista = await render(
      <ProveedorBarraInferior>
        <ProbeBarra />
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    // El avatar es decorativo: las iniciales se ven, pero no se anuncian por separado.
    expect(vista.getByText('CS', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(vista.queryByText('CS')).toBeNull();
    expect(vista.getAllByText(PERFIL_SINTETICO.nombre)).toHaveLength(2);
    expect(vista.getAllByText(PERFIL_SINTETICO.negocio)).toHaveLength(2);
    expect(vista.getByText('Comerciante')).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: 'Comerciante' })).toBeNull();

    expect(vista.getByLabelText(`Nombre: ${PERFIL_SINTETICO.nombre}`)).toBeOnTheScreen();
    expect(vista.getByLabelText(`Negocio: ${PERFIL_SINTETICO.negocio}`)).toBeOnTheScreen();
    expect(vista.getByLabelText(`Correo: ${PERFIL_SINTETICO.correo}`)).toBeOnTheScreen();
    expect(vista.getByLabelText(`Zona horaria: ${PERFIL_SINTETICO.zonaHoraria}`)).toBeOnTheScreen();

    for (const seccion of ['Datos de la cuenta', 'Ajustes', 'Zona de riesgo']) {
      expect(vista.getByRole('header', { name: seccion })).toBeOnTheScreen();
    }

    expect(vista.getByText('Privacidad y términos')).toBeOnTheScreen();
    expect(vista.getByText('Privacidad y términos').parent?.parent).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ disabled: true }),
    );
    expect(vista.getByText('Próximamente')).toBeOnTheScreen();
    expect(
      vista.getByText('Revoca esta sesión y vuelve al inicio.'),
    ).toBeOnTheScreen();
    expect(
      vista.getByText('Disponible cuando la eliminación segura esté habilitada.'),
    ).toBeOnTheScreen();
    expect(vista.getByText('barra-visible')).toBeOnTheScreen();
  });

  test('RF-04 CA1: logout exige confirmación antes de iniciar la revocación', async () => {
    const cerrarSesion = jest.fn(async () => undefined);
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation((_titulo, _mensaje, botones) => {
      botones?.find((boton) => boton.text === 'Cerrar sesión')?.onPress?.();
    });
    mockUsePerfil.mockReturnValueOnce({
      cerrarSesion,
      estado: { tipo: 'listo', perfil: PERFIL_SINTETICO },
      estadoLogout: { tipo: 'inactivo' },
      reintentar: reintentarPerfil,
    });
    const vista = await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    fireEvent.press(vista.getByRole('button', { name: /Cerrar sesión/ }));
    expect(alerta).toHaveBeenCalledWith(
      '¿Cerrar sesión?',
      expect.stringContaining('se sincronizarán antes de cerrar'),
      expect.arrayContaining([
        expect.objectContaining({ text: 'Cancelar', style: 'cancel' }),
        expect.objectContaining({ text: 'Cerrar sesión', style: 'destructive' }),
      ]),
    );
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
  });

  test.each([
    [{ tipo: 'procesando' as const }, 'Cerrando sesión de forma segura…'],
    [
      { tipo: 'sinConexion' as const },
      'Conéctate a internet para cerrar sesión y sincronizar tus cambios.',
    ],
    [
      { tipo: 'errorLimpieza' as const },
      'La sesión fue bloqueada, pero falta terminar la limpieza local.',
    ],
    [
      { tipo: 'sincronizacionFallida' as const },
      'No pudimos sincronizar tus cambios. Revisa tu conexión e inténtalo de nuevo.',
    ],
    [
      { tipo: 'colaNoDisponible' as const },
      'No pudimos comprobar tus cambios pendientes. Reintenta en un momento.',
    ],
    [
      { tipo: 'pendientes' as const, pendientes: 1 },
      'Tienes 1 cambio que no pudo sincronizarse. Revisa tus clientes antes de cerrar sesión.',
    ],
    [
      { tipo: 'pendientes' as const, pendientes: 2 },
      'Tienes 2 cambios que no pudieron sincronizarse. Revisa tus clientes antes de cerrar sesión.',
    ],
  ])('RF-04 CA1/RNF-14: anuncia el estado %s del logout', async (estadoLogout, mensaje) => {
    mockUsePerfil.mockReturnValue({
      cerrarSesion: jest.fn(async () => undefined),
      estado: { tipo: 'listo', perfil: PERFIL_SINTETICO },
      estadoLogout,
      reintentar: reintentarPerfil,
    });
    const vista = await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByText(mensaje)).toHaveProp('accessibilityLiveRegion', 'polite');
  });

  test.each([
    ['cargando', { tipo: 'cargando' as const }, 'Cargando perfil'],
    ['error transitorio', { tipo: 'error' as const }, 'No pudimos leer tu perfil'],
  ])('RF-04 CA1: Perfil %s no muestra Volver y conserva la barra visible', async (_caso, estado, encabezado) => {
    mockUsePerfil.mockReturnValueOnce({ estado, reintentar: reintentarPerfil });
    const vista = await render(
      <ProveedorBarraInferior>
        <ProbeBarra />
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByRole('header', { name: encabezado })).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: /Volver/ })).toBeNull();
    expect(vista.getByText('barra-visible')).toBeOnTheScreen();
  });

  test('RF-04 CA1: Perfil recuperable muestra Recuperar perfil, oculta barra y no muestra Volver', async () => {
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });
    const vista = await render(
      <ProveedorBarraInferior>
        <ProbeBarra />
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByRole('header', { name: 'Necesitamos recuperar tu perfil' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Recuperar perfil' })).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: /Volver/ })).toBeNull();
    expect(vista.getByText('barra-oculta')).toBeOnTheScreen();
  });

  test('RF-04 CA1: al salir de recuperable se restaura la barra inferior', async () => {
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });
    function Harness() {
      return (
        <ProveedorBarraInferior>
          <ProbeBarra />
          <PerfilScreen onRecuperar={jest.fn()} />
        </ProveedorBarraInferior>
      );
    }

    const vista = await render(<Harness />);
    expect(vista.getByText('barra-oculta')).toBeOnTheScreen();

    mockUsePerfil.mockReturnValue({
      estado: {
        tipo: 'listo',
        perfil: {
          id: '66666666-6666-4666-8666-666666666666',
          nombre: 'Comerciante sintetico',
          negocio: 'Negocio sintetico',
          correo: 'ui@example.test',
          rol: 'MERCHANT',
          zonaHoraria: 'America/Guayaquil',
        },
      },
      reintentar: reintentarPerfil,
    });
    await vista.rerender(<Harness />);

    await waitFor(() => expect(vista.getByText('barra-visible')).toBeOnTheScreen());
  });

  test('RF-04 CA1: al desmontar Perfil en recuperable se restaura la barra inferior', async () => {
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });

    function Harness({ conPerfil }: { conPerfil: boolean }) {
      return (
        <ProveedorBarraInferior>
          <ProbeBarra />
          {conPerfil ? <PerfilScreen onRecuperar={jest.fn()} /> : null}
        </ProveedorBarraInferior>
      );
    }

    const vista = await render(<Harness conPerfil />);
    expect(vista.getByText('barra-oculta')).toBeOnTheScreen();

    await vista.rerender(<Harness conPerfil={false} />);
    await waitFor(() => expect(vista.getByText('barra-visible')).toBeOnTheScreen());
  });

  test('RF-04 CA1: BackHandler en recuperable bloquea salida y no navega a Panel', async () => {
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });
    await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(mockBackHandlerPress).toBeDefined();
    const resultado = mockBackHandlerPress?.();
    expect(resultado).toBe(true);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: Perfil válido no registra interceptor de atrás; la pestaña deja actuar al sistema', async () => {
    mockUsePerfil.mockReturnValueOnce({
      estado: { tipo: 'listo', perfil: PERFIL_SINTETICO },
      reintentar: reintentarPerfil,
    });
    await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(mockBackHandlerPress).toBeUndefined();
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: ruta Perfil navega a /recuperar-perfil desde estado recuperable', async () => {
    mockUsePerfil.mockReturnValue({ estado: { tipo: 'recuperable' }, reintentar: reintentarPerfil });
    const vista = await render(
      <ProveedorBarraInferior>
        <PerfilRoute />
      </ProveedorBarraInferior>,
    );

    await fireEvent.press(vista.getByRole('button', { name: 'Recuperar perfil' }));
    expect(mockPush).toHaveBeenCalledWith('/recuperar-perfil');
  });

  test('RF-04 CA1: recuperar-perfil conserva Volver y usa destino determinista /perfil', async () => {
    const vista = await render(<RecuperarPerfilRoute />);
    await waitFor(() => expect(vista.getByText('Recuperar perfil')).toBeOnTheScreen());

    expect(vista.getByRole('button', { name: /Volver/ })).toBeVisible();
    await fireEvent.press(vista.getByRole('button', { name: /Volver/ }));
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/perfil'));
  });

  test('RF-04 CA1 (H-2): gesto atrás físico en recuperar-perfil usa destino determinista /perfil', async () => {
    const vista = await render(<RecuperarPerfilRoute />);
    await waitFor(() => expect(vista.getByText('Recuperar perfil')).toBeOnTheScreen());

    const registro = mockUsePreventRemove.mock.calls.at(-1);
    expect(registro?.[0]).toBe(true);

    await act(async () => {
      registro?.[1]({ tipo: 'evento-sistema-sintetico' });
      registro?.[1]({ tipo: 'evento-sistema-repetido' });
    });

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/perfil'));
    expect(mockDesactivarPrevencion).toHaveBeenCalledTimes(1);
    expect(mockDismissTo).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('RF-04 CA1 (H-2): éxito A3 usa dismissTo Perfil sin bucle ni ruta duplicada', async () => {
    recuperar.mockResolvedValueOnce({ tipo: 'exito' });
    const vista = await render(<RecuperarPerfilRoute />);
    await waitFor(() => expect(vista.getByText('Recuperar perfil')).toBeOnTheScreen());
    await fireEvent.changeText(vista.getByLabelText('Contraseña'), 'Clave-Sintetica-1');
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar y recuperar' }));

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/perfil'));
    expect(mockDismissTo).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  test.each([
    ['recuperable', { tipo: 'recuperable' as const }, 'Necesitamos recuperar tu perfil', 'Recuperar perfil'],
    ['errorLectura', { tipo: 'error' as const }, 'No pudimos leer tu perfil', 'Reintentar'],
  ])(
    'RF-04 CA1 (Enmienda A3/UI): representa %s sin confundirlo con otro estado',
    async (_tipo, estado, titulo, accion) => {
      mockUsePerfil.mockReturnValueOnce({ estado, reintentar: reintentarPerfil });
      const vista = await render(
        <ProveedorBarraInferior>
          <PerfilScreen onRecuperar={jest.fn()} />
        </ProveedorBarraInferior>,
      );
      expect(vista.getByText(titulo)).toBeOnTheScreen();
      expect(vista.getByRole('button', { name: accion })).toBeOnTheScreen();
      expect(vista.queryByRole('button', { name: /Volver/ })).toBeNull();
    },
  );

  test('RF-04 CA1 (H-6): carga de Perfil conserva cuatro etiquetas sin mostrar valores', async () => {
    mockUsePerfil.mockReturnValueOnce({
      estado: { tipo: 'cargando' },
      reintentar: reintentarPerfil,
    });
    const vista = await render(
      <ProveedorBarraInferior>
        <PerfilScreen onRecuperar={jest.fn()} />
      </ProveedorBarraInferior>,
    );

    expect(vista.getByText('Cargando perfil')).toBeOnTheScreen();
    expect(vista.queryByRole('button', { name: /Volver/ })).toBeNull();
    for (const etiqueta of ['Nombre', 'Negocio', 'Correo', 'Zona horaria']) {
      expect(vista.getByText(etiqueta)).toBeOnTheScreen();
      expect(vista.getByLabelText(etiqueta)).toBeOnTheScreen();
    }
    expect(vista.queryByText(/Comerciante sintetico|Negocio sintetico|ui@example\.test/)).toBeNull();
  });

  test('RF-04 CA1 (Enmienda A3/UI): durante recuperación conserva Volver y bloquea envío', async () => {
    let resolver!: (valor: { tipo: 'errorTecnico' }) => void;
    recuperar.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const onVolver = jest.fn();
    const vista = await render(<RecuperacionPerfilScreen onExito={jest.fn()} onVolver={onVolver} />);
    await waitFor(() => expect(vista.getByText('Recuperar perfil')).toBeOnTheScreen());
    await fireEvent.changeText(vista.getByLabelText('Contraseña'), 'Clave-Sintetica-1');
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar y recuperar' }));

    expect(await vista.findByText('Recuperando tu perfil')).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: /Volver/ })).toBeEnabled();
    await fireEvent.press(vista.getByRole('button', { name: /Volver/ }));
    expect(onVolver).toHaveBeenCalledTimes(1);
    await act(async () => resolver({ tipo: 'errorTecnico' }));
  });

  test('RF-04 CA1 (H-5): al llegar el contador a cero anuncia una sola vez', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
    recuperar.mockResolvedValueOnce({ tipo: 'espera', reintentarEnSegundos: 2 });
    const anunciar = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const vista = await render(<RecuperacionPerfilScreen onExito={jest.fn()} onVolver={jest.fn()} />);
    await act(async () => jest.runOnlyPendingTimers());
    await fireEvent.changeText(vista.getByLabelText('Contraseña'), 'Clave-Sintetica-1');
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar y recuperar' }));

    await act(async () => jest.advanceTimersByTimeAsync(2000));
    expect(vista.getByText('Ya puedes volver a intentarlo.')).toBeOnTheScreen();
    expect(anunciar).toHaveBeenCalledTimes(1);
    expect(anunciar).toHaveBeenCalledWith('Ya puedes volver a intentarlo');

    await act(async () => jest.advanceTimersByTimeAsync(3000));
    expect(anunciar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: Panel y Perfil exponen encabezado y mueven foco al renderizarse', async () => {
    const rafOriginal = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((callback: (tiempo: number) => void) => {
      callback(0);
      return 0;
    }) as unknown as typeof globalThis.requestAnimationFrame;
    const rn = jest.requireActual<typeof import('react-native')>('react-native');
    const findNodeHandleSpy = jest.spyOn(rn, 'findNodeHandle').mockReturnValue(1);
    const foco = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => undefined);

    mockUsePerfil.mockReturnValue({
      estado: {
        tipo: 'listo',
        perfil: {
          id: '66666666-6666-4666-8666-666666666666',
          nombre: 'Comerciante sintetico',
          negocio: 'Negocio sintetico',
          correo: 'ui@example.test',
          rol: 'MERCHANT',
          zonaHoraria: 'America/Guayaquil',
        },
      },
      reintentar: reintentarPerfil,
    });

    const panel = await render(
      <ProveedorBarraInferior>
        <PanelRoute />
      </ProveedorBarraInferior>,
    );
    expect(panel.getByRole('header', { name: 'Panel' })).toBeOnTheScreen();

    const perfil = await render(
      <ProveedorBarraInferior>
        <PerfilRoute />
      </ProveedorBarraInferior>,
    );
    expect(perfil.getByRole('header', { name: 'Perfil' })).toBeOnTheScreen();

    expect(foco).toHaveBeenCalled();
    findNodeHandleSpy.mockRestore();
    globalThis.requestAnimationFrame = rafOriginal;
  });
});
