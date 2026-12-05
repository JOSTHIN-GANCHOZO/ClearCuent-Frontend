# P-02 — módulo móvil de clientes

**Trazabilidad:** RF-09, RF-10, RF-11 y RF-14 parcial; UI/UX de clientes y `/sync` v1 aprobados.

## Flujo y capas

- Las rutas de `app/` solo montan pantallas de `src/features/clientes/`.
- La lista y el perfil leen SQLite mediante `src/db/clientes.repository.ts`.
- Crear un cliente inserta la fila y `cliente.crear` en `cola_operaciones` dentro de una única transacción. Funciona sin conexión y queda con estado `pendiente`.
- `src/sync/clientesSync.service.ts` envía la cola por `/sync/push`, aplica resultados idempotentes y descarga páginas de `/sync/cambios`.
- Editar exige conexión y usa `PATCH /clientes/{id}`. SQLite se actualiza solo después de una respuesta confirmada; una caída de red no crea una operación de cola.
- Si se pierde la respuesta del PATCH, `Comprobar y reintentar` ejecuta primero `/sync/cambios`: confirma el cambio si ya llegó al servidor o conserva el borrador para un reintento explícito.
- El perfil permite pausar o reactivar recordatorios mediante `PATCH /clientes/{id}` con `recordatorios_activos`. El interruptor solo cambia tras la confirmación del servidor; sin conexión se conserva visible y deshabilitado, sin crear una operación de cola.

## Teléfonos y duplicados

- El país inicial es Ecuador y puede cambiarse mediante la lista buscable de países.
- El formulario recibe el número nacional y guarda E.164 validado con `libphonenumber-js/max`.
- La búsqueda de duplicados es local, por coincidencia E.164 exacta y dentro de la cuenta activa. La persona puede abrir el registro existente o continuar.

## Interfaz del formulario

- Alta y edición comparten formulario; el encabezado de la lista coloca «Nuevo cliente» debajo del título para no superponerse al subtítulo.
- Nombre, teléfono, dirección y notas tienen marcador de ejemplo e icono dentro del campo.
- La validación se actualiza mientras se escribe: nombre obligatorio, teléfono válido para el país elegido y máximos de longitud. Editar sin cambios mantiene deshabilitado «Guardar cambios».
- Los mensajes distinguen falta de conexión antes del PATCH, resultado incierto y base local incompatible; el error genérico ya no oculta la causa.

## Persistencia y sesión

- La base se abre con `expo-sqlite` y `useSQLCipher: true`; la clave aleatoria se guarda en SecureStore.
- Las transacciones usan `withTransactionAsync()` sobre la conexión que recibió `PRAGMA key` y se serializan por cuenta con `conTransaccionLocal()`; `withExclusiveTransactionAsync()` abre otra conexión que no hereda la clave y falla con SQLCipher.
- Antes del esquema se comprueba `PRAGMA cipher_version`; un build sin SQLCipher informa `sqlcipher_no_disponible`.
- Una base plana de un build anterior o una clave distinta informa `base_local_incompatible` y no se borra automáticamente (D-12 pendiente).
- `estado_sync` conserva el dispositivo y el último cursor confirmado.
- Cerrar sesión con conexión sincroniza primero la cola (hasta 5 lotes de 100), la vuelve a consultar y solo revoca si quedó vacía. Si la sincronización falla, la sesión y los cambios se conservan; si el servidor rechazó una operación, el cierre queda bloqueado e indica cuántos cambios revisar.
- La lista de clientes muestra el estado de sincronización («Cambios sincronizados» / «Sincronizando cambios…»), permite «Sincronizar ahora» y, ante un fallo, ofrece «Reintentar sincronización» sin ocultar que los datos siguen guardados en el teléfono.

## Archivos principales

- `src/db/{baseDatos,clientes.repository}.ts`
- `src/sync/{clientesSync,precondicionesLogout}.service.ts`
- `src/services/clientes.service.ts`
- `src/features/clientes/{components,hooks,schemas}/`
- `app/(tabs)/clientes.tsx` y `app/clientes/**`
- `__tests__/rf-09*`, `__tests__/rf-11*`, `__tests__/rf-14*`, `__tests__/rf-04-logout-parcial.service.test.ts`

## Límites y validación pendiente

- SQLCipher no puede certificarse con Jest ni Expo Go: requiere development build y dispositivo.
- Falta integrar el flujo aprobado de recuperación cuando exista una base sin clave o SQLCipher rechace la clave; no se debe regenerar silenciosamente en ese caso.
- Esta etapa sincroniza solo clientes y no declara completos RF-46–RF-50 ni RF-04.
- RF-12 y RF-13 no muestran valores simulados: esperan RF-17, RF-22, RF-24 y RF-40. RF-14 queda parcial hasta que RF-41, RF-44 y RF-45 consuman la preferencia al generar y cancelar avisos.
