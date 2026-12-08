import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { CuentaCobroLocal } from '@/db/cuentasCobro.repository';
import { listarCuentasCobroLocal } from '@/db/cuentasCobro.repository';
import { obtenerVenta, type VentaDetalle } from '@/db/ventas.repository';
import { observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro, type DatosPerfilSeguro } from '@/services/sesion.service';
import {
  construirContenidoComprobante,
  generarHtmlComprobante,
  type CuentaComprobante,
} from '@/services/comprobantes.service';
import { useComprobanteViewModel } from '@/features/ventas/hooks/useComprobanteViewModel';
import { ComprobanteVentaScreen } from '@/features/ventas/components/ComprobanteVentaScreen';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    SafeAreaView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});
jest.mock('@/db/cuentasCobro.repository', () => ({ listarCuentasCobroLocal: jest.fn() }));
jest.mock('@/db/ventas.repository', () => ({ obtenerVenta: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({ observarConexion: jest.fn() }));

const listarCuentasMock = listarCuentasCobroLocal as jest.MockedFunction<
  typeof listarCuentasCobroLocal
>;
const obtenerVentaMock = obtenerVenta as jest.MockedFunction<typeof obtenerVenta>;
const perfilMock = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const observarMock = observarConexion as jest.MockedFunction<typeof observarConexion>;

const ID = '11111111-1111-4111-8111-111111111111';
const PERFIL: DatosPerfilSeguro = {
  id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Comerciante Sintético',
  negocio: 'Tienda Sintética',
  correo: 'comerciante@example.test',
  rol: 'MERCHANT',
  zonaHoraria: 'America/Guayaquil',
};

const VENTA: VentaDetalle = {
  id: ID,
  clienteId: '22222222-2222-4222-8222-222222222222',
  clienteNombre: 'Ana Cliente',
  modalidad: 'contado',
  fecha: '2026-12-04',
  total: 1000,
  estado: 'pagada',
  motivoAnulacion: null,
  revisar: false,
  codigoComprobante: '000123',
  codigoProvisional: null,
  estadoSync: 'sincronizado',
  numeroCuotas: null,
  frecuencia: null,
  items: [{ id: 'i1', concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  cuotas: [],
  pagos: [
    {
      id: 'p1',
      monto: 1000,
      fecha: '2026-12-04',
      metodoPago: 'efectivo',
      referencia: null,
      tipo: 'contado',
      estadoSync: 'sincronizado',
    },
  ],
  pagado: 1000,
  saldo: 0,
  motivoSync: null,
};

const CUENTAS: CuentaComprobante[] = [
  {
    banco: 'Banco Uno & Cía',
    tipoCuenta: 'Ahorros <X>',
    numeroCuenta: '000123',
    titular: 'Titular "Uno"',
  },
  {
    banco: 'Banco Dos',
    tipoCuenta: 'Corriente',
    numeroCuenta: '000456',
    titular: 'Titular Dos',
  },
];

const LOCAL: CuentaCobroLocal[] = CUENTAS.map((cuenta, indice) => ({
  id: `43210000-0000-4000-8000-00000000000${indice + 1}`,
  posicion: indice + 1,
  banco: cuenta.banco,
  tipoCuenta: cuenta.tipoCuenta,
  numeroCuenta: cuenta.numeroCuenta,
  titular: cuenta.titular,
  actualizadoEn: '2026-12-07T00:00:00.000Z',
}));

async function montarVm() {
  const vista = await renderHook(() => useComprobanteViewModel(ID));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return vista;
}

describe('RF-06 CA2 — cuentas de cobro en el comprobante', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listarCuentasMock.mockResolvedValue(LOCAL);
    obtenerVentaMock.mockResolvedValue(VENTA);
    perfilMock.mockResolvedValue({ tipo: 'perfil', perfil: PERFIL });
    observarMock.mockReturnValue(() => undefined);
  });

  afterEach(async () => cleanup());

  test('RF-06 CA2: construye el contenido con todas las cuentas en orden', () => {
    const contenido = construirContenidoComprobante(VENTA, PERFIL, CUENTAS);

    expect(contenido.cuentas).toEqual(CUENTAS);
    expect(contenido.cuentas?.map((cuenta) => cuenta.banco)).toEqual([
      'Banco Uno & Cía',
      'Banco Dos',
    ]);
  });

  test('RF-06 CA2: el HTML incluye todas las cuentas con escape de & < > "', () => {
    const html = generarHtmlComprobante(construirContenidoComprobante(VENTA, PERFIL, CUENTAS));

    expect(html).toContain('Datos para pagos');
    expect(html).toContain('Banco Uno &amp; Cía');
    expect(html).toContain('Ahorros &lt;X&gt;');
    expect(html).toContain('Número: 000123');
    expect(html).toContain('Titular: Titular &quot;Uno&quot;');
    expect(html).toContain('Banco Dos');
    expect(html).not.toContain('<X>');
    expect(html.indexOf('Banco Uno') < html.indexOf('Banco Dos')).toBe(true);
  });

  test('RF-06 CA2/CA3: el HTML numera las cuentas y explica su propósito', () => {
    const html = generarHtmlComprobante(construirContenidoComprobante(VENTA, PERFIL, CUENTAS));

    expect(html).toContain('Cuentas del comerciante para realizar el pago');
    expect(html).toContain('Cuenta 1 de 2');
    expect(html).toContain('Cuenta 2 de 2');
    // La numeración respeta el orden de las cuentas registradas.
    expect(html.indexOf('Cuenta 1 de 2') < html.indexOf('Cuenta 2 de 2')).toBe(true);
  });

  test('RF-06 CA2: sin cuentas no genera la sección «Datos para pagos»', () => {
    const html = generarHtmlComprobante(construirContenidoComprobante(VENTA, PERFIL, []));
    expect(html).not.toContain('Datos para pagos');

    const porDefecto = generarHtmlComprobante(construirContenidoComprobante(VENTA, PERFIL));
    expect(porDefecto).not.toContain('Datos para pagos');
  });

  test('RF-06 CA2: el ViewModel lee la copia local sin hacer HTTP', async () => {
    const fetchEspia = jest.fn();
    const globalConFetch = globalThis as { fetch?: unknown };
    const original = globalConFetch.fetch;
    globalConFetch.fetch = fetchEspia;
    try {
      const vista = await montarVm();

      expect(listarCuentasMock).toHaveBeenCalledTimes(1);
      expect(vista.result.current.contenido?.cuentas).toEqual(CUENTAS);
      expect(fetchEspia).not.toHaveBeenCalled();
    } finally {
      globalConFetch.fetch = original;
    }
  });

  test('RF-06 CA2: si falla la lectura local genera el comprobante sin cuentas', async () => {
    listarCuentasMock.mockRejectedValueOnce(new Error('sqlite'));

    const vista = await montarVm();

    expect(vista.result.current.contenido).not.toBeNull();
    expect(vista.result.current.contenido?.cuentas).toEqual([]);
    expect(vista.result.current.errorCarga).toBe(false);
  });

  test('RF-06 CA2: la vista previa muestra el bloque con las cuentas', async () => {
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    await waitFor(() => expect(vista.getByText('Datos para pagos')).toBeOnTheScreen());
    expect(vista.getByText('Banco Uno & Cía · Ahorros <X>')).toBeOnTheScreen();
    expect(vista.getByText('Número: 000123')).toBeOnTheScreen();
    expect(vista.getByText('Titular: Titular "Uno"')).toBeOnTheScreen();
    expect(vista.getByText('Banco Dos · Corriente')).toBeOnTheScreen();
    expect(vista.getByText('Cuenta 1 de 2')).toBeOnTheScreen();
    expect(vista.getByText('Cuenta 2 de 2')).toBeOnTheScreen();
  });
});
