import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import {
  guardarPerfilRecuperadoSeguro,
  obtenerPerfilSeguro,
  type DatosPerfilSeguro,
} from '@/services/sesion.service';

const mockAlmacen = new Map<string, string>();
const mockGetItemAsync = jest.fn(async (clave: string) => mockAlmacen.get(clave) ?? null);
const mockSetItemAsync = jest.fn(async (clave: string, valor: string) => {
  mockAlmacen.set(clave, valor);
});

jest.mock('expo-secure-store', () => ({
  deleteItemAsync: jest.fn(async (clave: string) => mockAlmacen.delete(clave)),
  getItemAsync: (clave: string) => mockGetItemAsync(clave),
  setItemAsync: (clave: string, valor: string) => mockSetItemAsync(clave, valor),
}));

const PERFIL: DatosPerfilSeguro = {
  id: '55555555-5555-4555-8555-555555555555',
  nombre: 'Comerciante sintetico',
  negocio: 'Negocio sintetico',
  correo: 'perfil@example.test',
  rol: 'MERCHANT',
  zonaHoraria: 'America/Guayaquil',
};
const TOKENS = {
  'sesion.tokenAcceso': 'access-original',
  'sesion.tokenRenovacion': 'refresh-original',
  'sesion.accesoExpiraEn': '2026-11-30T12:15:00.000Z',
  'sesion.renovacionExpiraEn': '2026-12-30T12:00:00.000Z',
};

describe('Enmienda A3 — persistencia dedicada de sesion.perfil', () => {
  beforeEach(() => {
    mockAlmacen.clear();
    Object.entries(TOKENS).forEach(([clave, valor]) => mockAlmacen.set(clave, valor));
    jest.clearAllMocks();
  });

  test('RF-04 CA1 (Enmienda A3): guarda y verifica únicamente sesion.perfil sin tocar tokens', async () => {
    await guardarPerfilRecuperadoSeguro(PERFIL);

    expect(mockSetItemAsync).toHaveBeenCalledTimes(1);
    expect(mockSetItemAsync).toHaveBeenCalledWith('sesion.perfil', JSON.stringify(PERFIL));
    expect(mockGetItemAsync).toHaveBeenCalledWith('sesion.perfil');
    expect(Object.fromEntries([...mockAlmacen].filter(([clave]) => clave !== 'sesion.perfil'))).toStrictEqual(
      TOKENS,
    );
  });

  test.each(['sesion.logoutEnProgreso', 'sesion.limpiezaPendiente', 'sesion.autenticacionEnProgreso'])(
    'RF-04 CA1 (Enmienda A3): la marca %s bloquea lectura y recuperación',
    async (marca) => {
      mockAlmacen.set(marca, '1');

      await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'inconsistente' });
      await expect(guardarPerfilRecuperadoSeguro(PERFIL)).rejects.toThrow('perfil_no_persistido');
      expect(mockSetItemAsync).not.toHaveBeenCalled();
    },
  );

  test('RF-04 CA1 (Enmienda A3): perfil ausente y corrupto se distinguen de error transitorio', async () => {
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'sinPerfil' });
    mockAlmacen.set('sesion.perfil', '{json-invalido');
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'perfilCorrupto' });

    mockGetItemAsync.mockRejectedValueOnce(new Error('lectura transitoria sintetica'));
    await expect(obtenerPerfilSeguro()).resolves.toStrictEqual({ tipo: 'errorLectura' });
  });
});
