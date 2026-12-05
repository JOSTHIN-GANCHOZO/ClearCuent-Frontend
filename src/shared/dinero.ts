const formateador = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

export const formatearDinero = (centavos: number): string => formateador.format(centavos / 100);

export function textoACentavos(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(limpio)) return null;
  const [enteros, decimales = ''] = limpio.split('.');
  const valor = Number(enteros) * 100 + Number(decimales.padEnd(2, '0'));
  return Number.isSafeInteger(valor) ? valor : null;
}
