import { create, type AxiosInstance } from 'axios';

import { obtenerUrlApi } from '@/services/api/configuracionApi';

export function crearClienteApi(): AxiosInstance {
  // RF-02: validar la configuración antes de permitir cualquier solicitud de autenticación.
  const urlApi = obtenerUrlApi();
  return create({
    baseURL: urlApi.origin,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    // RF-49: un límite de espera evita que la sincronización quede colgada ante una
    // red intermitente; Axios lo marca como ECONNABORTED y el coordinador lo trata como timeout.
    timeout: 15_000,
  });
}
