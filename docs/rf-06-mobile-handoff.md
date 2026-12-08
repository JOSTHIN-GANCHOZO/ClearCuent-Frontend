# Handoff móvil — RF-06 (cuentas de cobro)

Fecha: 07/12/2026. Rama de trabajo: `feat/rf-06-cuentas-cobro` (desde `origin/develop`).
Alcance: solo `mobile/`. Sin cambios en backend, contrato `/sync` ni requisitos.

## 1. Resumen

Se implementó la gestión de cuentas de cobro en Perfil → Datos de cobro: listar, crear, editar y
eliminar (máximo 5), con cliente HTTP propio, copia local SQLite para lectura offline y bloqueo de
gestión sin conexión. Las cuentas se incluyen en los comprobantes generados localmente.

RF-06 queda **parcial**: CA1, CA2 (comprobantes) y CA4 están cubiertos; **CA3 no se declara
cumplido** porque la conservación del documento ya generado no está resuelta y CA2 para plantillas
de recordatorio depende de un módulo que no existe.

## 2. Archivos

Nuevos:

- `src/db/cuentasCobro.repository.ts` — copia local aislada por `usuario_id`.
- `src/services/cuentasCobro.service.ts` — cliente `/api/v1/cuentas-cobro` y Zod.
- `src/shared/cuentaCobro.ts` — esquema de validación compartido.
- `src/features/cuenta/schemas/cuentaCobro.schema.ts` — reexportación para la capa de features.
- `src/features/cuenta/hooks/useCuentasCobroViewModel.ts` — ViewModel.
- `src/features/cuenta/components/DatosCobroScreen.tsx` — pantalla y formulario modal.
- `app/cuenta/datos-cobro.tsx` — ruta Expo Router.
- `__tests__/rf-06-*` (6 suites).

Modificados:

- `src/db/baseDatos.ts` — tablas `cuentas_cobro` y `cuentas_cobro_estado` (creación idempotente).
- `app/_layout.tsx` — registro de `cuenta/datos-cobro`.
- `src/features/cuenta/components/PerfilScreen.tsx` — fila «Datos de cobro».
- `src/services/comprobantes.service.ts`, `useComprobanteViewModel.ts`,
  `ComprobanteVentaScreen.tsx` — bloque «Datos para pagos» con todas las cuentas.
- `__tests__/rf-20-comprobante-screen.test.tsx` — fixture con `cuentas: []`.

## 3. Arquitectura

Ruta → pantalla → ViewModel → servicio HTTP + repositorio SQLite. Ningún componente llama a
Axios ni a SQLite. El servicio usa `crearClienteAutenticado()` (Bearer + renovación existente) y
`hayConexion()`; el repositorio usa `obtenerUsuarioIdActivo()` y `conTransaccionLocal()`.

## 4. Esquema SQLite

```sql
CREATE TABLE IF NOT EXISTS cuentas_cobro (
  id TEXT PRIMARY KEY, usuario_id TEXT NOT NULL,
  posicion INTEGER NOT NULL CHECK(posicion BETWEEN 1 AND 5),
  banco TEXT NOT NULL, tipo_cuenta TEXT NOT NULL, numero_cuenta TEXT NOT NULL, titular TEXT NOT NULL,
  actualizado_en TEXT NOT NULL, UNIQUE(usuario_id, posicion)
);
CREATE TABLE IF NOT EXISTS cuentas_cobro_estado (
  usuario_id TEXT PRIMARY KEY, actualizado_en TEXT NOT NULL
);
```

Las tablas se crean en `abrirBase` junto al resto, compatible con bases existentes. Los CHECK de
longitud se aplican en el esquema de validación y en el servidor; la tabla mantiene los CHECK de
posición y unicidad por comerciante. `cuentas_cobro_estado` distingue «sin copia» de «lista vacía
confirmada».

## 5. Integración con el backend

- `GET /api/v1/cuentas-cobro` → valida con Zod y reemplaza la copia completa en una transacción.
- `POST`, `PATCH /{id}`, `DELETE /{id}` → solo online; tras 2xx se refresca con GET.
- Mapeo: 400 `datosInvalidos`, 401 `sesionNoDisponible`, 404 `inexistente` solo al
  editar/eliminar, 409 `limiteAlcanzado`, 429 `limiteSolicitudes`, 403/500 `error`. Un 404 al
  crear se informa como error genérico de guardado.
- POST sin respuesta de transporte: se consulta con GET y se devuelve `sinConfirmacion`; nunca se
  repite el alta automáticamente.
- Mutación confirmada con refresco fallido: `copiaDesactualizada` (aviso visible, no «éxito»).
- Refrescos serializados por contador de generación: una respuesta antigua no sobrescribe una lista
  más nueva.

## 6. Integración con comprobantes y plantillas

`construirContenidoComprobante` recibe las cuentas y las incluye en `ContenidoComprobante`; el HTML
del PDF y la vista previa muestran todas en orden (bloque «Datos para pagos»), con escape de HTML.
Cada cuenta se rotula «Cuenta N de M» y la sección indica que son cuentas del comerciante para
realizar el pago, para que no se confundan con datos de terceros ni con una sola cuenta repetida.
En el PDF la sección no se parte entre páginas, el título no queda huérfano y la leyenda cierra el
documento. `useComprobanteViewModel` lee `listarCuentasCobroLocal()` sin HTTP; si no hay copia o falla,
genera el comprobante sin ese bloque. Esto cubre la parte de CA2 aplicable a comprobantes, también
offline.

No existen plantillas de recordatorio en la app; CA2 para plantillas sigue pendiente de RF-42.

## 7. Conservación histórica (CA3)
El comprobante se regenera siempre con las cuentas **vigentes** al momento de abrirlo. No se
introdujeron columnas de snapshot ni documentos persistentes porque no existe un mecanismo aprobado
y el esquema requiere autorización humana. CA3 **no se declara cumplido**; queda como dependencia
documentada (decisión de snapshot/artefacto o cambio de esquema).

La copia local no se elimina al cerrar sesión: el archivo SQLite ya es independiente por cuenta y
la limpieza de datos locales pertenece a RF-04/RF-55. Se deja registrado, sin implementar un
borrado selectivo que rompería la lectura offline del resto de datos.

## 8. Pruebas ejecutadas

- `npm run lint`: verde.
- `npm run typecheck`: verde.
- Suites RF-06: **6 suites, 74/74 pruebas**.
- Suite completa: **82/83 suites, 854/865 pruebas**; único fallo `rf-02-proveedor-index.test.tsx`
  (11), preexistente e intermedio.

Cubren: listado, alta de una y de cinco, rechazo de la sexta (409), edición, eliminación y
confirmación, validaciones y límites, fallos de conexión, bloqueo offline, disponibilidad de cuentas
en comprobantes offline, persistencia y recarga de la copia, aislamiento por usuario, cambio de
usuario, y el caso de refresco fallido.

No hay validación en dispositivo nativo (development build) ni prueba integrada contra el backend
real: `/api/v1/cuentas-cobro` respondió 404 en el backend local porque la rama
`feat/rf-06-cuentas-cobro` aún no está desplegada en el proceso en ejecución.

## 9. Matriz de cumplimiento

| CA | Estado | Evidencia |
| --- | --- | --- |
| CA1 alta desde Perfil → Datos de cobro y varias cuentas | Cumplido | pantalla, ruta, contador n de 5, pruebas de pantalla |
| CA2 cuentas disponibles en comprobantes y plantillas | Parcial | comprobante PDF/vista previa offline con todas las cuentas; plantillas de recordatorio no existen (RF-42) |
| CA3 hasta 5, editar/eliminar, mensajes y comprobantes con todas, y los ya generados no cambian | Parcial | límite 5, edición y borrado con confirmación y refresco; conservación del documento ya generado **pendiente** |
| CA4 sin conexión la gestión no está disponible y se informa | Cumplido | bloqueo en UI y servicio, mensaje exacto, lectura local conservada |

## 10. Bloqueos y pendientes

- Alineación de validación: el cliente exige banco solo con letras/espacios y titular sin números
  por indicación de producto (07/12/2026); el contrato del servidor acepta texto libre (RI-15). Una
  cuenta antigua con dígitos en el banco no podrá editarse hasta decidir si se relaja la regla.
- CA3 histórico: decisión de snapshot/artefacto o cambio de esquema con aprobación humana.
- CA2 plantillas: RF-42 no implementado; no se simula.
- Integración real con el endpoint: pendiente de desplegar la rama backend.
- Validación nativa (SQLCipher, teclado, red real) pendiente.
- Limpieza de la copia al cerrar sesión: dependencia con RF-04/RF-55.
