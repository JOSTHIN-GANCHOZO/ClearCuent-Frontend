# Handoff móvil — RF-12 y RF-13 (clientes)

Fecha: 07/12/2026. Rama de trabajo: `feat/rf-12-rf-13-clientes` (desde `origin/develop`).
Alcance: solo `mobile/`. Sin cambios de backend, contrato `/sync`, esquema SQLite ni RF-14.

## 1. Resumen

Se completó el perfil del cliente (RF-12) con el historial consolidado de ventas y pagos, los
créditos activos con saldo y próxima cuota, y se verificó el saldo consolidado. Se implementó el
indicador de estado RF-13 (En mora / Por vencer / Al día) en la lista y en el perfil, con una
cuarta etiqueta transitoria «Por confirmar» mientras RF-40 no exista.

RF-12 se declara cubierto en sus tres CA. RF-13 CA1 y CA2 quedan **parciales**: la ventana de aviso
depende de RF-40 y, sin configuración, ciertos casos quedan «Por confirmar» por decisión del
handoff backend.

## 2. Archivos

Modificados:

- `src/db/clientes.repository.ts` — próxima cuota, cuota vencida, datos incompletos, créditos
  activos e historial; filtros `usuario_id` también en las subconsultas de saldo.
- `src/features/clientes/hooks/useClientesViewModel.ts` — `hoy` de la zona de la cuenta,
  clasificación por cliente, recálculo diario, filtro «En mora».
- `src/features/clientes/hooks/useClienteViewModel.ts` — créditos e historial, clasificación,
  recálculo diario/AppState, degradación de lecturas.
- `src/features/clientes/components/ClientesScreen.tsx` — insignia RF-13 y filtro.
- `src/features/clientes/components/ClienteDetalleScreen.tsx` — insignia, créditos e historial.

Nuevos:

- `src/features/clientes/estadoCliente.ts` — función pura de clasificación y etiquetas.
- `src/features/clientes/utils/hoyNegocio.ts` — fecha de negocio con respaldo del dispositivo.
- `__tests__/rf-12-*` y `__tests__/rf-13-*` (6 suites, 39 casos).

## 3. Reglas y consultas

Saldo (RF-12 CA1): por venta a crédito no anulada, `max(0, total − Σ pagos vigentes)`, sumando cada
pago una sola vez. Se mantiene la fuente única de abonos; no se restan cuotas. Las ventas al
contado aportan cero, las anuladas se excluyen y todo se aísla por `usuario_id`.

Créditos activos (RF-12 CA3): ventas a crédito con saldo > 0; próxima cuota = primera con pendiente
positivo por fecha, número e id (puede ser parcial o estar vencida). Un crédito activo sin cuotas
pendientes se marca «Datos incompletos».

Historial (RF-12 CA2): una fila por venta y una por pago (contado, pago inicial y abonos). Orden
descendente por fecha, `creado_en`, tipo e id. Anulados visibles con motivo; no duplican la venta ni
alteran saldos.

RF-13: prioridad 1) alguna cuota vencida antes de hoy → En mora, aunque sea parcial; 2) sin mora y
próxima cuota dentro de la anticipación → Por vencer; 3) resto → Al día. Hoy no es mora. Con
configuración (`diasAnticipacion`) se usa la ventana inclusive. **Sin configuración (RF-40
pendiente)** se aplica el criterio del handoff: hoy o mañana → Por vencer; 2–7 días o datos
incompletos con saldo → «Por confirmar»; más de 7 días o sin deuda → Al día. No se fija 3 como
preferencia.

Si falla la lectura de créditos y hay saldo, el perfil queda «Por confirmar» en lugar de «Al día».

## 4. UI

Lista: insignia de estado en cada cliente (En mora rojo, Por vencer ámbar, Al día verde, Por
confirmar informativo), etiqueta accesible y filtro adicional «En mora»; se conservan búsqueda,
resumen y sincronización.

Perfil: insignia RF-13, sección «Créditos activos» con saldo y próxima cuota (o «Datos
incompletos») que abre `/ventas/[id]`, e «Historial» que abre la venta o el abono existente.
Anulados marcados con su motivo. El interruptor de recordatorios (RF-14) queda intacto.

## 5. Pruebas ejecutadas

- `npm run lint`: verde.
- `npm run typecheck`: verde.
- Suites nuevas RF-12/RF-13: **6 suites, 39/39**.
- Suite completa: **82/83 suites, 895/906**; único fallo `rf-02-proveedor-index.test.tsx` (11),
  heredado.

Cubren clasificación (mora, hoy, mañana, 2–7, 8+, con configuración, datos incompletos, cambio de
día), fecha de negocio, saldo con contado/anulados/otra cuenta/abono anulado/pago parcial, próxima
cuota y datos incompletos, historial y orden, ViewModels, insignias, filtro, secciones y navegación.

## 6. Matriz de aceptación

| CA | Estado | Evidencia |
| --- | --- | --- |
| RF-12 CA1 saldo consolidado | Cumplido | saldo por venta con pagos vigentes; pruebas |
| RF-12 CA2 historial cronológico | Cumplido | ventas + todos los pagos, orden estable, anulados trazables |
| RF-12 CA3 saldo y próxima cuota por crédito | Cumplido | créditos activos; próxima vencida/parcial; datos incompletos |
| RF-13 CA1 indicador en lista y perfil | Cumplido | insignias y filtro; pruebas de pantalla |
| RF-13 CA2 reglas de prioridad y ventana | Parcial | mora/por vencer/al día implementados; sin RF-40 la ventana 2–7 queda «Por confirmar» |

## 7. Bloqueos y pendientes

- **RF-13 H-1 (A6, requiere decisión humana)**: el cuarto estado «Por confirmar»
  (`pendiente_configuracion`) y la ventana interina hoy/mañana → por vencer, 2–7 días → por confirmar,
  no están en RF-13 CA1/CA2. Se implementaron porque RF-40 no existe y su default (aviso 3 días antes)
  no se asume. Josthin debe aprobar el comportamiento interino o fijar la ventana; al llegar RF-40 se
  elimina «Por confirmar».
- RF-40: días de aviso configurables; sustituir el criterio interino y eliminar «Por confirmar».
- **H-4 (A6, menor)**: `listarClientes` conserva un `hoy` por defecto con la fecha del dispositivo y los
  selectores de venta la invocan sin fecha de negocio, recalculando créditos de toda la cuenta en cada
  búsqueda. Pendiente: hacer `hoy` obligatorio o una consulta ligera para selectores.
- **H-5 (A6, menor)**: `useClientesViewModel` arranca con la fecha del dispositivo hasta que resuelve
  `obtenerHoyNegocio`; el primer render puede clasificar con la zona del dispositivo.
- RF-21/RF-27: anulaciones parciales no tienen push; el historial ya las tolera.
- Conciliación con servidor tras descarga incompleta: el perfil marca «Datos incompletos», no
  reconcilia por sí solo.
- Validación nativa (zona horaria, cambio de día real, rendimiento con muchos clientes) pendiente.
- Pruebas de repositorio con mocks de SQLite; falta integración contra SQLite real (heredado).
- Rendimiento: la lista recalcula créditos de toda la cuenta en cada búsqueda; optimización futura.
