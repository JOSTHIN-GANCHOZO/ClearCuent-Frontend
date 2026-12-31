import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  autenticarDesbloqueoLocal,
  consultarDisponibilidadBloqueo,
  debeBloquearPorInactividad,
  estaAutenticandoBloqueoLocal,
  guardarConfigBloqueoLocal,
  leerConfigBloqueoLocal,
  leerOnboardingBloqueoVisto,
  marcarOnboardingBloqueoVisto,
  MINUTOS_INACTIVIDAD_DEFECTO,
  suscribirCambioConfigBloqueo,
  type ConfigBloqueoLocal,
} from '@/services/bloqueoLocal.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

export type PerfilResumenBloqueo = {
  id: string;
  nombre: string;
  negocio: string;
};

export function useBloqueoLocal(activo: boolean) {
  const [config, setConfig] = useState<ConfigBloqueoLocal>({
    habilitado: false,
    minutosInactividad: MINUTOS_INACTIVIDAD_DEFECTO,
  });
  const [bloqueado, setBloqueado] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [perfilResumen, setPerfilResumen] = useState<PerfilResumenBloqueo | null>(null);
  const [mostrarOnboarding, setMostrarOnboarding] = useState(false);
  const [inicializadoParaActivo, setInicializadoParaActivo] = useState(false);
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
    setPerfilResumen(null);
    setMostrarOnboarding(false);
  }, [limpiarTemporizador]);

  const recargarConfig = useCallback(
    async (bloquearSiHabilitado = true) => {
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
      setPerfilResumen({
        id: perfil.perfil.id,
        nombre: perfil.perfil.nombre,
        negocio: perfil.perfil.negocio,
      });
      const [cfg, disp, onboardingVisto] = await Promise.all([
        leerConfigBloqueoLocal(perfil.perfil.id),
        consultarDisponibilidadBloqueo(),
        leerOnboardingBloqueoVisto(perfil.perfil.id),
      ]);
      const habilitadoEfectivo = cfg.habilitado && disp.disponible;
      setConfig({ habilitado: habilitadoEfectivo, minutosInactividad: cfg.minutosInactividad });
      if (habilitadoEfectivo) {
        setMostrarOnboarding(false);
        ultimoUsoRef.current = Date.now();
        // Al guardar cambios desde Perfil ya se verificó biometría; no bloquear ni desmontar la pantalla actual.
        if (bloquearSiHabilitado) {
          setBloqueado(true);
        } else {
          setBloqueado(false);
        }
      } else {
        setBloqueado(false);
        limpiarTemporizador();
        setMostrarOnboarding(disp.disponible && !onboardingVisto);
      }
    },
    [activo, desactivarBloqueo, limpiarTemporizador],
  );

  useEffect(() => {
    let montado = true;
    const cargar = async () => {
      try {
        await Promise.resolve();
        if (montado) await recargarConfig(true);
      } finally {
        if (montado) setInicializadoParaActivo(activo);
      }
    };
    void cargar();
    const desuscribir = suscribirCambioConfigBloqueo(() => {
      void recargarConfig(false);
    });
    return () => {
      montado = false;
      desuscribir();
    };
  }, [activo, recargarConfig]);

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
        // El diálogo biométrico nativo de Android pasa AppState a inactive brevemente.
        if (estaAutenticandoBloqueoLocal()) return;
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

  const omitirOnboarding = useCallback(async () => {
    if (perfilResumen?.id) {
      await marcarOnboardingBloqueoVisto(perfilResumen.id);
    }
    setMostrarOnboarding(false);
  }, [perfilResumen]);

  const activarBloqueoOnboarding = useCallback(
    async (minutosInactividad: number): Promise<{ ok: boolean; error?: string }> => {
      if (!perfilResumen?.id) {
        return { ok: false, error: 'No pudimos identificar tu cuenta. Configúralo en Perfil.' };
      }
      const confirmado = await autenticarDesbloqueoLocal(
        'Confirma tu identidad para proteger ClearCuent',
      );
      if (!confirmado) {
        return {
          ok: false,
          error: 'No se confirmó tu identidad. Puedes intentarlo otra vez o activarlo luego en Perfil.',
        };
      }
      await marcarOnboardingBloqueoVisto(perfilResumen.id);
      await guardarConfigBloqueoLocal(perfilResumen.id, {
        habilitado: true,
        minutosInactividad,
      });
      setMostrarOnboarding(false);
      return { ok: true };
    },
    [perfilResumen],
  );

  const verificandoInicial = activo && !inicializadoParaActivo;

  return {
    habilitado: config.habilitado,
    bloqueado,
    verificando,
    verificandoInicial,
    error,
    perfilResumen,
    mostrarOnboarding,
    desbloquear,
    registrarInteraccion,
    omitirOnboarding,
    activarBloqueoOnboarding,
  };
}
