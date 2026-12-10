import { paletaClara } from '@/shared/theme/tema';

// Identidad Emerald & Mint: fuente única docs/diseno/paleta.md.
// Compatibilidad para logos, iconos y estados que aún importan `colores`;
// los valores derivan de los tokens de UI 3.0 para no duplicar hexadecimales.
export const colores = {
  verdeProfundo: paletaClara.primarioFuerte,
  primario: paletaClara.primario,
  esmeralda: paletaClara.esmeralda,
  menta: paletaClara.menta,
  mentaClaro: paletaClara.mentaClaro,
  fondo: paletaClara.fondo,
  superficie: paletaClara.superficie,
  superficieSecundaria: paletaClara.superficieSecundaria,
  fondoSuave: paletaClara.mentaClaro,
  textoPrincipal: paletaClara.textoPrincipal,
  textoSecundario: paletaClara.textoSecundario,
  textoApagado: paletaClara.textoApagado,
  borde: paletaClara.borde,
  exito: paletaClara.exito,
  exitoFondo: paletaClara.exitoFondo,
  advertencia: paletaClara.advertencia,
  advertenciaFondo: paletaClara.advertenciaFondo,
  error: paletaClara.error,
  errorFondo: paletaClara.errorFondo,
  informacion: paletaClara.informacion,
  informacionFondo: paletaClara.informacionFondo,
} as const;

// Marca institucional: fuente única docs/diseno/logo/clearcuent-icon.svg.
export const coloresMarca = {
  fondoIcono: '#12302A',
  trazoIcono: '#FFFFFF',
  acentoIcono: '#2EE59D',
} as const;

export type Colores = typeof colores;
