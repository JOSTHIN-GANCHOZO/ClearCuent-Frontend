import { z } from 'zod';

// RF-48: espejo local y mínimo del contrato `/sync` v1 (no importa backend). Sirve
// para descartar operaciones que el servidor rechazaría por forma antes de enviarlas,
// sin reinterpretar ni "arreglar" los datos ya guardados en la cola.

// RN 5.2.7: fecha de negocio `YYYY-MM-DD` en la zona de la cuenta y día real del
// calendario. Se reutiliza la misma comprobación que el resto de esquemas móviles.
function esFechaNegocioValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

const fechaNegocio = z.string().refine(esFechaNegocioValida, 'fecha_invalida');
const uuid = z.string().uuid();
const enteroPositivo = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// La columna `cantidad` es INTEGER (máx. 2147483647); acotarla evita un rechazo del servidor.
const cantidadItem = z.number().int().positive().max(2147483647);
const codigoProvisional = z.string().regex(/^P-\d{6}$/);

const itemVentaSchema = z
  .object({
    id: uuid,
    concepto: z.string().trim().min(1).max(160),
    cantidad: cantidadItem,
    precio_unitario: enteroPositivo,
    producto_id: uuid.optional(),
  })
  .strict();

const cuotaVentaSchema = z
  .object({
    id: uuid,
    numero: z.number().int().min(1).max(12),
    fecha_vencimiento: fechaNegocio,
    monto: enteroPositivo,
  })
  .strict();

const pagoInicialSchema = z
  .object({
    id: uuid,
    monto: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    metodo_pago: z.enum(['efectivo', 'transferencia']),
    referencia: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const pagoContadoSchema = z
  .object({
    id: uuid,
    metodo_pago: z.enum(['efectivo', 'transferencia']),
    referencia: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

const clienteCrearSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    telefono: z.string().trim().min(1).max(32),
    direccion: z.string().trim().min(1).max(300).nullable().optional(),
    notas: z.string().trim().min(1).max(1000).nullable().optional(),
    limite_credito: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  })
  .strict();

const ventaCreditoSchema = z
  .object({
    modalidad: z.literal('credito'),
    fecha: fechaNegocio,
    items: z.array(itemVentaSchema).min(1),
    total: enteroPositivo,
    cliente_id: uuid,
    numero_cuotas: z.number().int().min(1).max(12),
    frecuencia: z.enum(['semanal', 'quincenal', 'mensual']),
    fecha_primera_cuota: fechaNegocio,
    cuotas: z.array(cuotaVentaSchema).min(1).max(12),
    pago_inicial: pagoInicialSchema.optional(),
    codigo_provisional: codigoProvisional.optional(),
  })
  .strict();

const ventaContadoSchema = z
  .object({
    modalidad: z.literal('contado'),
    fecha: fechaNegocio,
    items: z.array(itemVentaSchema).min(1),
    total: enteroPositivo,
    pago: pagoContadoSchema,
    cliente_id: uuid.nullable().optional(),
    codigo_provisional: codigoProvisional.optional(),
  })
  .strict();

const abonoCrearSchema = z
  .object({
    venta_id: uuid,
    monto: enteroPositivo,
    fecha: fechaNegocio,
    metodo_pago: z.enum(['efectivo', 'transferencia']),
    referencia: z.string().trim().min(1).max(120).optional(),
    codigo_provisional: codigoProvisional.optional(),
  })
  .strict();

const egresoCrearSchema = z
  .object({
    tipo: z.enum(['gasto', 'inversion']),
    concepto: z.string().trim().min(1).max(160),
    monto: enteroPositivo,
    fecha: fechaNegocio,
  })
  .strict();

const egresoAnularSchema = z
  .object({
    motivo: z.string().trim().min(1).max(500),
  })
  .strict();

const ventaAnularSchema = z
  .object({
    motivo: z.string().trim().min(1).max(500),
  })
  .strict();

const abonoAnularSchema = z
  .object({
    motivo: z.string().trim().min(1).max(500),
  })
  .strict();

const ventaCrearSchema = z.discriminatedUnion('modalidad', [ventaCreditoSchema, ventaContadoSchema]);

function esquemaPorTipo(tipo: string): z.ZodTypeAny | null {
  switch (tipo) {
    case 'cliente.crear':
      return clienteCrearSchema;
    case 'venta.crear':
      return ventaCrearSchema;
    case 'abono.crear':
      return abonoCrearSchema;
    case 'egreso.crear':
      return egresoCrearSchema;
    case 'egreso.anular':
      return egresoAnularSchema;
    case 'venta.anular':
      return ventaAnularSchema;
    case 'abono.anular':
      return abonoAnularSchema;
    default:
      return null;
  }
}

export type ValidacionOperacionLocal =
  | { valida: true }
  | { valida: false; motivo: string };

// RF-48: el sobre también forma parte del contrato; un UUID o `creado_en` inválidos hacen
// que el backend rechace el lote completo, así que se detectan antes de enviarlo.
const sobreOperacionSchema = z.object({
  id_operacion: uuid,
  entidad_id: uuid,
  creado_en: z.string().datetime({ offset: true }),
});

export function validarSobreOperacion(sobre: {
  id_operacion: string;
  entidad_id: string;
  creado_en: string;
}): ValidacionOperacionLocal {
  const resultado = sobreOperacionSchema.safeParse(sobre);
  if (resultado.success) return { valida: true };
  const primer = resultado.error.issues[0];
  const campo = primer?.path.join('.') || 'sobre';
  return {
    valida: false,
    motivo: `operacion_invalida: ${campo} (${primer?.message ?? 'invalido'})`.slice(0, 200),
  };
}

// RF-48: el motivo cita solo el campo y la regla incumplida, nunca los datos
// personales ni importes de la operación.
export function validarOperacionLocal(tipo: string, datos: unknown): ValidacionOperacionLocal {
  const esquema = esquemaPorTipo(tipo);
  if (!esquema) return { valida: false, motivo: `tipo_desconocido: ${tipo}`.slice(0, 200) };
  const resultado = esquema.safeParse(datos);
  if (resultado.success) return { valida: true };
  const primer = resultado.error.issues[0];
  const campo = primer?.path.join('.') || 'datos';
  const detalle = primer?.message ?? 'invalido';
  return { valida: false, motivo: `operacion_invalida: ${campo} (${detalle})`.slice(0, 200) };
}
