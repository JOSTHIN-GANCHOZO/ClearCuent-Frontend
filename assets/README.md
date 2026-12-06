# Icono de la app

- `icon.png` deriva del símbolo cuadrado oficial `docs/diseno/logo/clearcuent-icon.svg`.
- No se usa `clearcuent-logo.svg`: su formato horizontal y el texto ClearCuent se
  pierden o quedan ilegibles en un icono cuadrado pequeño. Los SVG oficiales no se
  modificaron.
- `adaptive-icon-foreground.png` reutiliza la C blanca y el punto menta del mismo
  símbolo, sin el fondo; se centra dentro de la zona segura de Android. El fondo
  adaptativo toma el verde oscuro institucional del icono oficial.
- Ambos PNG son 1024 × 1024. En `app.json`, el icono general sirve a Expo y
  `android.adaptiveIcon` aporta primer plano transparente y fondo para el recorte
  dinámico de Android.
