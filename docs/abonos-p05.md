# P05 — abonos móviles

Implementa RF-22 CA1–CA5, RF-23 CA1–CA2 y el recálculo local de RF-24 CA1–CA3/CA5–CA6.
El registro guarda atómicamente abono, aplicaciones por cuota, saldos/estados y `abono.crear` en
la cola. La foto queda pospuesta por AM-12. La fecha «hoy» usa la zona disponible del dispositivo;
al sincronizar prevalecen saldos, cuotas y estados del servidor (RN 5.6.8).

Validación nativa pendiente: SQLCipher, corte/recuperación de red y conciliación contra API real
deben comprobarse en development build; Expo Go no constituye evidencia de cifrado.
