import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  autenticarDesbloqueoLocal,
  consultarDisponibilidadBloqueo,
  debeBloquearPorInactividad,
  leerConfigBloqueoLocal,
  MINUTOS_INACTIVIDAD_DEFECTO,
  suscribirCambioConfigBloqueo,
  type ConfigBloqueoLocal,
} from '@/services/bloqueoLocal.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

export function useBloqueoLocal(activo: boolean) {
  const [config, setConfig] = useState<ConfigBloqueoLocal>({
    habilitado: false,
    minutosInactividad: MINUTOS_INACTIVIDAD_DEFECTO,
  });
  const [bloqueado, setBloqueado] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ultimoUsoRef = useRef(0);
  const estadoAppRef = useRef<string>(AppState.currentState ?? 'active');
  const temporizadorRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const limpiarTemporizador = useCallback(() => {
    if (temporizadorRef.current) {
      clearTimeout(temporizadorRef.current);
      temporizadorRef.current = null;
    }
  }, []);

  const programarInactividad = useCallback(
    (habilitado: boolean, minutos: number) => {
      limpiarTemporizador();
      if (!activo || !habilitado) return;
      temporizadorRef.current = setTimeout(() => {
        setBloqueado(true);
      }, Math.max(1, minutos) * 60_000);
    },
    [activo, limpiarTemporizador],
  );

  const desactivarBloqueo = useCallback(() => {
    setConfig({ habilitado: false, minutosInactividad: MINUTOS_INACTIVIDAD_DEFECTO });
    setBloqueado(false);
    limpiarTemporizador();
  }, [limpiarTemporizador]);

  const recargarConfig = useCallback(async () => {
    if (!activo) {
      desactivarBloqueo();
      return;
    }
    const perfil =
      typeof obtenerPerfilSeguro === 'function'
        ? await obtenerPerfilSeguro().catch(() => null)
        : null;
    if (!perfil || perfil.tipo !== 'perfil') {
      desactivarBloqueo();
      return;
    }
    const [cfg, disp] = await Promise.all([
      leerConfigBloqueoLocal(perfil.perfil.id),
      consultarDisponibilidadBloqueo(),
    ]);
    const habilitadoEfectivo = cfg.habilitado && disp.disponible;
    setConfig({ habilitado: habilitadoEfectivo, minutosInactividad: cfg.minutosInactividad });
    if (habilitadoEfectivo) {
      ultimoUsoRef.current = Date.now();
      setBloqueado(true);
    } else {
      setBloqueado(false);
      limpiarTemporizador();
    }
  }, [activo, desactivarBloqueo, limpiarTemporizador]);

  useEffect(() => {
    let montado = true;
    const cargar = async () => {
      await Promise.resolve();
      if (montado) await recargarConfig();
    };
    void cargar();
    const desuscribir = suscribirCambioConfigBloqueo(() => {
      void recargarConfig();
    });
    return () => {
      montado = false;
      desuscribir();
    };
  }, [recargarConfig]);

  const desbloquear = useCallback(async () => {
    setVerificando(true);
    setError(null);
    try {
      const ok = await autenticarDesbloqueoLocal();
      if (ok) {
        ultimoUsoRef.current = Date.now();
        setBloqueado(false);
        programarInactividad(config.habilitado, config.minutosInactividad);
      } else {
        setError('No se pudo verificar tu identidad. Intenta nuevamente.');
      }
      return ok;
    } finally {
      setVerificando(false);
    }
  }, [config.habilitado, config.minutosInactividad, programarInactividad]);

  const registrarInteraccion = useCallback(() => {
    if (!activo || !config.habilitado || bloqueado) return;
    ultimoUsoRef.current = Date.now();
    programarInactividad(config.habilitado, config.minutosInactividad);
  }, [activo, bloqueado, config.habilitado, config.minutosInactividad, programarInactividad]);

  useEffect(() => {
    if (!activo || !config.habilitado) return undefined;

    const sub = AppState.addEventListener('change', (siguiente: string) => {
      const previo = estadoAppRef.current;
      estadoAppRef.current = siguiente;
      if (siguiente === 'background' || siguiente === 'inactive') {
        ultimoUsoRef.current = Date.now();
        limpiarTemporizador();
        setBloqueado(true);
        return;
      }
      if (siguiente === 'active' && previo !== 'active') {
        if (
          bloqueado ||
          debeBloquearPorInactividad(
            ultimoUsoRef.current,
            Date.now(),
            config.minutosInactividad,
          )
        ) {
          setBloqueado(true);
        }
      }
    });

    return () => {
      sub.remove();
      limpiarTemporizador();
    };
  }, [
    activo,
    bloqueado,
    config.habilitado,
    config.minutosInactividad,
    limpiarTemporizador,
  ]);

  return {
    habilitado: config.habilitado,
    bloqueado,
    verificando,
    error,
    desbloquear,
    registrarInteraccion,
  };
}
