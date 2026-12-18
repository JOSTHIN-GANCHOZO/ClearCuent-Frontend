import type { Href } from 'expo-router';

const VENTANA_ANTIREBOTE_MS = process.env.NODE_ENV === 'test' ? 0 : 650;
let ultimoNavegarMs = 0;

/**
 * Evita apilar pantallas duplicadas en Expo Router cuando el usuario toca
 * varias veces seguidas una tarjeta o botón de navegación.
 */
export function empujarRutaUnica(
  router: { push: (href: Href) => void },
  ruta: Href | string,
): void {
  const ahora = Date.now();
  if (VENTANA_ANTIREBOTE_MS > 0 && ahora - ultimoNavegarMs < VENTANA_ANTIREBOTE_MS) {
    return;
  }
  ultimoNavegarMs = ahora;
  router.push(ruta as Href);
}
