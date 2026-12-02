import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';

import {
  guardarAutenticacionSegura,
  guardarSesionSegura,
  cancelarLogoutEnProgresoSeguro,
  limpiarSesionSegura,
  limpiarSesionSeguraVerificada,
  marcarLimpiezaPendienteSeguro,
  marcarLogoutEnProgresoSeguro,
  obtenerPerfilSeguro,
  obtenerEstadoPreparacionLogout,
  obtenerSesionSegura,
  type DatosSesionSegura,
} from '@/services/sesion.service';

// Almacen sintetico en memoria: comprueba el efecto observable sobre SecureStore,
// no el cifrado nativo (RNF-01 requiere build/dispositivo, fuera de esta suite).
const mockAlmacen = new Map<string, string>();
let claveEscrituraFallida: string | undefined;
let claveLecturaCorrupta: string | undefined;
let claveLecturaFallida: string | undefined;
let claveNoEliminada: string | undefined;
const mockSetItem = jest.fn(async (clave: string, valor: string): Promise<void> => {
  if (clave === claveEscrituraFallida) {
    claveEscrituraFallida = undefined;
    throw new Error('fallo de escritura sintetico');
  }
  mockAlmacen.set(clave, valor);
});
const mockGetItem = jest.fn(async (clave: string): Promise<string | null> => {
  if (clave === claveLecturaFallida) throw new Error('fallo de lectura sintetico');
  if (clave === claveLecturaCorrupta) return 'valor-corrupto-sintetico';
  return mockAlmacen.get(clave) ?? null;
});
const mockDeleteItem = jest.fn(async (clave: string): Promise<void> => {
  if (clave !== claveNoEliminada) mockAlmacen.delete(clave);
});

jest.mock('expo-secure-store', () => ({
  deleteItemAsync: (clave: string) => mockDeleteItem(clave),
  getItemAsync: (clave: string) => mockGetItem(clave),
  setItemAsync: (clave: string, valor: string) => mockSetItem(clave, valor),
}));

const SESION: DatosSesionSegura = {
  accesoExpiraEn: '2026-11-21T15:15:00.000Z',
  renovacionExpiraEn: '2026-12-21T15:00:00.000Z',
  tokenAcceso: 'token-acceso-sintetico',
  tokenRenovacion: 'token-renovacion-sintetico',
};

const PERFIL = {
  id: '33333333-3333-4333-8333-333333333333',
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'comerciante@example.test',
  rol: 'MERCHANT' as const,
  zonaHoraria: 'America/Guayaquil',
};

describe('sesion.service — persistencia segura', () => {
  beforeEach(() => {
    mockAlmacen.clear();
    claveEscrituraFallida = undefined;
    claveLecturaCorrupta = undefined;
    claveLecturaFallida = undefined;
    claveNoEliminada = undefined;
    jest.clearAllMocks();
  });

  test('RF-02 CA4: tokens y expiraciones quedan persistidos y legibles en secure store', async () => {
    await guardarSesionSegura(SESION);

    expect(mockSetItem).toHaveBeenCalledWith('sesion.tokenAcceso', SESION.tokenAcceso);
    expect(mockSetItem).toHaveBeenCalledWith('sesion.tokenRenovacion', SESION.tokenRenovacion);
    expect(mockSetItem).toHaveBeenCalledTimes(4);
    expect(await SecureStore.getItemAsync('sesion.tokenAcceso')).toBe(SESION.tokenAcceso);
    expect(await SecureStore.getItemAsync('sesion.tokenRenovacion')).toBe(SESION.tokenRenovacion);
    expect(await SecureStore.getItemAsync('sesion.accesoExpiraEn')).toBe(SESION.accesoExpiraEn);
    expect(await SecureStore.getItemAsync('sesion.renovacionExpiraEn')).toBe(
      SESION.renovacionExpiraEn,
    );
  });

  test('RF-02 CA4: las expiraciones de acceso y renovacion se conservan sin alterar', async () => {
    await guardarSesionSegura(SESION);

    // Las duraciones de 15 minutos y 30 dias las emite el servidor (RF-02 CA4);
    // este servicio solo conserva los valores, sin recalcularlos ni acortarlos.
    expect(mockSetItem).toHaveBeenCalledWith('sesion.accesoExpiraEn', '2026-11-21T15:15:00.000Z');
    expect(mockSetItem).toHaveBeenCalledWith(
      'sesion.renovacionExpiraEn',
      '2026-12-21T15:00:00.000Z',
    );
  });

  test('RF-02 CA4: sesion y perfil minimo se persisten juntos en secure store', async () => {
    await guardarAutenticacionSegura(SESION, PERFIL);

    expect(mockSetItem).toHaveBeenCalledTimes(6);
    expect(mockSetItem.mock.calls.map(([clave]) => clave)).toStrictEqual([
      'sesion.autenticacionEnProgreso',
      'sesion.tokenAcceso',
      'sesion.tokenRenovacion',
      'sesion.accesoExpiraEn',
      'sesion.renovacionExpiraEn',
      'sesion.perfil',
    ]);
    expect(await SecureStore.getItemAsync('sesion.tokenAcceso')).toBe(SESION.tokenAcceso);
    expect(await SecureStore.getItemAsync('sesion.perfil')).toBe(JSON.stringify(PERFIL));
    expect(await SecureStore.getItemAsync('sesion.autenticacionEnProgreso')).toBeNull();
  });

  test('RF-02 CA4: verifica las cinco claves antes de retirar la marca de autenticacion', async () => {
    await guardarAutenticacionSegura(SESION, PERFIL);

    const lecturas = mockGetItem.mock.calls.map(([clave]) => clave);
    expect(lecturas).toEqual(
      expect.arrayContaining([
        'sesion.tokenAcceso',
        'sesion.tokenRenovacion',
        'sesion.accesoExpiraEn',
        'sesion.renovacionExpiraEn',
        'sesion.perfil',
      ]),
    );
    expect(mockDeleteItem).toHaveBeenCalledWith('sesion.autenticacionEnProgreso');
    expect(mockDeleteItem.mock.invocationCallOrder[0]).toBeGreaterThan(
      Math.max(
        ...['sesion.tokenAcceso', 'sesion.tokenRenovacion', 'sesion.accesoExpiraEn', 'sesion.renovacionExpiraEn', 'sesion.perfil'].map(
          (clave) =>
            mockGetItem.mock.invocationCallOrder[
              mockGetItem.mock.calls.findIndex(([claveLeida]) => claveLeida === clave)
            ],
        ),
      ),
    );
  });

  test.each([
    'sesion.tokenAcceso',
    'sesion.tokenRenovacion',
    'sesion.accesoExpiraEn',
    'sesion.renovacionExpiraEn',
    'sesion.perfil',
  ])('RF-02 CA4: rechaza autenticacion si no verifica la clave %s', async (clave) => {
    claveLecturaCorrupta = clave;

    await expect(guardarAutenticacionSegura(SESION, PERFIL)).rejects.toThrow(
      'sesion_no_persistida',
    );
    expect(mockAlmacen.get('sesion.autenticacionEnProgreso')).toBe('1');
  });

  test('RF-02 CA4 / RF-04 CA1: una marca existente bloquea lecturas de sesion y perfil', async () => {
    Object.entries({
      'sesion.tokenAcceso': SESION.tokenAcceso,
      'sesion.tokenRenovacion': SESION.tokenRenovacion,
      'sesion.accesoExpiraEn': SESION.accesoExpiraEn,
      'sesion.renovacionExpiraEn': SESION.renovacionExpiraEn,
      'sesion.perfil': JSON.stringify(PERFIL),
      'sesion.autenticacionEnProgreso': '1',
    }).forEach(([clave, valor]) => mockAlmacen.set(clave, valor));

    await expect(obtenerSesionSegura()).resolves.toStrictEqual({ tipo: 'inconsistente' });
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'inconsistente' });
  });

  test('RF-02 CA4 / RF-04 CA1: fallo en la quinta clave conserva la marca y permite recuperarse tras limpiar', async () => {
    claveEscrituraFallida = 'sesion.perfil';

    await expect(guardarAutenticacionSegura(SESION, PERFIL)).rejects.toThrow(
      'sesion_no_persistida',
    );
    expect(mockAlmacen.get('sesion.autenticacionEnProgreso')).toBe('1');
    await expect(obtenerSesionSegura()).resolves.toStrictEqual({ tipo: 'inconsistente' });
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'inconsistente' });

    claveNoEliminada = 'sesion.tokenRenovacion';
    await expect(limpiarSesionSeguraVerificada()).resolves.toStrictEqual({
      tipo: 'errorLimpieza',
    });
    expect(mockAlmacen.get('sesion.autenticacionEnProgreso')).toBe('1');
    await expect(obtenerSesionSegura()).resolves.toStrictEqual({ tipo: 'inconsistente' });

    claveNoEliminada = undefined;
    await expect(limpiarSesionSeguraVerificada()).resolves.toStrictEqual({ tipo: 'limpiada' });
    expect(mockAlmacen.size).toBe(0);
    await expect(obtenerSesionSegura()).resolves.toStrictEqual({ tipo: 'sinSesion' });
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'sinPerfil' });

    await expect(guardarAutenticacionSegura(SESION, PERFIL)).resolves.toBeUndefined();
    await expect(obtenerSesionSegura()).resolves.toMatchObject({ tipo: 'sesion' });
    await expect(obtenerPerfilSeguro()).resolves.toMatchObject({ tipo: 'perfil' });
    expect(mockAlmacen.has('sesion.autenticacionEnProgreso')).toBe(false);
  });

  test('RF-02 CA4: una escritura fallida limpia la sesion y no deja un token utilizable', async () => {
    mockAlmacen.set('sesion.tokenAcceso', 'token-anterior-sintetico');
    claveEscrituraFallida = 'sesion.tokenAcceso';

    await expect(guardarSesionSegura(SESION)).rejects.toThrow('sesion_no_persistida');

    expect(mockSetItem).toHaveBeenCalledTimes(2);
    expect(mockDeleteItem).toHaveBeenCalledTimes(8);
    expect(mockAlmacen.size).toBe(0);
    expect(mockAlmacen.has('sesion.autenticacionEnProgreso')).toBe(false);
    expect(await SecureStore.getItemAsync('sesion.tokenAcceso')).toBeNull();
  });

  test('RF-02 CA4: limpiarSesionSegura elimina las cuatro claves y el perfil minimo', async () => {
    await guardarAutenticacionSegura(SESION, PERFIL);

    await limpiarSesionSegura();

    expect(mockDeleteItem).toHaveBeenCalledTimes(9);
    expect(mockAlmacen.size).toBe(0);
  });

  test.each([
    ['sesion.logoutEnProgreso', 'logoutEnProgreso'],
    ['sesion.limpiezaPendiente', 'limpiezaPendiente'],
    ['sesion.autenticacionEnProgreso', 'autenticacionEnProgreso'],
  ] as const)('RF-04 parcial: reconoce la marca %s sin iniciar limpieza', async (clave, tipo) => {
    mockAlmacen.set(clave, '1');

    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo });
    expect(mockDeleteItem).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: transición interrumpida con logout y limpieza continúa como limpieza pendiente', async () => {
    mockAlmacen.set('sesion.logoutEnProgreso', '1');
    mockAlmacen.set('sesion.limpiezaPendiente', '1');

    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'limpiezaPendiente' });
  });

  test('RF-04 CA1: autenticación combinada con logout sigue siendo inconsistente', async () => {
    mockAlmacen.set('sesion.logoutEnProgreso', '1');
    mockAlmacen.set('sesion.autenticacionEnProgreso', '1');

    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'inconsistente' });
  });

  test('RF-04 parcial: ausencia de marcas conserva estado normal sin escribir ni borrar', async () => {
    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'normal' });
    expect(mockSetItem).not.toHaveBeenCalled();
    expect(mockDeleteItem).not.toHaveBeenCalled();
  });

  test('RF-04 parcial: fallo de lectura no inicia limpieza ni altera el almacén', async () => {
    claveLecturaFallida = 'sesion.logoutEnProgreso';

    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'errorLectura' });
    expect(mockSetItem).not.toHaveBeenCalled();
    expect(mockDeleteItem).not.toHaveBeenCalled();
  });

  test('RF-04 CA1: la marca de logout se persiste, verifica y puede cancelarse', async () => {
    await marcarLogoutEnProgresoSeguro();
    expect(mockAlmacen.get('sesion.logoutEnProgreso')).toBe('1');
    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'logoutEnProgreso' });

    await cancelarLogoutEnProgresoSeguro();
    expect(mockAlmacen.has('sesion.logoutEnProgreso')).toBe(false);
    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'normal' });
  });

  test('RF-04 CA1: una marca previa impide iniciar otro logout', async () => {
    mockAlmacen.set('sesion.limpiezaPendiente', '1');
    await expect(marcarLogoutEnProgresoSeguro()).rejects.toThrow('logout_bloqueado');
    expect(mockAlmacen.has('sesion.logoutEnProgreso')).toBe(false);
  });

  test('RF-04 CA1: marca limpieza pendiente antes de la limpieza verificada', async () => {
    mockAlmacen.set('sesion.logoutEnProgreso', '1');
    await marcarLimpiezaPendienteSeguro();
    expect(mockAlmacen.get('sesion.limpiezaPendiente')).toBe('1');
    expect(mockAlmacen.has('sesion.logoutEnProgreso')).toBe(false);
    await expect(obtenerEstadoPreparacionLogout()).resolves.toEqual({ tipo: 'limpiezaPendiente' });
  });
});
