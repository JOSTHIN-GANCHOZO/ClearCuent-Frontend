# Handoff móvil — P-07 (Módulo 6: Panel)

Fecha: 07/12/2026. Rama de trabajo: `feat/p07-panel` (creada desde `origin/develop`).
Alcance: solo `mobile/`. Sin cambios de backend, contratos `/sync` ni requisitos.

## 1. Resumen

Se reemplazó `PanelLimitadoScreen` («Información todavía no disponible») por un panel funcional
con indicadores económicos (RF-32), selector de periodos (RF-33), cuotas que requieren atención
(RF-34) e historial consolidado de movimientos (RF-35). Todos los cálculos se hacen en SQLite
local; no hay endpoints nuevos ni datos simulados.

RF-32 y RF-33 quedan cubiertos en su totalidad viable. RF-34 y RF-35 quedan **parciales** porque
criterios de aceptación dependen de módulos no implementados: RF-40 (días de anticipación
configurables), RF-42 (recordar por WhatsApp), RF-26 (comprobante propio de abono), RF-28
(egresos e inversiones) y RF-53 (numeración definitiva).

## 2. Archivos

Nuevos:

- `src/db/panel.repository.ts` — consultas SQLite de indicadores, cuotas e historial.
- `src/features/panel/periodos.ts` — periodos y validación de rango.
- `src/features/panel/hooks/usePanelViewModel.ts`
- `src/features/panel/hooks/useHistorialViewModel.ts`
- `src/features/panel/components/PanelScreen.tsx`
- `src/features/panel/components/HistorialScreen.tsx`
- `app/panel/historial.tsx`

Modificados:

- `app/(tabs)/panel.tsx` — renderiza `PanelScreen`.
- `app/_layout.tsx` — registra la ruta `panel/historial`.

Eliminado:

- `src/features/panel/components/PanelLimitadoScreen.tsx` (placeholder sustituido).

Pruebas (A5): `__tests__/rf-32-rf-35-panel.repository.test.ts`, `rf-33-periodos.test.ts`,
`rf-32-rf-34-panel-viewmodel.test.tsx`, `rf-32-rf-34-panel-screen.test.tsx`,
`rf-35-historial-viewmodel.test.tsx`, `rf-35-historial-screen.test.tsx`; se actualizó
`rf-04-perfil-ui-navegacion.test.tsx` a la nueva pantalla.

## 3. Arquitectura

MVVM ya establecida en el proyecto: ruta de Expo Router → pantalla (`features/panel/components`)
→ ViewModel (`features/panel/hooks`) → repositorio (`src/db/panel.repository.ts`). Ningún
componente accede a SQLite ni a Axios. Importes enteros en centavos; `formatearDinero` solo en
presentación. Fechas de negocio `YYYY-MM-DD` obtenidas con `obtenerPerfilSeguro()` +
`fechaNegocioEnZona()`.

## 4. Componentes y utilidades reutilizados

`colores`, `IconoLinea`, `BarraInferiorContext`, `formatearDinero`, `formatearFechaVisible`,
`ESTADOS_VENTA`, `@react-native-community/datetimepicker` (ya presente), `hayConexion`,
`observarConexion`, `sincronizarClientes`, `sincronizarVentas`, rutas existentes
`/abonos/[ventaId]/registrar`, `/abonos/[ventaId]`, `/ventas/[id]`, `/ventas/[id]/comprobante`.

## 5. Reglas de negocio implementadas

Ventas (RF-32): suma `ventas.total` por `ventas.fecha` dentro del rango, excluyendo
`estado = 'anulada'`; una sola consulta sobre `ventas`, sin uniones con ítems/cuotas/abonos.

Cobrado (RF-32 CA6): suma `abonos.monto` por `abonos.fecha` dentro del rango, con
`estado = 'vigente'`, `tipo IN ('contado','pago_inicial','abono')` y venta no anulada, agrupado por
`metodo_pago`. `cobrado = efectivo + transferencia` en la misma consulta, por lo que no puede
duplicarse. No se suma `ventas.total` ni las aplicaciones a cuotas como cobros.

Deuda (RF-32 CA3): todas las ventas a crédito no anuladas, `max(0, total - suma de abonos
vigentes)`. Se descuenta **una sola fuente** (abonos); no se unen cuotas para no restar dos veces
ni descontar dos veces el pago inicial. El valor se acota a cero (sin saldo a favor).

Cuotas (RF-34): se excluyen ventas anuladas y cuotas sin saldo; `saldo = monto - pagado` (pagado
derivado de abonos vigentes aplicados, con respaldo en `monto_pagado` cuando no hay aplicaciones).
Hoy: vencimiento igual a la fecha local; Próximas: posterior a hoy y hasta hoy + 3 días; Vencidas:
anterior a hoy con saldo positivo (las parciales pueden estar vencidas). La clasificación se
recalcula con la fecha local, no con el estado sincronizado. Los 3 días son la constante
`diasAnticipacion = 3` (valor documental de RF-40, no una preferencia sincronizada).

Historial (RF-35): una fila por venta y una por abono `tipo = 'abono'`; los pagos `contado` y
`pago_inicial` no generan fila propia (van asociados a su venta). Los anulados se listan con
bandera `esAnulado` para trazar. Orden: fecha DESC, luego `creado_en` DESC, luego `id` DESC.
Filtros por tipo (todos/ventas/abonos) y rango de fechas inclusivo.

Aislamiento: todas las consultas filtran por `usuario_id` de la cuenta activa
(`obtenerUsuarioIdActivo`) y las uniones exigen coincidencia de `usuario_id` entre entidades.

## 6. Decisiones técnicas

1. Semana de lunes a domingo (`startOfWeek(..., { weekStartsOn: 1 })`); mes calendario completo.
   DERCAS no fija el inicio de semana para el panel: supuesto documentado en `periodos.ts`.
2. Deuda consolidada independiente del periodo seleccionado (RF-32 CA3): se calcula siempre, sin
   `BETWEEN`.
3. Se eliminó una consulta de cuotas sin uso que solo comparaba valores y sugería una verificación
   inexistente; la deuda usa una única fuente.
4. ViewModel: periodo por defecto `hoy`; el rango personalizado arranca en la fecha actual y se
   respeta tal cual hasta que la persona lo cambie. Rango inválido (`desde > hasta`) no consulta y
   se señala en la UI.
5. Diseño del panel (07/12/2026): tarjeta principal «Dinero cobrado» con el desglose
   efectivo/transferencia dentro, tarjetas de Ventas y Por cobrar con icono, Gastos e Inversiones
   como «No disponible» (RF-28) y resumen de cuotas Hoy/Próximas/Vencidas como selector. Debajo se
   lista solo el grupo elegido (inicialmente el más urgente con cuotas) para no repetir la misma
   información dos veces; cada fila sigue abriendo Registrar abono.
6. Sincronización: al enfocar y al recuperar conexión se intenta `sincronizarClientes` /
   `sincronizarVentas` sin bloquear; termina recargando indicadores. Un fallo de sync se muestra
   como aviso, no impide leer datos locales.
7. Cambio de día local: intervalo de 60 s + `AppState` en primer plano recalculan `hoy`; si además
   no se tocó el rango personalizado, este se reajusta a la nueva fecha.
8. La fecha inicial de `hoy` usa la fecha del dispositivo hasta que el perfil se resuelve; el
   recálculo por zona horaria ocurre en el primer ciclo del efecto (ver §10, riesgo R-4).
9. No se añadió esquema SQLite ni dependencias; el selector de fecha usa el `DateTimePicker` ya
   existente.

## 7. Pruebas ejecutadas

- `npm run lint`: sin errores (sin advertencias pendientes en el módulo).
- `npm run typecheck`: sin errores.
- `npm test -- --runInBand`: **76/77 suites, 780/791 pruebas**. Único fallo:
  `__tests__/rf-02-proveedor-index.test.tsx` (11 pruebas), preexistente, intermitente y ajeno a
  este módulo.
- Pruebas nuevas de P-07: 62 casos, verdes. Incluyen el caso de referencia del handoff ausente
  (crédito $100 el 01/12, inicial $20 efectivo, abono $15 transferencia el 07/12): día 7 →
  ventas 0, cobrado 15, efectivo 0, transferencia 15, deuda 65; periodo 01–07 → ventas 100,
  cobrado 35, efectivo 20, transferencia 15, deuda 65.

No hay validación en dispositivo (development build) ni captura de sincronización real en esta
entrega: pendiente de Josthin.

## 8. Errores y bloqueos

- `docs/p07-backend-handoff.md` **no existe** en el repositorio (ni en el hub ni en `mobile/`). Se
  implementó con DERCAS RF-32–RF-35 y el esquema real de SQLite. Discrepancia a resolver por el
  responsable humano; la referencia backend `e32f4e5` no se consultó porque no estaba disponible.
- La descarga paginada de `/sync` y el orden de confirmación de transacciones no se verificaron
  aquí; el panel lee lo que ya está en SQLite y no depende de esos mecanismos.
- Sin evidencia nativa de rendimiento con volúmenes grandes de movimientos.

## 9. Dependencias pendientes para completar el módulo

- RF-28 (egresos/inversiones): indicadores de gastos e inversiones y filas de egreso en historial.
- RF-40: días de anticipación configurables; reemplazar la constante `3` del repositorio/ViewModel.
- RF-26: comprobante propio de abonos y su reenvío desde el historial.
- RF-42: acción «Recordar por WhatsApp» en cuotas (solo con conexión, sin simular).
- RF-53: numeración definitiva de comprobantes.
- Validación nativa en development build y sincronización real desde el servidor.

## 10. Riesgos y observaciones

- R-1: las pruebas del repositorio usan mocks de SQLite (patrón heredado); no sustituyen una prueba
  de integración con base real.
- R-2: el historial se ordena descendente (más reciente primero) por decisión de UX; «cronológico»
  en RF-35 se interpreta como orden por fecha, no necesariamente ascendente.
- R-3: las cuotas «próximas» no incluyen vencidas con saldo (grupo propio) ni cuotas sin saldo.
- R-4: si el perfil tarda en resolverse, la primera lectura puede usar la fecha del dispositivo;
  se corrige en el siguiente ciclo. No se ha observado desfase en pruebas, pero no hay evidencia
  nativa.
- R-5: no se ofrece comprobante de abono en el historial (RF-26 pendiente); la prueba lo fija
  explícitamente.

## 11. Matriz de trazabilidad

### RF-32 — Panel de indicadores

| CA | Estado | Evidencia |
| --- | --- | --- |
| CA1 periodo por defecto Hoy | Cumplido | `usePanelViewModel` inicializa `hoy`; prueba de ViewModel |
| CA2 anulados no suman | Cumplido | `estado <> 'anulada'` en ventas y en cobrado; pruebas |
| CA3 deuda consolidada | Cumplido | consulta sin `BETWEEN`, `max(0, …)`; caso de referencia |
| CA4 desglose por método | Cumplido | agrupación por `metodo_pago`; prueba efectivo/transferencia |
| CA5 cálculo local sin conexión | Cumplido | solo SQLite; sin llamadas en el cálculo |
| CA6 cobrado por fecha de cobro | Cumplido | `abonos.fecha` + contado/inicial/abono vigentes |
| Gastos e inversiones (RF-28) | Bloqueado | depende de RF-28; no se muestran valores ficticios |

### RF-33 — Selector de periodos

| CA | Estado | Evidencia |
| --- | --- | --- |
| CA1 recálculo al cambiar periodo | Cumplido | efecto sobre `rango` + `cargar`; pruebas |
| CA2 rango personalizado con fecha inicial y final | Cumplido | `periodos.ts` + `DateTimePicker`; rango inclusivo |

### RF-34 — Cuotas que requieren atención

| CA | Estado | Evidencia |
| --- | --- | --- |
| CA1 agrupación hoy/próximas/vencidas | Cumplido | `listarCuotasAtencion`; pruebas de cada grupo |
| CA2 acceso a Registrar abono | Parcial | navegación a `/abonos/[ventaId]/registrar`; «recordar» WhatsApp depende de RF-42 |
| CA3 días de anticipación configurables | Parcial | constante 3 (valor documental de RF-40), no preferencia sincronizada |
| Exclusión de anuladas y pagadas | Cumplido | filtros en SQL y `saldo <= 0` |

### RF-35 — Historial consolidado

| CA | Estado | Evidencia |
| --- | --- | --- |
| CA1 movimientos consolidados | Parcial | ventas + abonos `tipo = 'abono'`; egresos dependen de RF-28 |
| CA2 filtros por tipo y rango | Cumplido | `listarHistorialMovimientos` + `useHistorialViewModel`; pruebas |
| CA3 detalle y comprobante | Parcial | detalle de venta y comprobante de venta; abono depende de RF-26 |
| Trazabilidad de anulados | Cumplido | `esAnulado` y marca visual |
| Sin duplicados | Cumplido | contado/pago_inicial no generan fila; pruebas |
