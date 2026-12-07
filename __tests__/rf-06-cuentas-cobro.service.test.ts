import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import {
  listarCuentasCobroLocal,
  reemplazarCuentasCobroLocal,
  type CuentaCobroLocal,
} from '@/db/cuentasCobro.repository';
import { hayConexion } from '@/services/conexion.service';
import {
  crearCuentaCobroOnline,
  editarCuentaCobroOnline,
  eliminarCuentaCobroOnline,
  listarCuentasCobroOnline,
} from '@/services/cuentasCobro.service';

jest.mock('@/db/cuentasCobro.repository', () => ({
  listarCuentasCobroLocal: jest.fn(),
  reemplazarCuentasCobroLocal: jest.fn(),
}));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({ hayConexion: jest.fn() }));

const BASE = '/api/v1/cuentas-cobro';
const CUENTA_ID = '43210000-0000-4000-8000-000000000001';
const OTRA_ID = '43210000-0000-4000-8000-000000000002';

const CUENTA_SERVIDOR = {
  id: CUENTA_ID,
  posicion: 1,
  banco: 'Banco Ejemplo',
  tipo_cuenta: 'Ahorros',
  numero_cuenta: '000123',
  titular: 'Persona Ejemplo',
};

const LOCAL: CuentaCobroLocal[] = [
  {
    id: CUENTA_ID,
    posicion: 1,
    banco: 'Banco Ejemplo',
    tipoCuenta: 'Ahorros',
    numeroCuenta: '000123',
    titular: 'Persona Ejemplo',
    actualizadoEn: '2026-12-07T00:00:00.000Z',
  },
];

const DATOS = {
  banco: '  Banco Ejemplo  ',
  tipoCuenta: ' Ahorros ',
  numeroCuenta: ' 000123 ',
  titular: ' Persona Ejemplo ',
};

const api = {
  get: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  post: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  patch: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  delete: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
};

// isAxiosError comprueba la marca `isAxiosError === true`.
const errorHttp = (status: number) =>
  Object.assign(new Error(`http_${status}`), { isAxiosError: true, response: { status } });
const errorTransporte = () =>
  Object.assign(new Error('sin_respuesta'), { isAxiosError: true });

const listarMock = listarCuentasCobroLocal as jest.MockedFunction<typeof listarCuentasCobroLocal>;
const reemplazarMock = reemplazarCuentasCobroLocal as jest.MockedFunction<
  typeof reemplazarCuentasCobroLocal
>;
const hayConexionMock = hayConexion as jest.MockedFunction<typeof hayConexion>;
const crearApiMock = crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>;

describe('RF-06 — servicio online de cuentas de cobro', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockReset();
    api.post.mockReset();
    api.patch.mockReset();
    api.delete.mockReset();

    hayConexionMock.mockResolvedValue(true);
    listarMock.mockResolvedValue(LOCAL);
    reemplazarMock.mockResolvedValue(undefined);
    crearApiMock.mockReturnValue(api as never);
    api.get.mockResolvedValue({ data: { cuentas: [CUENTA_SERVIDOR] } });
    api.post.mockResolvedValue({ status: 201 });
    api.patch.mockResolvedValue({ status: 200 });
    api.delete.mockResolvedValue({ status: 204 });
  });

  test('RF-06 CA1/CA2: GET válido valida y reemplaza la copia local', async () => {
    const resultado = await listarCuentasCobroOnline();

    expect(resultado).toEqual({ tipo: 'exito', cuentas: LOCAL });
    expect(api.get).toHaveBeenCalledWith(BASE);
    expect(reemplazarMock).toHaveBeenCalledWith(
      [
        {
          id: CUENTA_ID,
          posicion: 1,
          banco: 'Banco Ejemplo',
          tipoCuenta: 'Ahorros',
          numeroCuenta: '000123',
          titular: 'Persona Ejemplo',
        },
      ],
      expect.any(String),
    );
  });

  test('RF-06: GET inválido no borra la copia previa', async () => {
    api.get.mockResolvedValueOnce({
      data: { cuentas: [{ ...CUENTA_SERVIDOR, id: 'no-es-uuid' }] },
    });

    await expect(listarCuentasCobroOnline()).resolves.toEqual({ tipo: 'error' });
    expect(reemplazarMock).not.toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  test('RF-06 CA4: sin conexión no llama HTTP y conserva la copia', async () => {
    hayConexionMock.mockResolvedValue(false);

    await expect(listarCuentasCobroOnline()).resolves.toEqual({ tipo: 'sinConexion' });
    expect(api.get).not.toHaveBeenCalled();
    expect(reemplazarMock).not.toHaveBeenCalled();
    // La copia local sigue disponible para lectura offline.
    expect(await listarCuentasCobroLocal()).toEqual(LOCAL);
  });

  test('RF-06 CA1: POST 201 refresca con GET y envía snake_case recortado', async () => {
    await expect(crearCuentaCobroOnline(DATOS)).resolves.toBe('exito');

    expect(api.post).toHaveBeenCalledWith(BASE, {
      banco: 'Banco Ejemplo',
      tipo_cuenta: 'Ahorros',
      numero_cuenta: '000123',
      titular: 'Persona Ejemplo',
    });
    expect(api.get).toHaveBeenCalledWith(BASE);
    expect(reemplazarMock).toHaveBeenCalledTimes(1);
  });

  test('RF-06 CA3: PATCH 200 refresca con GET y pide reintento de sesión', async () => {
    await expect(editarCuentaCobroOnline(CUENTA_ID, { titular: 'Nuevo titular' })).resolves.toBe(
      'exito',
    );

    expect(api.patch).toHaveBeenCalledWith(
      `${BASE}/${CUENTA_ID}`,
      { titular: 'Nuevo titular' },
      { reintentoSesionAutorizado: true },
    );
    expect(api.get).toHaveBeenCalledWith(BASE);
    expect(reemplazarMock).toHaveBeenCalledTimes(1);
  });

  test('RF-06 CA3: DELETE 204 refresca con GET y pide reintento de sesión', async () => {
    await expect(eliminarCuentaCobroOnline(CUENTA_ID)).resolves.toBe('exito');

    expect(api.delete).toHaveBeenCalledWith(`${BASE}/${CUENTA_ID}`, {
      reintentoSesionAutorizado: true,
    });
    expect(api.get).toHaveBeenCalledWith(BASE);
    expect(reemplazarMock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['crear', () => crearCuentaCobroOnline(DATOS)],
    ['editar', () => editarCuentaCobroOnline(CUENTA_ID, { titular: 'Nuevo titular' })],
    ['eliminar', () => eliminarCuentaCobroOnline(CUENTA_ID)],
  ] as const)('RF-06 CA4: %s sin conexión no llama HTTP y devuelve sinConexion', async (_caso, ejecutar) => {
    hayConexionMock.mockResolvedValue(false);

    await expect(ejecutar()).resolves.toBe('sinConexion');
    expect(api.post).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
    expect(reemplazarMock).not.toHaveBeenCalled();
  });

  test.each([
    ['crear', () => crearCuentaCobroOnline(DATOS), () => api.post],
    ['editar', () => editarCuentaCobroOnline(CUENTA_ID, { titular: 'Nuevo titular' }), () => api.patch],
    ['eliminar', () => eliminarCuentaCobroOnline(CUENTA_ID), () => api.delete],
  ] as const)(
    'RF-06: %s con 2xx pero refresco GET fallido devuelve copiaDesactualizada',
    async (_caso, ejecutar, obtenerMutacion) => {
      obtenerMutacion().mockResolvedValueOnce({ status: 200 });
      api.get.mockRejectedValueOnce(errorTransporte());

      await expect(ejecutar()).resolves.toBe('copiaDesactualizada');
      expect(obtenerMutacion()).toHaveBeenCalledTimes(1);
      expect(api.get).toHaveBeenCalledTimes(1);
      // No se confirma la copia si el refresco no llegó.
      expect(reemplazarMock).not.toHaveBeenCalled();
    },
  );

  test.each([
    [409, 'limiteAlcanzado'],
    [400, 'datosInvalidos'],
    [429, 'limiteSolicitudes'],
    [401, 'sesionNoDisponible'],
  ] as const)('RF-06: POST con %i devuelve %s sin refrescar', async (status, codigo) => {
    api.post.mockRejectedValueOnce(errorHttp(status));

    await expect(crearCuentaCobroOnline(DATOS)).resolves.toBe(codigo);
    expect(api.get).not.toHaveBeenCalled();
    expect(reemplazarMock).not.toHaveBeenCalled();
  });

  test('RF-06: POST con 404 devuelve error (el alta no reporta «inexistente»)', async () => {
    api.post.mockRejectedValueOnce(errorHttp(404));

    await expect(crearCuentaCobroOnline(DATOS)).resolves.toBe('error');
    expect(api.get).not.toHaveBeenCalled();
  });

  test('RF-06: un PATCH sin cambios válidos devuelve datosInvalidos sin llamar HTTP', async () => {
    await expect(editarCuentaCobroOnline(CUENTA_ID, {})).resolves.toBe('datosInvalidos');
    expect(api.patch).not.toHaveBeenCalled();
  });

  test('RF-06: POST con error de transporte consulta (GET) y no repite el alta', async () => {
    api.post.mockRejectedValueOnce(errorTransporte());

    await expect(crearCuentaCobroOnline(DATOS)).resolves.toBe('sinConfirmacion');
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    // El refresco reconcilia la copia con lo que el servidor tenga.
    expect(reemplazarMock).toHaveBeenCalledTimes(1);
  });

  test('RF-06: un GET antiguo (generación desfasada) no sobrescribe uno más nuevo', async () => {
    let resolverViejo!: (valor: unknown) => void;
    let resolverNuevo!: (valor: unknown) => void;
    const viejo = new Promise((resolver) => {
      resolverViejo = resolver;
    });
    const nuevo = new Promise((resolver) => {
      resolverNuevo = resolver;
    });
    api.get.mockReturnValueOnce(viejo).mockReturnValueOnce(nuevo);

    const peticionVieja = listarCuentasCobroOnline();
    const peticionNueva = listarCuentasCobroOnline();

    // La petición nueva responde primero y se aplica.
    resolverNuevo({
      data: {
        cuentas: [{ ...CUENTA_SERVIDOR, id: OTRA_ID, banco: 'Banco Nuevo', numero_cuenta: '000999' }],
      },
    });
    await peticionNueva;

    // La petición vieja llega tarde y se descarta.
    resolverViejo({
      data: {
        cuentas: [{ ...CUENTA_SERVIDOR, banco: 'Banco Viejo', numero_cuenta: '000111' }],
      },
    });
    await peticionVieja;

    expect(reemplazarMock).toHaveBeenCalledTimes(1);
    expect(reemplazarMock).toHaveBeenCalledWith(
      [expect.objectContaining({ id: OTRA_ID, banco: 'Banco Nuevo', numeroCuenta: '000999' })],
      expect.any(String),
    );
    const bancos = reemplazarMock.mock.calls.map((llamada) =>
      (llamada[0] as readonly { banco: string }[]).map((cuenta) => cuenta.banco),
    );
    expect(bancos.flat()).not.toContain('Banco Viejo');
  });

  test('RF-06: el número con ceros se envía y conserva igual', async () => {
    await crearCuentaCobroOnline({
      banco: 'Banco Ejemplo',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '000123',
      titular: 'Persona Ejemplo',
    });

    expect(api.post).toHaveBeenCalledWith(
      BASE,
      expect.objectContaining({ numero_cuenta: '000123' }),
    );
    expect(reemplazarMock).toHaveBeenCalledWith(
      [expect.objectContaining({ numeroCuenta: '000123' })],
      expect.any(String),
    );
  });
});
