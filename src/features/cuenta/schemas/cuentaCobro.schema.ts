// RF-06: el esquema se expone también desde la ubicación compartida para que el
// servicio HTTP no dependa de `features/` (separación de capas).
export {
  cuentaCobroFormularioSchema,
  type CampoCuentaCobro,
  type DatosCuentaCobro,
} from '@/shared/cuentaCobro';
