export type TonoRecordatorio = {
  clave: 'amable' | 'directo' | 'formal';
  titulo: string;
  descripcion: string;
  plantilla: string;
};

export const TONOS_RECORDATORIO: readonly TonoRecordatorio[] = [
  {
    clave: 'amable',
    titulo: 'Amable',
    descripcion: 'Cercano y cordial para clientes frecuentes',
    plantilla:
      'Hola {cliente}, te saludamos cordialmente. Te recordamos que tu cuota #{cuota} por {saldo} vence el {fecha}.\n\nPuedes transferir a:\n{cuentas}\n\n¡Muchas gracias!',
  },
  {
    clave: 'directo',
    titulo: 'Directo',
    descripcion: 'Claro, breve y al punto',
    plantilla:
      'Hola {cliente}, tienes pendiente la cuota #{cuota} por {saldo} (vence el {fecha}).\n\nDatos para pago:\n{cuentas}',
  },
  {
    clave: 'formal',
    titulo: 'Formal',
    descripcion: 'Tono profesional y respetuoso',
    plantilla:
      'Estimado(a) {cliente}, le recordamos amablemente que su cuota #{cuota} por un valor de {saldo} tiene fecha de vencimiento el {fecha}.\n\nCuentas habilitadas:\n{cuentas}\n\nAgradecemos su puntualidad.',
  },
];

export function previsualizarPlantillaRecordatorio(plantilla: string): string {
  return plantilla
    .replace(/\{cliente\}/g, 'María López')
    .replace(/\{saldo\}/g, '$25,00')
    .replace(/\{cuota\}/g, '2')
    .replace(/\{fecha\}/g, '28/12/2026')
    .replace(/\{cuentas\}/g, '1. Banco Pichincha (Ahorros) - 2201234567');
}
