export type EventoSesion =
  | { tipo: 'sesionRevocada' }
  | { tipo: 'requiereLogin'; limpiezaVerificada: boolean; origen?: 'logout' }
  | { tipo: 'errorLimpieza'; origen?: 'logout' }
  | { tipo: 'cierreIniciado' }
  | { tipo: 'cierreCancelado' }
  | { tipo: 'cierreSinConfirmar' };

type SuscriptorSesion = (evento: EventoSesion) => void;

const suscriptores = new Set<SuscriptorSesion>();

export function emitirSesionRevocada(): void {
  emitirEventoSesion({ tipo: 'sesionRevocada' });
}

export function emitirRequiereLogin(
  limpiezaVerificada: boolean,
  origen?: 'logout',
): void {
  emitirEventoSesion({ tipo: 'requiereLogin', limpiezaVerificada, origen });
}

export function emitirErrorLimpieza(origen?: 'logout'): void {
  emitirEventoSesion({ tipo: 'errorLimpieza', origen });
}

// RF-04: protege globalmente desde que la marca existe, antes del primer POST.
export function emitirCierreIniciado(): void {
  emitirEventoSesion({ tipo: 'cierreIniciado' });
}

// RF-04: solo libera tras verificar que la marca de logout ya no existe.
export function emitirCierreCancelado(): void {
  emitirEventoSesion({ tipo: 'cierreCancelado' });
}

// RF-04: con la marca activa y sin confirmación del servidor no se borra ni se navega.
export function emitirCierreSinConfirmar(): void {
  emitirEventoSesion({ tipo: 'cierreSinConfirmar' });
}

function emitirEventoSesion(evento: EventoSesion): void {
  suscriptores.forEach((suscriptor) => suscriptor(evento));
}

export function suscribirEventosSesion(suscriptor: SuscriptorSesion): () => void {
  suscriptores.add(suscriptor);
  return () => suscriptores.delete(suscriptor);
}
