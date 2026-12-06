// RF-22: señal ligera entre la pantalla de registro y el detalle del crédito.
// Al confirmar un abono se vuelve al detalle y este muestra un aviso breve sin
// recargar la navegación ni pasar datos sensibles por la URL.
let abonoRegistrado = false;

export function marcarAbonoRegistrado(): void {
  abonoRegistrado = true;
}

export function consumirAbonoRegistrado(): boolean {
  const registrado = abonoRegistrado;
  abonoRegistrado = false;
  return registrado;
}
