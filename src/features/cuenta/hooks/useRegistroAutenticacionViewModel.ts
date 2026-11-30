import { useCallback } from 'react';

import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { authService, type ResultadoRegistro } from '@/services/auth.service';

// RF-01 CA1: la ruta compone el servicio sin exponer Axios a la pantalla.
export function useRegistroAutenticacionViewModel() {
  const registrar = useCallback(
    (datos: RegistroForm): Promise<ResultadoRegistro> => authService.registrar(datos),
    [],
  );

  return { registrar };
}
