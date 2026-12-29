import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import {
  aceptarYTransferirControlAWeb,
  consultarEstadoControlServidor,
  obtenerEstadoControlLocal,
  rechazarSolicitudWebMovil,
  recuperarControlEnCelular,
  type EstadoControlLocal,
} from '@/services/controlOperaciones.service';

export function useControlOperaciones() {
  const [estado, setEstado] = useState<EstadoControlLocal | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const local = await obtenerEstadoControlLocal();
      setEstado(local);
      const remoto = await consultarEstadoControlServidor();
      setEstado(remoto);
      setError(null);
    } catch {
      // Sin red: se conserva el último estado local persistido en SQLite cifrado.
    }
  }, []);

  useEffect(() => {
    void cargar();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void cargar();
    });
    const timer = setInterval(() => void cargar(), 20000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [cargar]);

  const aceptarSolicitud = useCallback(async () => {
    if (!estado?.solicitudId) return;
    setProcesando(true);
    setError(null);
    try {
      const res = await aceptarYTransferirControlAWeb(estado.solicitudId);
      setEstado(res.estado);
      if (res.pendientesSinResolver > 0) {
        setError(
          `Quedan ${res.pendientesSinResolver} movimientos pendientes de sincronizar. Reintenta con conexión.`,
        );
      }
    } catch {
      setError('No pudimos confirmar el cambio. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setProcesando(false);
    }
  }, [estado?.solicitudId]);

  const rechazarSolicitud = useCallback(async () => {
    if (!estado?.solicitudId) return;
    setProcesando(true);
    setError(null);
    try {
      setEstado(await rechazarSolicitudWebMovil(estado.solicitudId));
    } catch {
      setError('No pudimos rechazar la solicitud. Intenta de nuevo.');
    } finally {
      setProcesando(false);
    }
  }, [estado?.solicitudId]);

  const recuperarControl = useCallback(async () => {
    setProcesando(true);
    setError(null);
    try {
      setEstado(await recuperarControlEnCelular());
    } catch {
      setError('Debes sincronizar completamente con conexión para recuperar el control.');
    } finally {
      setProcesando(false);
    }
  }, []);

  return {
    estado,
    procesando,
    error,
    recargar: cargar,
    aceptarSolicitud,
    rechazarSolicitud,
    recuperarControl,
  };
}
