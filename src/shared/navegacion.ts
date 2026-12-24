import type { Href } from 'expo-router';

const VENTANA_GLOBAL_MS = process.env.NODE_ENV === 'test' ? 0 : 600;
const VENTANA_MISMA_RUTA_MS = process.env.NODE_ENV === 'test' ? 0 : 1400;
let ultimoNavegarMs = 0;
let ultimaRuta = '';

function normalizarRuta(ruta: Href | string): string {
  if (typeof ruta === 'string') return ruta;
  return JSON.stringify(ruta);
}

/**
 * Evita apilar pantallas duplicadas en Expo Router cuando el usuario toca
 * varias veces seguidas una tarjeta o botón de navegación.
 */
export function empujarRutaUnica(
  router: { push: (href: Href) => void },
  ruta: Href | string,
): void {
  const ahora = Date.now();
  const rutaClave = normalizarRuta(ruta);
  if (VENTANA_MISMA_RUTA_MS > 0 && rutaClave === ultimaRuta && ahora - ultimoNavegarMs < VENTANA_MISMA_RUTA_MS) {
    return;
  }
  if (VENTANA_GLOBAL_MS > 0 && ahora - ultimoNavegarMs < VENTANA_GLOBAL_MS) {
    return;
  }
  ultimoNavegarMs = ahora;
  ultimaRuta = rutaClave;
  router.push(ruta as Href);
}
