import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Pressable, Text } from 'react-native';

import IndexRoute from '../app/index';
import { ProveedorSesion } from '@/features/cuenta/components/ProveedorSesion';
import { authService } from '@/services/auth.service';
import * as Eventos from '@/services/api/eventosSesion';
import * as Logout from '@/services/logout.service';
import * as Sesion from '@/services/sesion.service';

let mockPathname = '/panel';
const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace };
jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useRouter: () => mockRouter,
}));
function MockInicioScreen() {
  return <Text>Inicio sin sesión</Text>;
}
function MockRestauracionScreen({
  estado,
  onCancelar,
  onReintentar,
  procesando,
}: {
  estado: string;
  onCancelar?: () => void;
  onReintentar?: () => void;
  procesando?: boolean;
}) {
  return (
    <>
      <Text>{`restauración:${estado}`}</Text>
      {onCancelar ? (
        <Pressable accessibilityRole="button" onPress={onCancelar}>
          <Text>Cancelar y volver a la app</Text>
        </Pressable>
      ) : null}
      {onReintentar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: procesando }}
          disabled={procesando}
          onPress={onReintentar}
        >
          <Text>Reintentar</Text>
        </Pressable>
      ) : null}
    </>
  );
}
jest.mock('@/features/cuenta/components/InicioScreen', () => ({
  InicioScreen: MockInicioScreen,
}));
jest.mock('@/features/cuenta/components/RestauracionSesionScreen', () => ({
  RestauracionSesionScreen: MockRestauracionScreen,
}));
jest.mock('@/services/sesion.service', () => ({
  obtenerSesionSegura: jest.fn(),
  obtenerEstadoPreparacionLogout: jest.fn(),
  cancelarLogoutEnProgresoSeguro: jest.fn(),
  limpiarSesionSeguraVerificada: jest.fn(),
  actualizarAccesoSeguro: jest.fn(),
}));
jest.mock('@/services/logout.service', () => ({ reanudarLogoutTemporal: jest.fn() }));
jest.mock('@/services/auth.service', () => ({ authService: { renovarSesion: jest.fn() } }));

const obtener = Sesion.obtenerSesionSegura as jest.MockedFunction<typeof Sesion.obtenerSesionSegura>;
const obtenerPreparacion = Sesion.obtenerEstadoPreparacionLogout as jest.MockedFunction<
  typeof Sesion.obtenerEstadoPreparacionLogout
>;
const cancelarLogout = Sesion.cancelarLogoutEnProgresoSeguro as jest.MockedFunction<
  typeof Sesion.cancelarLogoutEnProgresoSeguro
>;
const reanudarLogout = Logout.reanudarLogoutTemporal as jest.MockedFunction<
  typeof Logout.reanudarLogoutTemporal
>;
const limpiar = Sesion.limpiarSesionSeguraVerificada as jest.MockedFunction<
  typeof Sesion.limpiarSesionSeguraVerificada
>;
const actualizar = Sesion.actualizarAccesoSeguro as jest.MockedFunction<
  typeof Sesion.actualizarAccesoSeguro
>;
const renovar = authService.renovarSesion as jest.MockedFunction<typeof authService.renovarSesion>;

const SESION_VIGENTE = {
  tokenAcceso: 'access-vigente',
  tokenRenovacion: 'refresh-vigente',
  accesoExpiraEn: '2099-11-27T12:15:00.000Z',
  renovacionExpiraEn: '2099-12-27T12:00:00.000Z',
};

function puerta(contenido = 'contenido protegido') {
  return (
    <ProveedorSesion>
      <Text>{contenido}</Text>
    </ProveedorSesion>
  );
}

describe('RF-02 REST — puerta global real sobre rutas', () => {
  beforeEach(() => {
    mockPathname = '/panel';
    jest.clearAllMocks();
    obtener.mockReset();
    obtenerPreparacion.mockReset().mockResolvedValue({ tipo: 'normal' });
    cancelarLogout.mockReset().mockResolvedValue(undefined);
    reanudarLogout.mockReset().mockResolvedValue({ tipo: 'errorTecnico' });
    renovar.mockReset();
    limpiar.mockReset().mockResolvedValue({ tipo: 'limpiada' });
    actualizar.mockReset().mockResolvedValue({ tipo: 'actualizada' });
  });
  afterEach(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await cleanup();
    jest.restoreAllMocks();
  });

  async function bloquearCierre() {
    await act(async () => Eventos.emitirCierreSinConfirmar());
    // El ViewModel inicia su reinicio con setTimeout(0); se drena dentro de act.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  test('RF-02 CA1/CA4: deep link /panel sin sesión nunca muestra contenido protegido', async () => {
    obtener.mockResolvedValue({ tipo: 'sinSesion' });
    const vista = await render(puerta());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(vista.queryByText('contenido protegido')).toBeNull();
  });

  test('RF-04 CA1: reanudación navega una sola vez mediante el proveedor global', async () => {
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
    reanudarLogout.mockImplementation(async () => {
      Eventos.emitirRequiereLogin(true);
      return { tipo: 'exito' };
    });

    const vista = await render(puerta());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(mockReplace.mock.calls.filter(([ruta]) => ruta === '/login')).toHaveLength(1);
    expect(reanudarLogout).toHaveBeenCalledTimes(1);
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: cierre sin confirmar bloquea toda la app y reintenta el mismo cierre', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    reanudarLogout.mockResolvedValueOnce({ tipo: 'sinConexion' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await bloquearCierre();
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();

    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' })),
    );
    expect(reanudarLogout).toHaveBeenCalledTimes(1);
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
    expect(limpiar).not.toHaveBeenCalled();

    reanudarLogout.mockImplementationOnce(async () => {
      Eventos.emitirRequiereLogin(true, 'logout');
      return { tipo: 'exito' };
    });
    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' })),
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: cancelar elimina la marca verificada y navega al panel', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    await bloquearCierre();
    obtenerPreparacion.mockResolvedValueOnce({ tipo: 'normal' });

    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Cancelar y volver a la app' })),
    );

    await waitFor(() => expect(cancelarLogout).toHaveBeenCalledTimes(1));
    expect(obtenerPreparacion).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/panel');
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: 429 al reintentar el cierre conserva la sesión y libera la app', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    reanudarLogout.mockResolvedValueOnce({ tipo: 'limiteSolicitudes' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await bloquearCierre();
    expect(vista.queryByText('contenido protegido')).toBeNull();

    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' })),
    );
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    expect(limpiar).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
  });

  test('RF-04 CA1: cierre sin confirmar también bloquea una ruta pública', async () => {
    mockPathname = '/login';
    const vista = await render(puerta('contenido público'));

    await waitFor(() => expect(vista.getByText('contenido público')).toBeTruthy());
    await bloquearCierre();
    expect(vista.queryByText('contenido público')).toBeNull();
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
  });

  test('RF-04 CA1: arranque en /login con logout pendiente no permite autenticarse', async () => {
    mockPathname = '/login';
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });

    const vista = await render(puerta('contenido de login'));

    await waitFor(() => expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy());
    expect(vista.queryByText('contenido de login')).toBeNull();
    expect(obtener).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: error al leer marcas en arranque público bloquea sin mostrar contenido', async () => {
    mockPathname = '/login';
    obtenerPreparacion.mockResolvedValue({ tipo: 'errorLectura' });

    const vista = await render(puerta('contenido de login'));

    await waitFor(() => expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy());
    expect(vista.queryByText('contenido de login')).toBeNull();
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: marcas inconsistentes en arranque público se resuelven con limpieza', async () => {
    mockPathname = '/registro';
    obtenerPreparacion.mockResolvedValue({ tipo: 'inconsistente' });
    limpiar.mockResolvedValueOnce({ tipo: 'limpiada' });

    const vista = await render(puerta('contenido de registro'));

    await waitFor(() => expect(limpiar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(vista.queryByText('contenido de registro')).toBeNull();
  });

  test('RF-04 CA1: arranque público con limpieza pendiente limpia antes de mostrar login', async () => {
    mockPathname = '/registro';
    obtenerPreparacion.mockResolvedValue({ tipo: 'limpiezaPendiente' });

    const vista = await render(puerta('contenido de registro'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(limpiar).toHaveBeenCalledTimes(1);
    expect(vista.queryByText('contenido de registro')).toBeNull();
  });

  test('RF-04 CA1: un errorLimpieza ajeno no borra durante un cierre sin confirmar', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await bloquearCierre();
    await act(async () => Eventos.emitirErrorLimpieza());

    expect(limpiar).not.toHaveBeenCalled();
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
  });

  test('RF-04 CA1: primer POST pendiente ignora eventos ajenos y un timeout conserva el bloqueo', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await act(async () => Eventos.emitirCierreIniciado());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(vista.getByText('restauración:verificando')).toBeTruthy();

    await act(async () => Eventos.emitirRequiereLogin(false));
    await act(async () => Eventos.emitirErrorLimpieza());
    expect(limpiar).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
    expect(vista.getByText('restauración:verificando')).toBeTruthy();

    await bloquearCierre();
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
    expect(limpiar).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
  });

  test('RF-04 CA1: cancelación verificada del primer cierre conserva la sesión', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await act(async () => Eventos.emitirCierreIniciado());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    await act(async () => Eventos.emitirCierreCancelado());

    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    expect(limpiar).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
  });

  test('RF-04 CA1: sesionRevocada sí libera y limpia el cierre sin confirmar', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());

    await bloquearCierre();
    await act(async () => Eventos.emitirSesionRevocada());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/sesion-revocada'));
    expect(limpiar).toHaveBeenCalledTimes(1);
  });

  test('RF-04 CA1: un evento ajeno durante el reintento tampoco libera el bloqueo', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    let resolver!: (valor: { tipo: 'errorTecnico' }) => void;
    reanudarLogout.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
    await bloquearCierre();

    fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(vista.getByRole('button', { name: 'Reintentar', disabled: true })).toBeTruthy(),
    );

    await act(async () => Eventos.emitirRequiereLogin(false));
    await act(async () => Eventos.emitirErrorLimpieza());
    expect(limpiar).not.toHaveBeenCalled();
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();

    await act(async () => resolver({ tipo: 'errorTecnico' }));
    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: si la marca sigue activa tras el reintento, no libera la app', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    reanudarLogout.mockResolvedValueOnce({ tipo: 'errorTecnico' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    await bloquearCierre();
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });

    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' })),
    );

    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
    expect(limpiar).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
  });

  test('RF-04 CA1: 429 al reintentar con la marca aún activa conserva el bloqueo', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    reanudarLogout.mockResolvedValueOnce({ tipo: 'limiteSolicitudes' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    await bloquearCierre();
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });

    await act(async () =>
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' })),
    );

    expect(vista.getByText('restauración:cierreSinConfirmar')).toBeTruthy();
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(limpiar).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: mientras reintenta, el cierre no acepta otro intento', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    let resolver!: (valor: { tipo: 'errorTecnico' }) => void;
    reanudarLogout.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
    await bloquearCierre();

    fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    expect(reanudarLogout).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(vista.getByRole('button', { name: 'Reintentar', disabled: true })).toBeTruthy(),
    );

    // Un segundo toque sobre el botón ya deshabilitado no debe iniciar otro envío.
    fireEvent.press(vista.getByRole('button', { name: 'Reintentar', disabled: true }));
    expect(reanudarLogout).toHaveBeenCalledTimes(1);

    await act(async () => resolver({ tipo: 'errorTecnico' }));
  });

  test.each(['exito', 'errorLimpieza'] as const)(
    'RF-04 CA1 (H-1): cancelar durante reintento se descarta cuando termina en %s',
    async (tipoResultado) => {
      obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
      let resolver!: (valor: { tipo: typeof tipoResultado }) => void;
      reanudarLogout.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
      const vista = await render(puerta());
      await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
      mockReplace.mockClear();
      obtenerPreparacion.mockClear();
      obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
      await bloquearCierre();

      await fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
      await waitFor(() =>
        expect(vista.getByRole('button', { name: 'Reintentar', disabled: true })).toBeTruthy(),
      );
      await fireEvent.press(vista.getByRole('button', { name: 'Cancelar y volver a la app' }));

      await act(async () => resolver({ tipo: tipoResultado }));
      await waitFor(() => expect(vista.queryByText('contenido protegido')).toBeNull());

      expect(cancelarLogout).not.toHaveBeenCalled();
      expect(obtenerPreparacion).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalledWith('/panel');
    },
  );

  test('RF-04 CA1 (H-1): un cierre definitivo durante reintento descarta la cancelación encolada', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    let resolver!: (valor: { tipo: 'errorTecnico' }) => void;
    reanudarLogout.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    mockReplace.mockClear();
    obtenerPreparacion.mockClear();
    obtenerPreparacion.mockResolvedValue({ tipo: 'logoutEnProgreso' });
    await bloquearCierre();

    await fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(vista.getByRole('button', { name: 'Reintentar', disabled: true })).toBeTruthy(),
    );
    await fireEvent.press(vista.getByRole('button', { name: 'Cancelar y volver a la app' }));
    await act(async () => Eventos.emitirSesionRevocada());
    await act(async () => resolver({ tipo: 'errorTecnico' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/sesion-revocada'));
    expect(cancelarLogout).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalledWith('/panel');
    expect(limpiar).toHaveBeenCalledTimes(1);
  });

  test.each(['/registro', '/cuenta-creada'] as const)(
    'RF-01 CA1: %s permanece pública sin restaurar sesión ni redirigir',
    async (ruta) => {
      mockPathname = ruta;
      obtener.mockResolvedValue({ tipo: 'sinSesion' });

      const vista = await render(puerta('contenido público de registro'));

      await waitFor(() => expect(vista.getByText('contenido público de registro')).toBeTruthy());
      expect(obtener).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    },
  );

  test('RF-02 CA1/CA4: deep link /panel con access vigente habilita el contenido', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    expect(renovar).not.toHaveBeenCalled();
  });

  test('RF-02 CA4: deep link /panel renovable permanece bloqueado hasta renovar y persistir', async () => {
    obtener.mockResolvedValue({
      tipo: 'sesion',
      sesion: { ...SESION_VIGENTE, accesoExpiraEn: '2020-01-01T00:00:00.000Z' },
    });
    let resolver!: (valor: {
      tipo: 'exito';
      tokenAcceso: string;
      accesoExpiraEn: string;
    }) => void;
    renovar.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('restauración:renovando')).toBeTruthy());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    await act(async () => {
      resolver({
        tipo: 'exito',
        tokenAcceso: 'access-nuevo',
        accesoExpiraEn: '2099-11-27T12:15:00.000Z',
      });
    });
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    expect(actualizar).toHaveBeenCalledTimes(1);
  });

  test('RF-02 CA4: errorLimpieza en la puerta mantiene oculto el deep link protegido', async () => {
    obtener.mockResolvedValue({
      tipo: 'sesion',
      sesion: {
        ...SESION_VIGENTE,
        accesoExpiraEn: '2020-01-01T00:00:00.000Z',
        renovacionExpiraEn: '2020-01-02T00:00:00.000Z',
      },
    });
    limpiar.mockResolvedValue({ tipo: 'errorLimpieza' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('restauración:errorLimpieza')).toBeTruthy());
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('RF-02 CA4: actualizar access con errorLimpieza y Reintentar navega a /login solo tras limpiar', async () => {
    obtener.mockResolvedValue({
      tipo: 'sesion',
      sesion: { ...SESION_VIGENTE, accesoExpiraEn: '2020-01-01T00:00:00.000Z' },
    });
    renovar.mockResolvedValue({
      tipo: 'exito',
      tokenAcceso: 'access-nuevo',
      accesoExpiraEn: '2099-11-27T12:15:00.000Z',
    });
    actualizar.mockResolvedValue({ tipo: 'errorLimpieza' });
    limpiar.mockResolvedValueOnce({ tipo: 'limpiada' });
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('restauración:errorLimpieza')).toBeTruthy());
    const boton = await vista.findByRole('button', { name: 'Reintentar' });
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
    await act(async () => fireEvent.press(boton));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(limpiar).toHaveBeenCalledTimes(1);
  });

  test('RF-02 CA4 / RF-07 CA5: proveedor ignora eventos repetidos y navega una vez tras limpiar', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    let resolver!: (valor: { tipo: 'limpiada' }) => void;
    limpiar.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    await act(async () => {
      Eventos.emitirSesionRevocada();
      Eventos.emitirSesionRevocada();
    });
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(limpiar).toHaveBeenCalledTimes(1);
    await act(async () => resolver({ tipo: 'limpiada' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/sesion-revocada'));
    // H-2: tras limpieza verificada, el contenido sigue bloqueado hasta observar el destino público.
    expect(vista.queryByText('contenido protegido')).toBeNull();
    expect(vista.getByText('restauración:verificando')).toBeTruthy();
    mockPathname = '/sesion-revocada';
    await act(async () => {
      await vista.rerender(puerta());
    });
    await waitFor(() => expect(vista.queryByText('restauración:verificando')).toBeNull());
    expect(
      mockReplace.mock.calls.filter(([ruta]) => ruta === '/sesion-revocada'),
    ).toHaveLength(1);
  });

  test('RF-02 CA4: proveedor desmontado durante limpieza no navega ni actualiza tarde', async () => {
    obtener.mockResolvedValue({ tipo: 'sesion', sesion: SESION_VIGENTE });
    let resolver!: (valor: { tipo: 'limpiada' }) => void;
    limpiar.mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));
    const errorConsola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const vista = await render(puerta());
    await waitFor(() => expect(vista.getByText('contenido protegido')).toBeTruthy());
    await act(async () => Eventos.emitirRequiereLogin(false));
    const llamadasAntes = mockReplace.mock.calls.length;
    await vista.unmount();
    await act(async () => resolver({ tipo: 'limpiada' }));
    expect(mockReplace).toHaveBeenCalledTimes(llamadasAntes);
    expect(errorConsola).not.toHaveBeenCalledWith(
      expect.stringContaining('state update on an unmounted component'),
    );
  });

  test('RF-02 CA1/CA4: entrar por / ejecuta una sola restauración y no duplica proveedor/index', async () => {
    mockPathname = '/';
    obtener.mockResolvedValue({ tipo: 'sinSesion' });
    const vista = await render(
      <ProveedorSesion>
        <IndexRoute />
      </ProveedorSesion>,
    );
    await waitFor(() => expect(vista.getByText('Inicio sin sesión')).toBeTruthy());
    expect(obtener).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
