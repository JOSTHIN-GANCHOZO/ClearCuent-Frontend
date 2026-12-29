import { useCallback, useEffect, useRef, useState } from 'react';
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
  const enProgresoRef = useRef(false);

  const cargar = useCallback(async () => {
    if (enProgresoRef.current) return;
    try {
      const local = await obtenerEstadoControlLocal();
      setEstado(local);
      const remoto = await consultarEstadoControlServidor();
      if (remoto.estado === 'devolucion_en_curso') {
        enProgresoRef.current = true;
        setProcesando(true);
        try {
          const activado = await recuperarControlEnCelular();
          setEstado(activado);
          setError(null);
          return;
        } finally {
          enProgresoRef.current = false;
          setProcesando(false);
        }
      }
      setEstado(remoto);
      setError(null);
    } catch {
      // Sin red: se conserva el último estado local persistido en SQLite cifrado.
    }
  }, []);

  useEffect(() => {
    const inicio = setTimeout(() => {
      void cargar();
    }, 0);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void cargar();
    });
    const timer = setInterval(() => void cargar(), 5000);
    return () => {
      clearTimeout(inicio);
      sub.remove();
      clearInterval(timer);
    };
  }, [cargar]);

  const solicitudId = estado?.solicitudId ?? null;

  const aceptarSolicitud = useCallback(async () => {
    if (!solicitudId) return;
    setProcesando(true);
    setError(null);
    try {
      const res = await aceptarYTransferirControlAWeb(solicitudId);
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
  }, [solicitudId]);

  const rechazarSolicitud = useCallback(async () => {
    if (!solicitudId) return;
    setProcesando(true);
    setError(null);
    try {
      setEstado(await rechazarSolicitudWebMovil(solicitudId));
    } catch {
      setError('No pudimos rechazar la solicitud. Intenta de nuevo.');
    } finally {
      setProcesando(false);
    }
  }, [solicitudId]);

  const recuperarControl = useCallback(async () => {
    if (enProgresoRef.current) return;
    enProgresoRef.current = true;
    setProcesando(true);
    setError(null);
    try {
      setEstado(await recuperarControlEnCelular());
    } catch {
      setError('Debes sincronizar completamente con conexión para recuperar el control.');
    } finally {
      enProgresoRef.current = false;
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
