import type { CuotaVentaDetalle, VentaLista } from '@/db/ventas.repository';
import { colores } from '@/shared/theme/colores';

// RF-19 CA1/CA4: etiquetas y colores semánticos del estado de venta (compartidos por lista y detalle).
export const ESTADOS_VENTA: Record<
  VentaLista['estado'],
  { texto: string; textoColor: string; fondo: string }
> = {
  pagada: { texto: 'Pagada', textoColor: colores.exito, fondo: colores.exitoFondo },
  abonada: { texto: 'Abonada', textoColor: colores.informacion, fondo: colores.informacionFondo },
  pendiente: { texto: 'Pendiente', textoColor: colores.advertencia, fondo: colores.advertenciaFondo },
  vencida: { texto: 'Vencida', textoColor: colores.error, fondo: colores.errorFondo },
  anulada: {
    texto: 'Anulada',
    textoColor: colores.textoSecundario,
    fondo: colores.superficieSecundaria,
  },
};

// RF-50: texto del estado de sincronización local.
export const TEXTO_SYNC: Record<VentaLista['estadoSync'], string> = {
  pendiente: 'Pendiente de sincronizar',
  sincronizado: 'Sincronizado',
  error: 'No se pudo sincronizar',
};

export const TIPOS_PAGO: Record<'contado' | 'pago_inicial' | 'abono', string> = {
  contado: 'Pago al contado',
  pago_inicial: 'Pago inicial',
  abono: 'Abono',
};

export const ESTADOS_CUOTA: Record<
  CuotaVentaDetalle['estado'],
  { texto: string; color: string }
> = {
  pendiente: { texto: 'Pendiente', color: colores.advertencia },
  parcial: { texto: 'Parcial', color: colores.informacion },
  pagada: { texto: 'Pagada', color: colores.exito },
  vencida: { texto: 'Vencida', color: colores.error },
};
