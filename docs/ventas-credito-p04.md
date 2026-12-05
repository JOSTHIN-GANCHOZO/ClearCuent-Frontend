# P04: registro móvil de venta a crédito

La implementación de RF-15, RF-17 y RF-18 incorpora un asistente de cinco pasos: cliente, ítems manuales, condiciones del crédito, cronograma y confirmación. Permite buscar un cliente o crearlo y regresar seleccionado. La fecha de venta se toma como la fecha de negocio actual y la primera cuota usa el selector nativo de fecha.

El cálculo local usa centavos enteros, de 1 a 12 cuotas, frecuencias semanal, quincenal o mensual y deja el residuo en la última cuota. El pago inicial cero no forma parte de la operación; un valor positivo exige método de pago, permite referencia de transferencia y debe ser menor al total.

La confirmación crea UUID para venta, operación, ítems, cuotas y pago inicial. Venta, dependencias y cola `venta.crear` se guardan en una transacción SQLite. La sincronización empuja operaciones pendientes, aplica la respuesta recalculada por el servidor y descarga clientes, ventas, ítems, cuotas, abonos y aplicaciones antes de avanzar el cursor comercial único.

La pantalla evita confirmaciones simultáneas, muestra validación inmediata y reduce las animaciones cuando el sistema activa Reduce Motion. RF-16, catálogo, comprobantes, abonos posteriores y recordatorios no forman parte de esta entrega.

Validación local: lint y typecheck correctos; suite completa con 42 suites y 434 pruebas. Permanecen pendientes la prueba en development build, la evidencia SQLCipher, la sincronización HTTPS real y la revisión independiente A6 final.
