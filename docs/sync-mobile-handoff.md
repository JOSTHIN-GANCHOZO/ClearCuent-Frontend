# Handoff móvil — corrección integral de la sincronización

Fecha: 07/12/2026. Rama: `feat/rf-12-rf-13-clientes` (incluye RF-12/RF-13 aún sin commit).
Alcance: solo `mobile/`. Sin cambios de backend, contrato `/sync`, esquema SQLite, P-07, RF-14 ni RF-40.

## 1. Causas corregidas

1. **Venta empujada antes que su cliente.** La pestaña Ventas solo empujaba `venta.crear`/`abono.crear`; el backend respondía `registro_inexistente` y la operación quedaba en `error` definitivo.
2. **Carrera al confirmar venta a crédito/contado.** Se lanzaban `sincronizarClientes()` y `sincronizarVentas()` en paralelo (o solo ventas), sin orden de dependencia.
3. **Abono empujado antes que su venta.** No había verificación de que la venta estuviera confirmada.
4. **Sincronizaciones concurrentes** por pantalla (Panel descargaba dos veces; Clientes/Ventas/Abonos usaban servicios directos).
5. **Rechazos terminales sin recuperación.** Una operación rechazada nunca se reevaluaba.
6. **`reintentar`/`dependencia_pendiente` sin manejo.** El backend no memoriza `reintentar`; el móvil lo ignoraba y la operación podía quedar pendiente sin diagnóstico.
7. **Cursor inválido permanente.** No se reiniciaba `siguiente_cursor`.
8. **Sin timeout, sin 429, sin clasificación de errores.**
9. **Una operación inválida bloqueaba todo el lote** (el backend rechaza el lote completo con 400 `lote_invalido`).

## 2. Arquitectura resultante

- **`src/sync/coordinadorSync.service.ts`** es el único punto de entrada de la UI. Mutex por cuenta (`Map<usuarioId, Promise>`): dos pantallas comparten el mismo ciclo. `sincronizarCuenta()` nunca lanza; devuelve `{estado, envio, descarga, reintentarEnSegundos?}`.
- Cadena única: **clientes → ventas → abonos** (una sola descarga de cambios al final).
- **`src/sync/erroresSync.ts`**: clasificación pura red/timeout/límite/autenticación/cursor/validación/servidor.
- **`src/sync/esquemasOperacion.ts`**: espejo local estricto del contrato v1 (datos + sobre).
- `ventasSync` y `clientesSync` se conservan como servicios de bajo nivel (usados por logout y pruebas); el coordinador los encadena.

## 3. Estrategia de orden y dependencias

- La cola comercial se lee con una consulta que exige:
  - `venta.crear`: `cliente_id IS NULL` **o** el cliente local está `sincronizado`.
  - `abono.crear`: la venta local está `sincronizado`.
- El orden se conserva por `orden_local`.
- **Dos pasadas por ciclo**: si se acepta una venta, la segunda consulta envía en el mismo ciclo los abonos que dependían de ella. Sin tercera pasada.
- Una dependencia **rechazada** (`estado_sync='error'`) propaga `dependencia_rechazada` a la operación dependiente: no queda pendiente en silencio ni se reintenta sin fin.
- `logout.service` mantiene las llamadas directas por su semántica propia (intenta clientes y ventas por separado antes de cerrar). No es un segundo sistema.

## 4. Política de reintentos

- **Red/timeout**: 2 intentos totales en el coordinador, 400 ms entre ellos.
- **429**: si `Retry-After ≤ 3 s`, espera y reintenta una vez; si es mayor, devuelve `limite` con `reintentarEnSegundos` (no bloquea la UI).
- **`reintentar` del backend** (`dependencia_pendiente`): no se memoriza. Se conserva la operación `pendiente`, se guarda el diagnóstico y se suma `intentos`; se **repite una vez al final del mismo ciclo** con idénticos `id_operacion` y contenido. Si persiste, se marca un error **local** `reintentos_agotados` (distinto del rechazo definitivo del servidor) conservando el motivo. Nunca se cambia el UUID.
- **`rechazada` `registro_inexistente`**: es **definitivo** (colisión de `id_operacion` con otra cuenta o rechazo histórico). No se reenvía el mismo UUID.
- **Rechazos históricos** (anteriores al arreglo del backend): no se reactivan automáticamente. Recuperarlos exige conciliación (titular, padre sincronizado, movimiento ausente) y un `id_operacion` nuevo, procedimiento manual **no implementado**; se conserva el error y su diagnóstico. Un fallo de red/5xx/pérdida de respuesta no cambia el UUID: se reenvía el mismo.

## 5. Recuperación de cursor

- Solo ante 400 `cursor_invalido`: se reintenta **una** vez sin `desde` (recolocación desde el inicio), **sin borrar** el cursor confirmado en `estado_sync` antes del éxito.
- El cursor nuevo se confirma únicamente al terminar todas las páginas; si la recuperación falla, se conserva el estado confirmado.
- Durante la recolocación se usa `protegerPendientes`: `ON CONFLICT ... WHERE estado_sync <> 'pendiente'` en tablas comerciales y clientes, para no pisar registros locales aún no confirmados.
- No se borra la cola ni datos locales; no hay ciclo infinito (`recuperado`).

## 6. Tratamiento de errores y validación de lotes

- Timeout de 15 s en `crearClienteApi`.
- Antes del push se validan **sobre y datos** de cada operación. La inválida se marca `operacion_invalida` (con motivo de campo, sin volcar datos), se conserva y **no bloquea** a las válidas.
- JSON corrupto: `json_valid` evita romper `json_extract`; la fila se incluye y se marca inválida.
- Sesión: se reutiliza `clienteAutenticado` (renovación compartida); `sesion_revocada`/`token_*` no se reintentan y no borran operaciones.
- Violación de aislamiento (`*_ajeno`) se propaga, no se etiqueta como descarga parcial.
- Los ViewModels mapean el resultado y apagan «Sincronizando» en `finally` (incluido Clientes).

## 7. Archivos

Nuevos: `src/sync/coordinadorSync.service.ts`, `src/sync/erroresSync.ts`, `src/sync/esquemasOperacion.ts`.

Modificados: `src/sync/ventasSync.service.ts`, `src/sync/clientesSync.service.ts`, `src/services/api/clienteApi.ts`, `src/db/clientes.repository.ts` (`aplicarClienteServidor`), `useClientesViewModel`, `useListaVentasViewModel`, `usePanelViewModel`, `useVentaCreditoViewModel`, `useVentaContadoViewModel`, `useAbonosViewModel`, `ClienteFormularioScreen`.

Pruebas: nuevas `__tests__/rf-49-coordinador-sync.test.ts`, `rf-49-ventas-sync-cola.test.ts`, `rf-49-aislamiento-sync.test.ts` (37 casos); actualizados fixtures/mocks de `rf-16`, `rf-17`, `rf-23`, `rf-09-rf-10`, `rf-11`, `rf-22-rf-25`, `rf-12-rf-13-clientes-viewmodel`, `rf-15-rf-17-venta-viewmodel`, `rf-32-rf-34-panel-viewmodel`.

## 8. Pruebas y resultados reales

- `npm run lint`: verde.
- `npm run typecheck`: verde.
- Suites RF-49: **3/3, 35/35**.
- Suite completa: **92/93 suites, 939/950**. Único fallo: `rf-02-proveedor-index.test.tsx` (11), heredado y ajeno.
- Escenarios cubiertos: cliente offline→venta crédito/contado, cliente+venta+abono, recuperación de conexión, `registro_inexistente` recuperable/definitivo, concurrencia, interrupción/reanudación, timeout, 429, `cursor_invalido`, `lote_invalido`/sobre inválido, token expirado, sesión revocada, ausencia de duplicados, aislamiento y regresión.

## 9. Revisión A6 y pendientes

Primera revisión A6: **A-1** venta bloqueada con cliente en `error`, **A-2** `reintentar` no manejado, **A-3** dependencias no reintentadas en el ciclo, **M-1** llamadas directas fuera del mutex, **M-2/M-3** pruebas que validaban la forma, **B-1/B-2/B-3**; todos corregidos.

Segunda revisión A6 (08/12/2026, delta completo): **sin bloqueantes**. Corregidos en esta entrega:
- **H-2** el cierre por `reintentos_agotados` se contaba por pasada y condenaba a una operación que aparecía por primera vez en la segunda (p. ej. un abono desbloqueado). Ahora se cuenta por operación (`reintentadasEnCiclo`).
- **H-3** la prueba de «un rechazo persistido no se reactiva» era vacua (afirmaba la ausencia de una sentencia ya eliminada). Ahora verifica que no se reabre la cola, que no se consulta reactivación y que nada se reenvía.

Pendiente:
- **O-1 · RF-49 CA4 «reintento individual»** sigue sin implementar; el delta conserva el error y no reactiva. Registrado, no cerrado.
- **O-3** una dependencia cuya venta pasa a `error` en la misma pasada se propaga en el ciclo siguiente (queda `pendiente` un ciclo, sin pérdida de datos).
- **Recuperación manual de rechazos históricos**: conciliación (titular, padre sincronizado, movimiento ausente) y `id_operacion` nuevo. No se implementa automáticamente para no duplicar movimientos.
- Validación nativa (development build): SQLCipher, red real, cambio de día y rendimiento con muchas filas.
- Pruebas de integración contra SQLite real para `json_extract`/`json_valid` y `ON CONFLICT` (hoy con dobles).
- Backend: sin cambios. Contrato corregido verificado en `backend/docs/sync-backend-handoff.md` y en `sync.service.ts` (`reintentar` no persistido; rechazo histórico conserva `resultado_original`; colisión de UUID devuelve `registro_inexistente`). **La regresión definitiva del backend quedó sin confirmar** por su agente.
- `RF-02` sigue con su fallo heredado.

## 10. Conclusión

La creación offline de cliente → venta → abono queda ordenada, serializada y recuperable; el manejo de `reintentar`, rechazos históricos y cursor sigue el contrato corregido del backend. No se declara cerrada hasta la validación en dispositivo y la revisión A6 del delta.
