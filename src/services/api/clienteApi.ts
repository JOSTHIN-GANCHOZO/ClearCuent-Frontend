import { create, type AxiosInstance } from 'axios';

import { obtenerUrlApi } from '@/services/api/configuracionApi';

export function crearClienteApi(): AxiosInstance {
  // RF-02: validar la configuración antes de permitir cualquier solicitud de autenticación.
  const urlApi = obtenerUrlApi();
  return create({
    baseURL: urlApi.origin,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  });
}
