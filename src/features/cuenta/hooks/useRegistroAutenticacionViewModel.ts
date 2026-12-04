import { useCallback } from 'react';

import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import {
  authService,
  type ResultadoConfirmacionVerificacion,
  type ResultadoRegistro,
  type ResultadoSolicitudVerificacion,
} from '@/services/auth.service';

// RF-01 CA1/CA6: la ruta compone el servicio sin exponer Axios a la pantalla.
export function useRegistroAutenticacionViewModel() {
  const solicitarCodigo = useCallback(
    (correo: string): Promise<ResultadoSolicitudVerificacion> =>
      authService.solicitarCodigoVerificacion(correo),
    [],
  );
  const confirmarCodigo = useCallback(
    (correo: string, codigo: string): Promise<ResultadoConfirmacionVerificacion> =>
      authService.confirmarCodigoVerificacion(correo, codigo),
    [],
  );
  const registrar = useCallback(
    (datos: RegistroForm): Promise<ResultadoRegistro> => authService.registrar(datos),
    [],
  );

  return { solicitarCodigo, confirmarCodigo, registrar };
}
