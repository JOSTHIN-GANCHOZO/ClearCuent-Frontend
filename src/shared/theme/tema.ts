// ClearCuent UI 3.0 - tokens de diseño.
// Fuente visual: docs/diseno/paleta.md (identidad Emerald & Mint).
// Conserva la identidad Emerald & Mint y los recursos de docs/diseno/logo.
// Regla: los componentes no escriben hexadecimales sueltos; usan estos tokens.

export type ModoResuelto = 'claro' | 'oscuro';
export type PreferenciaTema = 'claro' | 'oscuro' | 'sistema';

export type PaletaTema = {
  fondo: string;
  fondoAlterno: string;
  haloA: string;
  haloB: string;
  superficie: string;
  superficieElevada: string;
  superficieSecundaria: string;
  superficieTerciaria: string;
  vidrio: string;
  vidrioBorde: string;
  textoPrincipal: string;
  textoSecundario: string;
  textoApagado: string;
  textoPlaceholder: string;
  borde: string;
  bordeSuave: string;
  primario: string;
  primarioFuerte: string;
  esmeralda: string;
  menta: string;
  mentaClaro: string;
  acentoSuaveTab: string;
  exito: string;
  exitoFondo: string;
  advertencia: string;
  advertenciaFondo: string;
  error: string;
  errorFondo: string;
  informacion: string;
  informacionFondo: string;
  heroInicio: string;
  heroMedio: string;
  heroFin: string;
  heroTexto: string;
  heroTextoSuave: string;
  heroBorde: string;
  sombra: string;
  overlay: string;
  tabsActivo: string;
  tabsInactivo: string;
  esqueleto: string;
  esqueletoBrillo: string;
  // Superficie de impresión: el comprobante conserva papel claro en ambos temas
  // para que el PDF/imagen compartido sea legible.
  papel: string;
  papelTexto: string;
  papelTextoSecundario: string;
  papelBorde: string;
  papelAcento: string;
  papelSuave: string;
  papelAdvertencia: string;
};

export const paletaClara: PaletaTema = {
  fondo: '#F6F8F3',
  fondoAlterno: '#FBFAF5',
  haloA: 'rgba(221, 245, 231, 0.60)',
  haloB: 'rgba(228, 246, 234, 0.53)',
  superficie: '#FFFFFF',
  superficieElevada: 'rgba(255, 255, 255, 0.92)',
  superficieSecundaria: '#F3F7F4',
  superficieTerciaria: '#E9F8EF',
  vidrio: 'rgba(255, 255, 255, 0.86)',
  vidrioBorde: '#FFFFFF',
  textoPrincipal: '#111713',
  textoSecundario: '#505A55',
  textoApagado: '#A8B2AC',
  textoPlaceholder: '#475569',
  borde: '#DDE5DF',
  bordeSuave: '#E6EAE6',
  primario: '#087A54',
  primarioFuerte: '#07563D',
  esmeralda: '#13A66F',
  menta: '#29C989',
  mentaClaro: '#DDF7EA',
  acentoSuaveTab: '#A7F3D0',
  exito: '#087A54',
  exitoFondo: '#DDF7EA',
  advertencia: '#C88A17',
  advertenciaFondo: '#FFF0C9',
  error: '#D64545',
  errorFondo: '#FBE9E9',
  informacion: '#1D5FD0',
  informacionFondo: '#E2F1FF',
  heroInicio: '#07563D',
  heroMedio: '#087A54',
  heroFin: '#11A56F',
  heroTexto: '#F5FFF9',
  heroTextoSuave: '#CBE8DA',
  heroBorde: 'rgba(45, 211, 147, 0.33)',
  sombra: '#10291E',
  overlay: 'rgba(10, 23, 17, 0.42)',
  tabsActivo: '#087A54',
  tabsInactivo: '#505A55',
  esqueleto: '#E8EEE9',
  esqueletoBrillo: '#F3F7F4',
  papel: '#FFFFFF',
  papelTexto: '#111713',
  papelTextoSecundario: '#505A55',
  papelBorde: '#DDE5DF',
  papelAcento: '#087A54',
  papelSuave: '#F8FAF8',
  papelAdvertencia: '#A96C08',
};

export const paletaOscura: PaletaTema = {
  fondo: '#0E1512',
  fondoAlterno: '#0A100D',
  haloA: 'rgba(25, 184, 121, 0.14)',
  haloB: 'rgba(41, 201, 137, 0.09)',
  superficie: '#18221D',
  superficieElevada: 'rgba(24, 34, 29, 0.96)',
  superficieSecundaria: '#202B26',
  superficieTerciaria: '#16362A',
  vidrio: 'rgba(16, 23, 20, 0.90)',
  vidrioBorde: 'rgba(255, 255, 255, 0.12)',
  textoPrincipal: '#F3F7F4',
  textoSecundario: '#AEB9B3',
  textoApagado: '#83908A',
  textoPlaceholder: '#A8B2AC',
  borde: 'rgba(255, 255, 255, 0.14)',
  bordeSuave: 'rgba(255, 255, 255, 0.08)',
  primario: '#25C98A',
  primarioFuerte: '#14A874',
  esmeralda: '#33D69B',
  menta: '#5CE0AC',
  mentaClaro: '#173327',
  acentoSuaveTab: '#1F4A38',
  exito: '#5CE0AC',
  exitoFondo: '#123A2A',
  advertencia: '#F3C05C',
  advertenciaFondo: '#3A2E12',
  error: '#F58A8A',
  errorFondo: '#3E1F1F',
  informacion: '#8CBCF7',
  informacionFondo: '#16243A',
  heroInicio: '#06513A',
  heroMedio: '#0A7C58',
  heroFin: '#16B87C',
  heroTexto: '#F5FFF9',
  heroTextoSuave: '#C9EBDD',
  heroBorde: 'rgba(70, 224, 166, 0.32)',
  sombra: '#000000',
  overlay: 'rgba(0, 0, 0, 0.62)',
  tabsActivo: '#5CE0AC',
  tabsInactivo: '#AEB9B3',
  esqueleto: '#1B2621',
  esqueletoBrillo: '#243029',
  papel: '#FFFFFF',
  papelTexto: '#111713',
  papelTextoSecundario: '#505A55',
  papelBorde: '#DDE5DF',
  papelAcento: '#087A54',
  papelSuave: '#F8FAF8',
  papelAdvertencia: '#A96C08',
};

// Espaciado base 4. Nombres semánticos para no repetir números mágicos.
export const espaciado = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 28,
  huge: 32,
  xxhuge: 40,
} as const;

export const radios = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  xxxl: 28,
  pill: 999,
} as const;

export const tipografia = {
  micro: { fontSize: 9, lineHeight: 12 },
  etiqueta: { fontSize: 10.5, lineHeight: 14 },
  apoyo: { fontSize: 12, lineHeight: 17 },
  cuerpo: { fontSize: 13.5, lineHeight: 19 },
  cuerpoGrande: { fontSize: 15, lineHeight: 21 },
  subtitulo: { fontSize: 18, lineHeight: 24 },
  titulo: { fontSize: 22, lineHeight: 28 },
  tituloGrande: { fontSize: 28, lineHeight: 34 },
  display: { fontSize: 36, lineHeight: 42 },
} as const;

export const movimiento = {
  rapido: 140,
  base: 200,
  medio: 260,
  lento: 360,
  progreso: 400,
  salida: 180,
  entrada: 240,
} as const;

type Sombra = {
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
};

export function sombras(tema: PaletaTema): Record<'suave' | 'media' | 'alta' | 'flotante', Sombra> {
  return {
    suave: {
      shadowColor: tema.sombra,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.12,
      shadowRadius: 5,
      elevation: 2,
    },
    media: {
      shadowColor: tema.sombra,
      shadowOffset: { width: 0, height: 7 },
      shadowOpacity: 0.14,
      shadowRadius: 10,
      elevation: 4,
    },
    alta: {
      shadowColor: tema.sombra,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.18,
      shadowRadius: 16,
      elevation: 7,
    },
    flotante: {
      shadowColor: tema.sombra,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.16,
      shadowRadius: 18,
      elevation: 8,
    },
  };
}
