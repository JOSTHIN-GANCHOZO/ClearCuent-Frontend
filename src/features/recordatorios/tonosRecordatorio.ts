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
      '*{negocio}*\n*Recordatorio de pago*\n\nHola *{cliente}*, te saludamos cordialmente. Te recordamos tu cuota #{cuota}:\n\n• *Monto:* {saldo}\n• *Vencimiento:* {fecha}\n\n*Puedes transferir a:*\n{cuentas}\n\n¡Muchas gracias!',
  },
  {
    clave: 'directo',
    titulo: 'Directo',
    descripcion: 'Claro, breve y al punto',
    plantilla:
      '*{negocio}*\n*Recordatorio de pago*\n\nHola *{cliente}*, tienes pendiente la cuota #{cuota}:\n\n• *Monto:* {saldo}\n• *Vencimiento:* {fecha}\n\n*Datos para pago:*\n{cuentas}',
  },
  {
    clave: 'formal',
    titulo: 'Formal',
    descripcion: 'Tono profesional y respetuoso',
    plantilla:
      '*{negocio}*\n*Recordatorio de pago*\n\nEstimado(a) *{cliente}*, le recordamos amablemente su cuota #{cuota}:\n\n• *Monto:* {saldo}\n• *Vencimiento:* {fecha}\n\n*Cuentas habilitadas:*\n{cuentas}\n\nAgradecemos su puntualidad.',
  },
];

export function previsualizarPlantillaRecordatorio(
  plantilla: string,
  nombreNegocio = 'Mi Negocio',
): string {
  const base = plantilla.includes('{negocio}')
    ? plantilla
    : `*{negocio}*\n*Recordatorio de pago*\n\n${plantilla}`;
  return base
    .replace(/\{negocio\}/g, nombreNegocio)
    .replace(/\{cliente\}/g, 'María López')
    .replace(/\{saldo\}/g, '$25,00')
    .replace(/\{cuota\}/g, '2')
    .replace(/\{fecha\}/g, '28/12/2026')
    .replace(/\{cuentas\}/g, '1. Banco Pichincha (Ahorros) - 2201234567');
}
