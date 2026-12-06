// Iniciales visibles del cliente para avatares de lista y formulario.
export const inicialesNombre = (nombre: string): string => {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '?';
  const primera = palabras[0]?.[0] ?? '';
  const ultima = palabras.length > 1 ? (palabras[palabras.length - 1]?.[0] ?? '') : '';
  return `${primera}${ultima}`.toLocaleUpperCase('es-EC');
};
