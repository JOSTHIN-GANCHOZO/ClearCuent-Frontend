import { act, cleanup, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import type { VentaDetalle } from '@/db/ventas.repository';
import { obtenerVenta } from '@/db/ventas.repository';
import type { DatosPerfilSeguro } from '@/services/sesion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { observarConexion } from '@/services/conexion.service';
import { useComprobanteViewModel } from '@/features/ventas/hooks/useComprobanteViewModel';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('@/db/ventas.repository', () => ({ obtenerVenta: jest.fn() }));
jest.mock('@/services/sesion.service', () => ({ obtenerPerfilSeguro: jest.fn() }));
jest.mock('@/services/conexion.service', () => ({ observarConexion: jest.fn() }));

const obtener = obtenerVenta as jest.MockedFunction<typeof obtenerVenta>;
const perfil = obtenerPerfilSeguro as jest.MockedFunction<typeof obtenerPerfilSeguro>;
const observar = observarConexion as jest.MockedFunction<typeof observarConexion>;
const imprimir = Print.printToFileAsync as jest.MockedFunction<typeof Print.printToFileAsync>;
const capturar = captureRef as jest.MockedFunction<typeof captureRef>;
const disponible = Sharing.isAvailableAsync as jest.MockedFunction<typeof Sharing.isAvailableAsync>;
const compartir = Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>;

const ID = '11111111-1111-4111-8111-111111111111';
const PERFIL: DatosPerfilSeguro = {
  id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Comerciante Sintético',
  negocio: 'Tienda Sintética',
  correo: 'comerciante@example.test',
  rol: 'MERCHANT',
  zonaHoraria: 'America/Guayaquil',
};

const detalle: VentaDetalle = {
  id: ID,
  clienteId: '22222222-2222-4222-8222-222222222222',
  clienteNombre: 'Ana Cliente',
  modalidad: 'contado',
  fecha: '2026-12-04',
  total: 1000,
  estado: 'pagada',
  motivoAnulacion: null,
  revisar: false,
  codigoComprobante: null,
  codigoProvisional: 'P-000007',
  estadoSync: 'sincronizado',
  numeroCuotas: null,
  frecuencia: null,
  items: [{ id: 'i1', concepto: 'Producto', cantidad: 2, precioUnitario: 500 }],
  cuotas: [],
  pagos: [
    { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'efectivo', referencia: null, tipo: 'contado', estadoSync: 'sincronizado' },
  ],
  pagado: 1000,
  saldo: 0,
  motivoSync: null,
};

async function montar() {
  const vista = await renderHook(() => useComprobanteViewModel(ID));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return vista;
}

describe('RF-20 — ViewModel del comprobante (VTA-13)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    obtener.mockResolvedValue(detalle);
    perfil.mockResolvedValue({ tipo: 'perfil', perfil: PERFIL });
    observar.mockReturnValue(() => undefined);
    imprimir.mockResolvedValue({ uri: 'file:///comprobante.pdf', numberOfPages: 1 });
    capturar.mockResolvedValue('file:///comprobante.png');
    disponible.mockResolvedValue(true);
    compartir.mockResolvedValue(undefined);
  });

  afterEach(async () => cleanup());

  test('RF-20 CA1: carga la venta y el perfil para construir el contenido local', async () => {
    const vista = await montar();
    expect(obtener).toHaveBeenCalledWith(ID);
    expect(vista.result.current.cargando).toBe(false);
    expect(vista.result.current.contenido).toEqual(
      expect.objectContaining({
        negocio: 'Tienda Sintética',
        comerciante: 'Comerciante Sintético',
        codigo: 'P-000007',
        esProvisional: true,
        cliente: 'Ana Cliente',
        total: 1000,
      }),
    );
  });

  test('RF-20: venta inexistente marca noEncontrado', async () => {
    obtener.mockResolvedValue(null);
    const vista = await montar();
    expect(vista.result.current.noEncontrado).toBe(true);
    expect(vista.result.current.contenido).toBeNull();
  });

  test('RF-20: error de carga marca errorCarga', async () => {
    obtener.mockRejectedValueOnce(new Error('sqlite'));
    const vista = await montar();
    expect(vista.result.current.errorCarga).toBe(true);
    expect(vista.result.current.cargando).toBe(false);
  });

  test('RF-20 CA3: compartir PDF genera, abre el menú y avisa sin afirmar envío', async () => {
    const vista = await montar();
    await act(async () => {
      await vista.result.current.compartirPdf();
    });

    expect(imprimir).toHaveBeenCalledTimes(1);
    expect(compartir).toHaveBeenCalledWith('file:///comprobante.pdf', expect.objectContaining({ mimeType: 'application/pdf' }));
    expect(vista.result.current.generando).toBeNull();
    expect(vista.result.current.errorGeneracion).toBe(false);
    expect(vista.result.current.aviso).toContain('Se abrió el menú para compartir');
    expect(vista.result.current.aviso).toContain('La app no envía el comprobante por sí misma');
  });

  test('RF-20/RF-42: si compartir no está disponible lo informa y no abre menú', async () => {
    disponible.mockResolvedValue(false);
    const vista = await montar();
    await act(async () => {
      await vista.result.current.compartirPdf();
    });

    expect(compartir).not.toHaveBeenCalled();
    expect(vista.result.current.aviso).toBe('Compartir no está disponible en este dispositivo.');
  });

  test('RF-20: un fallo al generar el PDF muestra error y no afirma envío', async () => {
    imprimir.mockRejectedValueOnce(new Error('print'));
    const vista = await montar();
    await act(async () => {
      await vista.result.current.compartirPdf();
    });

    expect(vista.result.current.errorGeneracion).toBe(true);
    expect(vista.result.current.aviso).toBeNull();
    expect(compartir).not.toHaveBeenCalled();
    expect(vista.result.current.generando).toBeNull();
  });

  test('RF-20: un fallo al compartir se maneja como error de generación', async () => {
    compartir.mockRejectedValueOnce(new Error('share'));
    const vista = await montar();
    await act(async () => {
      await vista.result.current.compartirPdf();
    });

    expect(vista.result.current.errorGeneracion).toBe(true);
    expect(vista.result.current.generando).toBeNull();
  });

  test('RF-20: un doble toque no genera dos veces', async () => {
    const vista = await montar();
    let resolver!: (valor: { uri: string; numberOfPages: number }) => void;
    imprimir.mockReturnValueOnce(
      new Promise((res) => {
        resolver = res;
      }) as never,
    );

    await act(async () => {
      void vista.result.current.compartirPdf();
      void vista.result.current.compartirPdf();
    });
    expect(imprimir).toHaveBeenCalledTimes(1);
    expect(vista.result.current.generando).toBe('pdf');

    await act(async () => {
      resolver({ uri: 'file:///comprobante.pdf', numberOfPages: 1 });
    });
    expect(vista.result.current.generando).toBeNull();
  });

  test('RF-20 CA3: compartir imagen usa view-shot y el mime de imagen', async () => {
    const vista = await montar();
    const ref = { current: null };
    await act(async () => {
      await vista.result.current.compartirImagen(ref as never);
    });

    expect(capturar).toHaveBeenCalledWith(ref, expect.objectContaining({ format: 'png' }));
    expect(compartir).toHaveBeenCalledWith('file:///comprobante.png', expect.objectContaining({ mimeType: 'image/png' }));
    expect(vista.result.current.aviso).toContain('Se abrió el menú para compartir');
  });

  test('RF-50: sin conexión sigue construyendo el comprobante con datos locales', async () => {
    const fetchEspia = jest.fn();
    const globalConFetch = globalThis as { fetch?: unknown };
    const original = globalConFetch.fetch;
    globalConFetch.fetch = fetchEspia;
    try {
      const vista = await montar();
      const aviso = observar.mock.calls[0]![0] as (estado: string) => void;
      await act(() => aviso('desconectado'));

      expect(vista.result.current.online).toBe(false);
      expect(vista.result.current.contenido).not.toBeNull();
      expect(fetchEspia).not.toHaveBeenCalled();
    } finally {
      globalConFetch.fetch = original;
    }
  });
});
