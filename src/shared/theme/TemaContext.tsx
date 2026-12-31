import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import {
  paletaClara,
  paletaOscura,
  sombras,
  type ModoResuelto,
  type PaletaTema,
  type PreferenciaTema,
} from '@/shared/theme/tema';

const CLAVE_PREFERENCIA = 'clearcuent.tema';

type ValorTema = {
  modo: PreferenciaTema;
  modoResuelto: ModoResuelto;
  tema: PaletaTema;
  sombra: ReturnType<typeof sombras>;
  movimientoReducido: boolean;
  cambiarModo: (modo: PreferenciaTema) => void;
};

const valorPorDefecto: ValorTema = {
  modo: 'sistema',
  modoResuelto: 'claro',
  tema: paletaClara,
  sombra: sombras(paletaClara),
  movimientoReducido: false,
  cambiarModo: () => undefined,
};

const ContextoTema = createContext<ValorTema>(valorPorDefecto);

function esPreferencia(valor: string | null): valor is PreferenciaTema {
  return valor === 'claro' || valor === 'oscuro' || valor === 'sistema';
}

export function ProveedorTema({ children }: { children: ReactNode }) {
  const esquemaSistema = useColorScheme();
  const [modo, setModo] = useState<PreferenciaTema>('sistema');
  const [temaCargado, setTemaCargado] = useState(false);
  const [movimientoReducido, setMovimientoReducido] = useState(false);

  // Preferencia guardada en SecureStore (tokens móviles); no es un secreto, pero
  // se mantiene fuera de componentes y sobrevive reinicios.
  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const guardado = await SecureStore.getItemAsync(CLAVE_PREFERENCIA);
        if (activo && esPreferencia(guardado)) setModo(guardado);
      } catch {
        // Sin almacenamiento disponible se conserva 'sistema'.
      } finally {
        if (activo) setTemaCargado(true);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  // Preferencia del sistema de "Reducir movimiento".
  useEffect(() => {
    let activo = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((valor) => {
        if (activo) setMovimientoReducido(valor);
      })
      .catch(() => undefined);
    const suscripcion = AccessibilityInfo.addEventListener('reduceMotionChanged', (valor) => {
      if (activo) setMovimientoReducido(valor);
    });
    return () => {
      activo = false;
      suscripcion.remove();
    };
  }, []);

  const cambiarModo = useCallback((siguiente: PreferenciaTema) => {
    setModo(siguiente);
    void SecureStore.setItemAsync(CLAVE_PREFERENCIA, siguiente).catch(() => undefined);
  }, []);

  const modoResuelto: ModoResuelto =
    modo === 'sistema' ? (esquemaSistema === 'dark' ? 'oscuro' : 'claro') : modo;

  const valor = useMemo<ValorTema>(() => {
    const tema = modoResuelto === 'oscuro' ? paletaOscura : paletaClara;
    return {
      modo,
      modoResuelto,
      tema,
      sombra: sombras(tema),
      movimientoReducido,
      cambiarModo,
    };
  }, [cambiarModo, modo, modoResuelto, movimientoReducido]);

  if (!temaCargado) return null;

  return <ContextoTema.Provider value={valor}>{children}</ContextoTema.Provider>;
}

export function useTema(): ValorTema {
  return useContext(ContextoTema);
}

// Atajo para componentes que solo necesitan los colores.
export function useColores(): PaletaTema {
  return useContext(ContextoTema).tema;
}
