import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  aceptarYTransferirControlAWeb,
  consultarEstadoControlServidor,
  enviarColaPendienteAConciliacion,
  obtenerEstadoControlLocal,
  rechazarSolicitudWebMovil,
  recuperarControlEnCelular,
  type EstadoControlLocal,
} from '@/services/controlOperaciones.service';
import { seleccionarCuentaGoogle } from '@/services/googleSignIn.service';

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
        } catch (errRec: unknown) {
          const serverMsg = (
            errRec as { response?: { data?: { error?: { mensaje?: string } } } }
          )?.response?.data?.error?.mensaje;
          if (serverMsg) {
            setError(serverMsg);
          } else {
            setError('No pudimos completar la devolución del control. Reintenta.');
          }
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
          res.pendientesSinResolver === 1
            ? 'Queda una venta o movimiento por revisar. Resuélvelo para continuar desde la computadora.'
            : `Quedan ${res.pendientesSinResolver} movimientos por revisar. Resuélvelos para continuar desde la computadora.`,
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      const serverMsg = (err as { response?: { data?: { error?: { mensaje?: string } } } })?.response
        ?.data?.error?.mensaje;
      if (serverMsg) {
        setError(serverMsg);
      } else if (msg === 'sync_sinConexion') {
        setError('Sin conexión a internet. Conéctate para recuperar el control.');
      } else if (msg === 'sync_sesion') {
        setError('Tu sesión expiró. Inicia sesión nuevamente para continuar.');
      } else if (msg === 'sync_parcial') {
        setError('No se pudo completar la descarga de cambios desde la web. Reintenta.');
      } else {
        setError('No pudimos recuperar el control. Verifica tu conexión e intenta de nuevo.');
      }
    } finally {
      enProgresoRef.current = false;
      setProcesando(false);
    }
  }, []);

  const enviarPendientesAConciliacion = useCallback(
    async (credencial: string | { contrasena?: string; id_token_google?: string }) => {
      setProcesando(true);
      setError(null);
      try {
        const payload =
          typeof credencial === 'string' ? { contrasena: credencial } : credencial;
        const res = await enviarColaPendienteAConciliacion(payload);
        return { ok: true, enviados: res.enviados };
      } catch (err: unknown) {
        const serverMsg = (err as { response?: { data?: { error?: { mensaje?: string } } } })
          ?.response?.data?.error?.mensaje;
        const msg = serverMsg ?? 'No pudimos enviar tus pendientes a conciliación.';
        setError(msg);
        return { ok: false, enviados: 0, mensaje: msg };
      } finally {
        setProcesando(false);
      }
    },
    [],
  );

  const enviarPendientesConGoogle = useCallback(async () => {
    setProcesando(true);
    setError(null);
    try {
      const seleccion = await seleccionarCuentaGoogle();
      if (seleccion.tipo === 'cancelado') {
        return { ok: false, enviados: 0, mensaje: 'Se canceló la verificación con Google.' };
      }
      if (seleccion.tipo !== 'exito') {
        const msg = 'No pudimos verificar tu cuenta con Google en este momento.';
        setError(msg);
        return { ok: false, enviados: 0, mensaje: msg };
      }
      const res = await enviarColaPendienteAConciliacion({ id_token_google: seleccion.idToken });
      return { ok: true, enviados: res.enviados };
    } catch (err: unknown) {
      const serverMsg = (err as { response?: { data?: { error?: { mensaje?: string } } } })
        ?.response?.data?.error?.mensaje;
      const msg = serverMsg ?? 'No pudimos enviar tus pendientes a conciliación.';
      setError(msg);
      return { ok: false, enviados: 0, mensaje: msg };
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
    enviarPendientesAConciliacion,
    enviarPendientesConGoogle,
  };
}
