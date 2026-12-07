import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import type { VentaDetalle } from '@/db/ventas.repository';
import type { DatosPerfilSeguro } from '@/services/sesion.service';
import {
  compartirComprobante,
  construirContenidoComprobante,
  generarHtmlComprobante,
  generarImagenComprobante,
  generarPdfComprobante,
  LEYENDA_COMPROBANTE,
} from '@/services/comprobantes.service';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

const imprimir = Print.printToFileAsync as jest.MockedFunction<typeof Print.printToFileAsync>;
const capturar = captureRef as jest.MockedFunction<typeof captureRef>;
const disponible = Sharing.isAvailableAsync as jest.MockedFunction<typeof Sharing.isAvailableAsync>;
const compartir = Sharing.shareAsync as jest.MockedFunction<typeof Sharing.shareAsync>;

const PERFIL: DatosPerfilSeguro = {
  id: '70d81b48-f0dc-4fee-8a3b-700a6a32cb32',
  nombre: 'Comerciante Sintético',
  negocio: 'Tienda Sintética',
  correo: 'comerciante@example.test',
  rol: 'MERCHANT',
  zonaHoraria: 'America/Guayaquil',
};

const detalle = (cambios: Partial<VentaDetalle> = {}): VentaDetalle => ({
  id: '11111111-1111-4111-8111-111111111111',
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
    { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'transferencia', referencia: 'REF-1', tipo: 'contado', estadoSync: 'sincronizado' },
  ],
  pagado: 1000,
  saldo: 0,
  motivoSync: null,
  ...cambios,
});

const CREDITO: VentaDetalle = detalle({
  modalidad: 'credito',
  estado: 'abonada',
  total: 5000,
  codigoComprobante: null,
  codigoProvisional: 'P-000007',
  numeroCuotas: 2,
  frecuencia: 'mensual',
  items: [{ id: 'i1', concepto: 'Producto', cantidad: 1, precioUnitario: 5000 }],
  cuotas: [
    { id: 'q1', numero: 1, fechaVencimiento: '2026-12-10', monto: 2500, montoPagado: 2500, estado: 'pagada' },
    { id: 'q2', numero: 2, fechaVencimiento: '2027-01-10', monto: 2500, montoPagado: 0, estado: 'pendiente' },
  ],
  pagos: [
    { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'efectivo', referencia: null, tipo: 'pago_inicial', estadoSync: 'sincronizado' },
  ],
  pagado: 1000,
  saldo: 4000,
});

describe('RF-20 — construcción del comprobante (VTA-13)', () => {
  test('RF-20 CA1/CA5: contado incluye negocio, ítems, total y pago con método/referencia', () => {
    const contenido = construirContenidoComprobante(detalle(), PERFIL);

    expect(contenido.negocio).toBe('Tienda Sintética');
    expect(contenido.comerciante).toBe('Comerciante Sintético');
    expect(contenido.titulo).toBe('Comprobante de venta');
    expect(contenido.modalidad).toBe('Al contado');
    expect(contenido.codigo).toBe('000123');
    expect(contenido.esProvisional).toBe(false);
    expect(contenido.sinCodigo).toBe(false);
    expect(contenido.cliente).toBe('Ana Cliente');
    expect(contenido.items).toEqual([
      { concepto: 'Producto', cantidad: 2, precioUnitario: 500, subtotal: 1000 },
    ]);
    expect(contenido.total).toBe(1000);
    expect(contenido.pago).toEqual({
      etiqueta: 'Pago al contado',
      monto: 1000,
      metodo: 'Transferencia',
      referencia: 'REF-1',
    });
    expect(contenido.saldo).toBeNull();
    expect(contenido.cuotas).toEqual([]);
    expect(contenido.leyenda).toBe(LEYENDA_COMPROBANTE);
  });

  test('RF-20 CA2/CA5: crédito incluye pago inicial, saldo y cronograma de cuotas', () => {
    const contenido = construirContenidoComprobante(CREDITO, PERFIL);

    expect(contenido.modalidad).toBe('A crédito');
    expect(contenido.pago).toEqual({
      etiqueta: 'Pago inicial',
      monto: 1000,
      metodo: 'Efectivo',
      referencia: null,
    });
    expect(contenido.saldo).toBe(4000);
    expect(contenido.cuotas).toEqual([
      { numero: 1, fechaVencimiento: '2026-12-10', monto: 2500, montoPagado: 2500, estado: 'pagada' },
      { numero: 2, fechaVencimiento: '2027-01-10', monto: 2500, montoPagado: 0, estado: 'pendiente' },
    ]);
  });

  test('RF-20 CA2: cliente ausente muestra «Sin cliente» y perfil nulo no inventa negocio', () => {
    const contenido = construirContenidoComprobante(detalle({ clienteNombre: null }), null);
    expect(contenido.cliente).toBe('Sin cliente');
    expect(contenido.negocio).toBeNull();
    expect(contenido.comerciante).toBeNull();
  });

  test.each([
    ['definitivo', '000123', 'P-000007', '000123', false, false],
    ['provisional', null, 'P-000007', 'P-000007', true, false],
    ['sin código', null, null, 'Sin código', false, true],
  ] as const)(
    'RF-53/RF-20 CA2: código %s',
    (_caso, definitivo, provisional, esperado, esProvisional, sinCodigo) => {
      const contenido = construirContenidoComprobante(
        detalle({ codigoComprobante: definitivo, codigoProvisional: provisional }),
        PERFIL,
      );
      expect(contenido.codigo).toBe(esperado);
      expect(contenido.esProvisional).toBe(esProvisional);
      expect(contenido.sinCodigo).toBe(sinCodigo);
    },
  );

  test('RF-20 CA2: nunca inventa un código definitivo si solo hay provisional', () => {
    const contenido = construirContenidoComprobante(
      detalle({ codigoComprobante: null, codigoProvisional: 'P-000009' }),
      PERFIL,
    );
    expect(contenido.codigo).toBe('P-000009');
    expect(contenido.codigo).not.toMatch(/^\d{6}$/);
  });

  test('RF-26: no lista abonos posteriores; solo el pago de contado o el pago inicial', () => {
    const contado = construirContenidoComprobante(
      detalle({
        pagos: [
          { id: 'p1', monto: 1000, fecha: '2026-12-04', metodoPago: 'efectivo', referencia: null, tipo: 'contado', estadoSync: 'sincronizado' },
          { id: 'p2', monto: 100, fecha: '2026-12-10', metodoPago: 'efectivo', referencia: null, tipo: 'abono', estadoSync: 'sincronizado' },
        ],
      }),
      PERFIL,
    );
    expect(contado.pago).toEqual(expect.objectContaining({ etiqueta: 'Pago al contado', monto: 1000 }));
    expect(JSON.stringify(contado)).not.toContain('"abono"');

    const credito = construirContenidoComprobante(
      detalle({
        ...CREDITO,
        pagos: [
          ...CREDITO.pagos,
          { id: 'p2', monto: 100, fecha: '2026-12-10', metodoPago: 'efectivo', referencia: null, tipo: 'abono', estadoSync: 'sincronizado' },
        ],
      }),
      PERFIL,
    );
    expect(credito.pago).toEqual(expect.objectContaining({ etiqueta: 'Pago inicial', monto: 1000 }));
    expect(JSON.stringify(credito)).not.toContain('"abono"');
  });

  test('RF-20: una venta sin pagos no inventa bloque de pago', () => {
    const contenido = construirContenidoComprobante(detalle({ pagos: [] }), PERFIL);
    expect(contenido.pago).toBeNull();
  });
});

describe('RF-20 CA1-CA5 — HTML del comprobante', () => {
  test('RF-20 CA1/CA5: contado incluye negocio, ítems, total, pago y leyenda', () => {
    const html = generarHtmlComprobante(construirContenidoComprobante(detalle(), PERFIL));

    expect(html).toContain('Tienda Sintética');
    expect(html).toContain('Comerciante Sintético');
    expect(html).toContain('Comprobante de venta');
    expect(html).toContain('Al contado');
    expect(html).toContain('000123');
    expect(html).toContain('04/12/2026');
    expect(html).toContain('Ana Cliente');
    expect(html).toContain('Producto');
    expect(html).toContain('Total: $10,00');
    expect(html).toContain('Pago al contado');
    expect(html).toContain('Método: Transferencia');
    expect(html).toContain('Referencia: REF-1');
    expect(html).toContain(LEYENDA_COMPROBANTE);
    expect(html).not.toContain('Saldo pendiente');
    expect(html).not.toContain('Cronograma de cuotas');
  });

  test('RF-20 CA2/CA5: crédito incluye saldo, cronograma y estados', () => {
    const html = generarHtmlComprobante(construirContenidoComprobante(CREDITO, PERFIL));

    expect(html).toContain('A crédito');
    expect(html).toContain('Pago inicial');
    expect(html).toContain('Saldo pendiente');
    expect(html).toContain('$40,00');
    expect(html).toContain('Cronograma de cuotas');
    expect(html).toContain('10/12/2026');
    expect(html).toContain('10/01/2027');
    expect(html).toContain('Pagada');
    expect(html).toContain('Pendiente');
    expect(html).toContain(LEYENDA_COMPROBANTE);
  });

  test('RF-53: marca el código provisional y no la definitiva', () => {
    const provisional = generarHtmlComprobante(construirContenidoComprobante(CREDITO, PERFIL));
    expect(provisional).toContain('P-000007');
    expect(provisional).toContain('(provisional)');

    const definitivo = generarHtmlComprobante(construirContenidoComprobante(detalle(), PERFIL));
    expect(definitivo).not.toContain('(provisional)');
  });

  test('RF-20: «Sin código» cuando no hay códigos', () => {
    const html = generarHtmlComprobante(
      construirContenidoComprobante(detalle({ codigoComprobante: null, codigoProvisional: null }), PERFIL),
    );
    expect(html).toContain('Sin código');
  });

  test('RF-20: escapa HTML de datos no confiables', () => {
    const html = generarHtmlComprobante(
      construirContenidoComprobante(
        detalle({ clienteNombre: '<script>alert(1)</script>' }),
        { ...PERFIL, negocio: 'Tienda & Cía <X>' },
      ),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Tienda &amp; Cía &lt;X&gt;');
  });
});

describe('RF-20 CA3 — generación y compartición', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('RF-20 CA3: genera el PDF local con expo-print y devuelve la uri', async () => {
    imprimir.mockResolvedValue({ uri: 'file:///comprobante.pdf', numberOfPages: 1 });
    const contenido = construirContenidoComprobante(detalle(), PERFIL);

    const uri = await generarPdfComprobante(contenido);

    expect(uri).toBe('file:///comprobante.pdf');
    expect(imprimir).toHaveBeenCalledTimes(1);
    const argumento = imprimir.mock.calls[0]![0] as { html: string };
    expect(argumento.html).toContain('Comprobante de venta');
    expect(argumento.html).toContain(LEYENDA_COMPROBANTE);
  });

  test('RF-20 CA3: genera la imagen con view-shot desde la vista previa', async () => {
    capturar.mockResolvedValue('file:///comprobante.png');
    const ref = { current: null };

    const uri = await generarImagenComprobante(ref as never);

    expect(uri).toBe('file:///comprobante.png');
    expect(capturar).toHaveBeenCalledWith(ref, { format: 'png', quality: 1, result: 'tmpfile' });
  });

  test('RF-20 CA3: PDF disponible abre el menú nativo con el mime correcto', async () => {
    disponible.mockResolvedValue(true);
    compartir.mockResolvedValue(undefined);

    await expect(compartirComprobante('file:///c.pdf', 'pdf')).resolves.toBe('compartido');
    expect(compartir).toHaveBeenCalledWith('file:///c.pdf', {
      dialogTitle: 'Compartir comprobante',
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
    });
  });

  test('RF-20 CA3: imagen disponible usa el mime de imagen', async () => {
    disponible.mockResolvedValue(true);
    compartir.mockResolvedValue(undefined);

    await expect(compartirComprobante('file:///c.png', 'imagen')).resolves.toBe('compartido');
    expect(compartir).toHaveBeenCalledWith(
      'file:///c.png',
      expect.objectContaining({ mimeType: 'image/png', UTI: 'public.png' }),
    );
  });

  test('RF-20/RF-42: compartir no disponible no abre menú ni afirma envío', async () => {
    disponible.mockResolvedValue(false);

    await expect(compartirComprobante('file:///c.pdf', 'pdf')).resolves.toBe('noDisponible');
    expect(compartir).not.toHaveBeenCalled();
  });

  test('RF-20: un fallo de expo-print se propaga para que la pantalla lo muestre', async () => {
    imprimir.mockRejectedValueOnce(new Error('print'));
    await expect(generarPdfComprobante(construirContenidoComprobante(detalle(), PERFIL))).rejects.toThrow('print');
  });
});
