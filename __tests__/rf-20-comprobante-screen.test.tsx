import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { router } from 'expo-router';

import type { ContenidoComprobante } from '@/services/comprobantes.service';
import { ComprobanteVentaScreen } from '@/features/ventas/components/ComprobanteVentaScreen';
import { useComprobanteViewModel } from '@/features/ventas/hooks/useComprobanteViewModel';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/features/ventas/hooks/useComprobanteViewModel', () => ({
  useComprobanteViewModel: jest.fn(),
}));

const usarVm = useComprobanteViewModel as jest.MockedFunction<typeof useComprobanteViewModel>;
const back = router.back as jest.MockedFunction<typeof router.back>;
const ID = '11111111-1111-4111-8111-111111111111';
const LEYENDA = 'Documento informativo sin validez tributaria';

const CONTADO: ContenidoComprobante = {
  negocio: 'Tienda Sintética',
  comerciante: 'Comerciante Sintético',
  titulo: 'Comprobante de venta',
  modalidad: 'Al contado',
  codigo: '000123',
  esProvisional: false,
  sinCodigo: false,
  fecha: '2026-12-04',
  cliente: 'Ana Cliente',
  items: [{ concepto: 'Producto', cantidad: 2, precioUnitario: 500, subtotal: 1000 }],
  total: 1000,
  pago: { etiqueta: 'Pago al contado', monto: 1000, metodo: 'Transferencia', referencia: 'REF-1' },
  saldo: null,
  cuotas: [],
  cuentas: [],
  leyenda: LEYENDA,
};

const CREDITO: ContenidoComprobante = {
  ...CONTADO,
  modalidad: 'A crédito',
  codigo: 'P-000007',
  esProvisional: true,
  total: 5000,
  pago: { etiqueta: 'Pago inicial', monto: 1000, metodo: 'Efectivo', referencia: null },
  saldo: 4000,
  cuotas: [
    { numero: 1, fechaVencimiento: '2026-12-10', monto: 2500, montoPagado: 2500, estado: 'pagada' },
    { numero: 2, fechaVencimiento: '2027-01-10', monto: 2500, montoPagado: 0, estado: 'pendiente' },
  ],
};

const vm = (cambios: Record<string, unknown> = {}) =>
  ({
    contenido: null,
    cargando: false,
    errorCarga: false,
    noEncontrado: false,
    generando: null,
    errorGeneracion: false,
    aviso: null,
    online: true,
    cargar: jest.fn(),
    compartirPdf: jest.fn(),
    compartirImagen: jest.fn(),
    ...cambios,
  }) as unknown as ReturnType<typeof useComprobanteViewModel>;

describe('RF-20 — pantalla de comprobante (VTA-13)', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  test('RF-20: muestra la preparación mientras carga', async () => {
    usarVm.mockReturnValue(vm({ cargando: true }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.getByText('Preparando comprobante')).toBeOnTheScreen();
  });

  test('RF-20: error de carga muestra reintentar', async () => {
    const estado = vm({ errorCarga: true });
    usarVm.mockReturnValue(estado);
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    expect(vista.getByText('No pudimos cargar el comprobante.')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Reintentar' }));
    });
    expect(estado.cargar).toHaveBeenCalledTimes(1);
  });

  test('RF-20: venta inexistente muestra su vacío y vuelve', async () => {
    usarVm.mockReturnValue(vm({ noEncontrado: true }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    expect(vista.getByText('No encontramos esta venta')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(vista.getByText('Volver'));
    });
    expect(back).toHaveBeenCalledTimes(1);
  });

  test('RF-20 CA1/CA5: vista previa de contado con datos, pago y leyenda', async () => {
    usarVm.mockReturnValue(vm({ contenido: CONTADO }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    expect(vista.getByRole('header', { name: 'Comprobante' })).toBeOnTheScreen();
    expect(vista.getByText('Tienda Sintética')).toBeOnTheScreen();
    expect(vista.getByText('Comerciante Sintético')).toBeOnTheScreen();
    expect(vista.getByText('Comprobante de venta')).toBeOnTheScreen();
    expect(vista.getAllByText('Al contado').length).toBeGreaterThan(0);
    expect(vista.getByText('000123')).toBeOnTheScreen();
    expect(vista.getByText('04/12/2026')).toBeOnTheScreen();
    expect(vista.getByText('Ana Cliente')).toBeOnTheScreen();
    expect(vista.getByText('Producto')).toBeOnTheScreen();
    expect(vista.getByText('Total de la venta')).toBeOnTheScreen();
    expect(vista.getAllByText('$10,00').length).toBeGreaterThan(0);
    expect(vista.getByText('Pago al contado')).toBeOnTheScreen();
    expect(vista.getByText('Monto: $10,00')).toBeOnTheScreen();
    expect(vista.getByText('Método: Transferencia')).toBeOnTheScreen();
    expect(vista.getByText('Referencia: REF-1')).toBeOnTheScreen();
    expect(vista.getByText(LEYENDA)).toBeOnTheScreen();

    expect(vista.queryByText('Saldo pendiente')).toBeNull();
    expect(vista.queryByText('Cronograma de cuotas')).toBeNull();
  });

  test('RF-20 CA2/CA5: vista previa de crédito con saldo, cuotas y marca provisional', async () => {
    usarVm.mockReturnValue(vm({ contenido: CREDITO }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    expect(vista.getAllByText('A crédito').length).toBeGreaterThan(0);
    expect(vista.getByText(/P-000007/)).toBeOnTheScreen();
    expect(vista.getByText(/provisional/)).toBeOnTheScreen();
    expect(vista.getByText('Pago inicial')).toBeOnTheScreen();
    expect(vista.getByText('Saldo pendiente')).toBeOnTheScreen();
    expect(vista.getByText('Cronograma de cuotas')).toBeOnTheScreen();
    expect(vista.getByText('10/12/2026')).toBeOnTheScreen();
    expect(vista.getByText('10/01/2027')).toBeOnTheScreen();
    expect(vista.getByText('Pagada')).toBeOnTheScreen();
    expect(vista.getByText('Pendiente')).toBeOnTheScreen();
  });

  test('RF-53: sin código muestra «Sin código»', async () => {
    usarVm.mockReturnValue(
      vm({ contenido: { ...CONTADO, codigo: 'Sin código', esProvisional: false, sinCodigo: true } }),
    );
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.getByText('Sin código')).toBeOnTheScreen();
    expect(vista.queryByText(/provisional/)).toBeNull();
  });

  test('RF-20 CA3: los botones generan PDF e imagen', async () => {
    const estado = vm({ contenido: CONTADO });
    usarVm.mockReturnValue(estado);
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Generar PDF y compartir' }));
    });
    expect(estado.compartirPdf).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Generar imagen y compartir' }));
    });
    expect(estado.compartirImagen).toHaveBeenCalledTimes(1);
  });

  test.each(['pdf', 'imagen'] as const)(
    'RF-20: durante la generación (%s) los botones se deshabilitan',
    async (tipo) => {
      usarVm.mockReturnValue(vm({ contenido: CONTADO, generando: tipo }));
      const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);

      const etiqueta = tipo === 'pdf' ? 'Generando PDF…' : 'Generando imagen…';
      const etiquetaPdf = tipo === 'pdf' ? 'Generando PDF…' : 'Generar PDF y compartir';
      const etiquetaImagen = tipo === 'imagen' ? 'Generando imagen…' : 'Generar imagen y compartir';
      expect(vista.getByText(etiqueta)).toBeOnTheScreen();
      expect(vista.getByRole('button', { name: etiquetaPdf })).toBeDisabled();
      expect(vista.getByRole('button', { name: etiquetaImagen })).toBeDisabled();
    },
  );

  test('RF-20: un error de generación se muestra sin afirmar envío', async () => {
    usarVm.mockReturnValue(vm({ contenido: CONTADO, errorGeneracion: true }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.getByText('No pudimos generar el comprobante.')).toBeOnTheScreen();
  });

  test('RF-20/RF-42: muestra el aviso del menú de compartir', async () => {
    usarVm.mockReturnValue(vm({ contenido: CONTADO, aviso: 'Se abrió el menú para compartir.' }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.getByText('Se abrió el menú para compartir.')).toBeOnTheScreen();
  });

  test('RF-50/RF-53: offline con código provisional muestra el aviso', async () => {
    usarVm.mockReturnValue(vm({ contenido: CREDITO, online: false }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.getByText('Sin conexión · código provisional')).toBeOnTheScreen();
  });

  test('RF-20: el comprobante no incluye fotos ni adjuntos', async () => {
    usarVm.mockReturnValue(vm({ contenido: CONTADO }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    expect(vista.queryByText(/foto/i)).toBeNull();
    expect(vista.queryByLabelText(/foto/i)).toBeNull();
    expect(vista.queryByText(/adjunt/i)).toBeNull();
  });

  test('RF-20: volver al detalle usa el historial', async () => {
    usarVm.mockReturnValue(vm({ contenido: CONTADO }));
    const vista = await render(<ComprobanteVentaScreen ventaId={ID} />);
    await act(async () => {
      fireEvent.press(vista.getByRole('button', { name: 'Volver al detalle' }));
    });
    expect(back).toHaveBeenCalledTimes(1);
  });
});
