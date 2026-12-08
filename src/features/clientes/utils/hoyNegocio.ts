import { format } from 'date-fns';

import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';

// RES-08/RN 5.2.7: "hoy" en la zona horaria de la cuenta para RF-13. Se obtiene
// offline del perfil persistido; sin perfil se usa la fecha del dispositivo.
export async function obtenerHoyNegocio(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Sin perfil disponible se conserva la fecha del dispositivo como respaldo.
  }
  return format(new Date(), 'yyyy-MM-dd');
}
