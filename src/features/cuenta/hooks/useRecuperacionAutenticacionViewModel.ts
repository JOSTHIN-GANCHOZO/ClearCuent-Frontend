import { useCallback } from 'react';

import {
  authService,
  type ResultadoConfirmacionRecuperacion,
  type ResultadoRestablecimientoContrasena,
  type ResultadoSolicitudRecuperacion,
} from '@/services/auth.service';

// RF-03 CA1-CA4: compone la API en el ViewModel; la ruta y la vista no conocen Axios.
export function useRecuperacionAutenticacionViewModel() {
  const solicitar = useCallback(
    (correo: string): Promise<ResultadoSolicitudRecuperacion> =>
      authService.solicitarRecuperacion(correo),
    [],
  );
  const restablecer = useCallback(
    (
      comprobanteRecuperacion: string,
      nuevaContrasena: string,
      confirmarContrasena: string,
    ): Promise<ResultadoRestablecimientoContrasena> =>
      authService.restablecerContrasena(
        comprobanteRecuperacion,
        nuevaContrasena,
        confirmarContrasena,
      ),
    [],
  );
  const confirmar = useCallback(
    (correo: string, codigo: string): Promise<ResultadoConfirmacionRecuperacion> =>
      authService.confirmarCodigoRecuperacion(correo, codigo),
    [],
  );

  return { confirmar, solicitar, restablecer };
}
