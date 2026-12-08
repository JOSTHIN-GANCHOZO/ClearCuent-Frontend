import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { obtenerHoyNegocio } from '@/features/clientes/utils/hoyNegocio';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';

jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/shared/fechas', () => ({
  ...jest.requireActual<typeof import('@/shared/fechas')>('@/shared/fechas'),
  fechaNegocioEnZona: jest.fn(),
}));

const perfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const fechaNegocio = fechaNegocioEnZona as jest.MockedFunction<typeof fechaNegocioEnZona>;

describe('RF-13/RES-08 — «hoy» en la zona de la cuenta', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('RF-13 CA2/RES-08: usa la zona horaria del perfil persistido', async () => {
    perfil.mockResolvedValue({
      tipo: 'perfil',
      perfil: {
        id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
        nombre: 'Comerciante',
        negocio: 'Negocio sintético',
        correo: 'clientes@example.test',
        rol: 'MERCHANT',
        zonaHoraria: 'America/Guayaquil',
      },
    });
    fechaNegocio.mockReturnValue('2026-12-07');

    await expect(obtenerHoyNegocio()).resolves.toBe('2026-12-07');
    expect(fechaNegocio).toHaveBeenCalledWith(expect.any(Date), 'America/Guayaquil');
  });

  test('RF-13 CA2: sin perfil usa la fecha del dispositivo como respaldo', async () => {
    perfil.mockResolvedValue({ tipo: 'sinPerfil' });
    // Mediodía local para que la fecha no dependa del huso del entorno de pruebas.
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12, 0, 0));

    await expect(obtenerHoyNegocio()).resolves.toBe('2026-12-07');
    expect(fechaNegocio).not.toHaveBeenCalled();
  });

  test('RF-13 CA2: un fallo al leer el perfil no rompe y usa el dispositivo', async () => {
    perfil.mockRejectedValue(new Error('secure_store'));
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 8, 12, 0, 0));

    await expect(obtenerHoyNegocio()).resolves.toBe('2026-12-08');
  });

  test('RF-13 CA2: un perfil inconsistente también usa el dispositivo', async () => {
    perfil.mockResolvedValue({ tipo: 'inconsistente' });
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 9, 12, 0, 0));

    await expect(obtenerHoyNegocio()).resolves.toBe('2026-12-09');
    expect(fechaNegocio).not.toHaveBeenCalled();
  });
});
