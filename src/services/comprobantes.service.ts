import { captureRef } from 'react-native-view-shot';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import type { CuotaVentaDetalle, VentaDetalle } from '@/db/ventas.repository';
import { ESTADOS_CUOTA } from '@/features/ventas/estadoVenta';
import type { DatosPerfilSeguro } from '@/services/sesion.service';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { colores } from '@/shared/theme/colores';

export const LEYENDA_COMPROBANTE = 'Documento informativo sin validez tributaria';

export type LineaComprobante = {
  concepto: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
};

export type PagoComprobante = {
  etiqueta: string;
  monto: number;
  metodo: string;
  referencia: string | null;
};

export type CuotaComprobante = {
  numero: number;
  fechaVencimiento: string;
  monto: number;
  montoPagado: number;
  estado: CuotaVentaDetalle['estado'];
};

// RF-06 CA2: cuentas de cobro del comerciante incluidas en el comprobante.
export type CuentaComprobante = {
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  titular: string;
};

export type ContenidoComprobante = {
  negocio: string | null;
  comerciante: string | null;
  titulo: string;
  modalidad: 'Al contado' | 'A crédito';
  codigo: string;
  esProvisional: boolean;
  sinCodigo: boolean;
  fecha: string;
  cliente: string;
  items: LineaComprobante[];
  total: number;
  pago: PagoComprobante | null;
  saldo: number | null;
  cuotas: CuotaComprobante[];
  // RF-06 CA2: todas las cuentas de cobro vigentes al generar el documento.
  cuentas: CuentaComprobante[];
  leyenda: string;
};

const METODOS: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
};

// RF-20/RF-16 CA4: el comprobante usa solo datos locales reales de la venta y la cuenta.
export function construirContenidoComprobante(
  venta: VentaDetalle,
  perfil: DatosPerfilSeguro | null,
  cuentas: readonly CuentaComprobante[] = [],
): ContenidoComprobante {
  const esCredito = venta.modalidad === 'credito';
  const codigo = venta.codigoComprobante ?? venta.codigoProvisional ?? 'Sin código';
  const esProvisional = !venta.codigoComprobante && !!venta.codigoProvisional;
  const pagoVenta = venta.pagos.find(
    (pago) => pago.tipo === (esCredito ? 'pago_inicial' : 'contado'),
  );
  const pago: PagoComprobante | null = pagoVenta
    ? {
        etiqueta: esCredito ? 'Pago inicial' : 'Pago al contado',
        monto: pagoVenta.monto,
        metodo: METODOS[pagoVenta.metodoPago] ?? pagoVenta.metodoPago,
        referencia: pagoVenta.metodoPago === 'transferencia' ? pagoVenta.referencia : null,
      }
    : null;

  return {
    negocio: perfil?.negocio ?? null,
    comerciante: perfil?.nombre ?? null,
    titulo: 'Comprobante de venta',
    modalidad: esCredito ? 'A crédito' : 'Al contado',
    codigo,
    esProvisional,
    sinCodigo: codigo === 'Sin código',
    fecha: venta.fecha,
    cliente: venta.clienteNombre ?? 'Sin cliente',
    items: venta.items.map((item) => ({
      concepto: item.concepto,
      cantidad: item.cantidad,
      precioUnitario: item.precioUnitario,
      subtotal: item.cantidad * item.precioUnitario,
    })),
    total: venta.total,
    // RF-26 fuera de alcance: no se listan abonos posteriores, solo contado o pago inicial.
    pago,
    saldo: esCredito ? venta.saldo : null,
    cuotas: esCredito
      ? venta.cuotas.map((cuota) => ({
          numero: cuota.numero,
          fechaVencimiento: cuota.fechaVencimiento,
          monto: cuota.monto,
          montoPagado: cuota.montoPagado,
          estado: cuota.estado,
        }))
      : [],
    // RF-06 CA2/CA3: se listan todas las cuentas actuales en orden. El comprobante
    // se regenera con las cuentas vigentes al generar; conservar el documento ya
    // emitido queda pendiente de decisión/esquema (DERCAS CA3) y no se resuelve aquí.
    cuentas: cuentas.map((cuenta) => ({
      banco: cuenta.banco,
      tipoCuenta: cuenta.tipoCuenta,
      numeroCuenta: cuenta.numeroCuenta,
      titular: cuenta.titular,
    })),
    leyenda: LEYENDA_COMPROBANTE,
  };
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// RF-20 CA3: PDF local sin servicios externos; colores desde la paleta de la app.
export function generarHtmlComprobante(contenido: ContenidoComprobante): string {
  const encabezadoNegocio = [
    contenido.negocio ? escaparHtml(contenido.negocio) : null,
    contenido.comerciante ? escaparHtml(contenido.comerciante) : null,
  ]
    .filter((valor): valor is string => valor !== null)
    .map((valor) => `<p class="negocio">${valor}</p>`)
    .join('');

  const filasItems = contenido.items
    .map(
      (item) => `<tr>
        <td>${escaparHtml(item.concepto)}</td>
        <td class="num">${item.cantidad}</td>
        <td class="num">${formatearDinero(item.precioUnitario)}</td>
        <td class="num">${formatearDinero(item.subtotal)}</td>
      </tr>`,
    )
    .join('');

  const bloquePago = contenido.pago
    ? `<section class="bloque">
        <h2>${escaparHtml(contenido.pago.etiqueta)}</h2>
        <p>Monto: ${formatearDinero(contenido.pago.monto)}</p>
        <p>Método: ${escaparHtml(contenido.pago.metodo)}</p>
        ${contenido.pago.referencia ? `<p>Referencia: ${escaparHtml(contenido.pago.referencia)}</p>` : ''}
      </section>`
    : '';

  const bloqueSaldo =
    contenido.saldo !== null
      ? `<section class="bloque"><h2>Saldo pendiente</h2><p>${formatearDinero(contenido.saldo)}</p></section>`
      : '';

  const bloquesCuotas = contenido.cuotas
    .map(
      (cuota) => `<div class="cuota">
        <div class="cuotaCab"><strong>Cuota ${cuota.numero}</strong><span class="estadoCuota">${ESTADOS_CUOTA[cuota.estado].texto}</span></div>
        <p class="cuotaMeta">Vence ${formatearFechaVisible(cuota.fechaVencimiento)}</p>
        <div class="cuotaMontos">
          <span>Monto ${formatearDinero(cuota.monto)}</span>
          <span>Pagado ${formatearDinero(cuota.montoPagado)}</span>
          <span>Pendiente ${formatearDinero(Math.max(0, cuota.monto - cuota.montoPagado))}</span>
        </div>
      </div>`,
    )
    .join('');

  const bloqueCuotas = contenido.cuotas.length
    ? `<section class="bloque">
        <h2>Cronograma de cuotas</h2>
        ${bloquesCuotas}
      </section>`
    : '';

  // RF-06 CA2/CA3: todas las cuentas de cobro, en orden, con escape de HTML. Cada una se
  // numera («Cuenta N de M») y la sección explica su propósito para que no se confundan
  // con datos de terceros ni se lea como una sola cuenta repetida.
  const cuentas = contenido.cuentas ?? [];
  const bloqueCuentas = cuentas.length
    ? `<section class="bloque bloqueCuentas">
        <h2>Datos para pagos</h2>
        <p class="notaBloque">Cuentas del comerciante para realizar el pago. Puedes transferir a cualquiera de ellas.</p>
        ${cuentas
          .map(
            (cuenta, indice) => `<div class="cuentaPago">
          <p class="cuentaTitulo">Cuenta ${indice + 1} de ${cuentas.length}</p>
          <p><strong>${escaparHtml(cuenta.banco)}</strong> · ${escaparHtml(cuenta.tipoCuenta)}</p>
          <p>Número: ${escaparHtml(cuenta.numeroCuenta)}</p>
          <p>Titular: ${escaparHtml(cuenta.titular)}</p>
        </div>`,
          )
          .join('')}
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; font-family: -apple-system, Roboto, Arial, sans-serif; color: ${colores.textoPrincipal}; background: ${colores.superficie}; }
  .doc { max-width: 640px; margin: 0 auto; }
  h1 { color: ${colores.verdeProfundo}; font-size: 24px; margin: 4px 0 2px; }
  h2 { color: ${colores.verdeProfundo}; font-size: 15px; margin: 0 0 6px; page-break-after: avoid; }
  .negocio { color: ${colores.verdeProfundo}; font-size: 18px; font-weight: 700; margin: 0; }
  .modalidad { color: ${colores.primario}; font-weight: 700; margin: 0; }
  .meta { margin: 16px 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .meta div { border: 1px solid ${colores.borde}; border-radius: 8px; padding: 8px; }
  .meta span { display: block; color: ${colores.textoSecundario}; font-size: 11px; font-weight: 700; }
  .meta strong { color: ${colores.textoPrincipal}; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; color: ${colores.textoSecundario}; border-bottom: 2px solid ${colores.borde}; padding: 6px; }
  td { border-bottom: 1px solid ${colores.borde}; padding: 6px; }
  .num { text-align: right; }
  .total { margin-top: 12px; text-align: right; font-size: 18px; font-weight: 800; color: ${colores.verdeProfundo}; }
  .bloque { margin-top: 18px; }
  .notaBloque { color: ${colores.textoSecundario}; font-size: 11px; margin: 0 0 6px; }
  .bloqueCuentas { page-break-inside: avoid; }
  .cuentaTitulo { color: ${colores.textoSecundario}; font-size: 11px; font-weight: 700; margin: 0 0 2px; text-transform: uppercase; }
  .cuota { border: 1px solid ${colores.borde}; border-radius: 8px; padding: 8px 10px; margin-top: 8px; page-break-inside: avoid; }
  .cuotaCab { display: flex; justify-content: space-between; font-size: 13px; }
  .cuotaMeta { color: ${colores.textoSecundario}; font-size: 11px; margin: 2px 0 4px; }
  .cuotaMontos { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: ${colores.textoPrincipal}; }
  .estadoCuota { color: ${colores.textoSecundario}; font-weight: 700; }
  .cuentaPago { border: 1px solid ${colores.borde}; border-radius: 8px; padding: 8px 10px; margin-top: 8px; page-break-inside: avoid; }
  .cuentaPago p { margin: 2px 0; font-size: 12px; }
  .provisional { color: ${colores.advertencia}; font-size: 11px; font-weight: 700; }
  .leyenda { margin-top: 28px; border-top: 1px solid ${colores.borde}; padding-top: 10px; color: ${colores.textoSecundario}; font-size: 11px; page-break-before: avoid; }
</style>
</head>
<body>
  <div class="doc">
    <header>
      ${encabezadoNegocio}
      <h1>${escaparHtml(contenido.titulo)}</h1>
      <p class="modalidad">${escaparHtml(contenido.modalidad)}</p>
    </header>
    <section class="meta">
      <div><span>Código</span><strong>${escaparHtml(contenido.codigo)}</strong>${
        contenido.esProvisional ? ' <span class="provisional">(provisional)</span>' : ''
      }</div>
      <div><span>Fecha</span><strong>${formatearFechaVisible(contenido.fecha)}</strong></div>
      <div><span>Cliente</span><strong>${escaparHtml(contenido.cliente)}</strong></div>
      <div><span>Modalidad</span><strong>${escaparHtml(contenido.modalidad)}</strong></div>
    </section>
    <table>
      <thead><tr><th>Descripción</th><th class="num">Cantidad</th><th class="num">Precio unitario</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${filasItems}</tbody>
    </table>
    <p class="total">Total: ${formatearDinero(contenido.total)}</p>
    ${bloquePago}
    ${bloqueSaldo}
    ${bloqueCuotas}
    ${bloqueCuentas}
    <p class="leyenda">${escaparHtml(contenido.leyenda)}</p>
  </div>
</body>
</html>`;
}

export async function generarPdfComprobante(contenido: ContenidoComprobante): Promise<string> {
  const { uri } = await Print.printToFileAsync({ html: generarHtmlComprobante(contenido) });
  return uri;
}

// RF-20 CA3: la captura usa la vista previa ya renderizada con datos reales.
export type RefComprobante = Parameters<typeof captureRef>[0];

export async function generarImagenComprobante(ref: RefComprobante): Promise<string> {
  return captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
}

// RF-20/RF-42: menú nativo de compartir; la app no envía por sí misma ni confirma entrega.
export async function compartirComprobante(
  uri: string,
  tipo: 'pdf' | 'imagen',
): Promise<'compartido' | 'noDisponible'> {
  if (!(await Sharing.isAvailableAsync())) return 'noDisponible';
  await Sharing.shareAsync(uri, {
    dialogTitle: 'Compartir comprobante',
    mimeType: tipo === 'pdf' ? 'application/pdf' : 'image/png',
    UTI: tipo === 'pdf' ? 'com.adobe.pdf' : 'public.png',
  });
  return 'compartido';
}
