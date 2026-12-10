import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, type ViewStyle } from 'react-native';

import { movimiento } from '@/shared/theme/tema';
import { useTema } from '@/shared/theme/TemaContext';

type OpcionesAparicion = {
  duracion?: number;
  retardo?: number;
  desdeY?: number;
  desdeEscala?: number;
};

type EstiloAnimado = Animated.AnimatedProps<{ style: ViewStyle }>['style'];

// Entrada fade + translateY/scale reutilizable. Respeta "Reducir movimiento":
// en ese modo el contenido aparece sin desplazamiento ni escala.
export function useAparicion({
  duracion = movimiento.entrada,
  retardo = 0,
  desdeY = 8,
  desdeEscala = 1,
}: OpcionesAparicion = {}) {
  const { movimientoReducido } = useTema();
  // useState en lugar de useRef: React 19 prohíbe leer refs durante el render.
  const [progreso] = useState(() => new Animated.Value(0));

  const ejecutar = useCallback(() => {
    progreso.setValue(0);
    if (movimientoReducido) {
      progreso.setValue(1);
      return;
    }
    Animated.timing(progreso, {
      delay: retardo,
      duration: duracion,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [duracion, movimientoReducido, progreso, retardo]);

  useEffect(() => {
    ejecutar();
  }, [ejecutar]);

  const estilo: EstiloAnimado = {
    opacity: progreso,
    transform: [
      {
        translateY: progreso.interpolate({
          inputRange: [0, 1],
          outputRange: [desdeY, 0],
        }),
      },
      {
        scale: progreso.interpolate({
          inputRange: [0, 1],
          outputRange: [desdeEscala, 1],
        }),
      },
    ],
  };

  return { estilo, reiniciar: ejecutar };
}

// Feedback de pulsación: escala 1 -> 0.97 (botones) o 0.98 (tarjetas).
export function useEscalaPresion(escala = 0.97) {
  const { movimientoReducido } = useTema();
  const [valor] = useState(() => new Animated.Value(1));

  const alPresionar = useCallback(() => {
    if (movimientoReducido) return;
    Animated.timing(valor, {
      duration: 90,
      easing: Easing.out(Easing.quad),
      toValue: escala,
      useNativeDriver: true,
    }).start();
  }, [escala, movimientoReducido, valor]);

  const alSoltar = useCallback(() => {
    if (movimientoReducido) return;
    Animated.timing(valor, {
      duration: 120,
      easing: Easing.out(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [movimientoReducido, valor]);

  return { estilo: { transform: [{ scale: valor }] }, alPresionar, alSoltar };
}

// Pulso suave del icono activo del navbar: 1 -> 0.94 -> 1.05 -> 1.
export function usePulsoActivo(activo: boolean) {
  const { movimientoReducido } = useTema();
  const [valor] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!activo || movimientoReducido) {
      valor.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.timing(valor, {
        duration: 90,
        easing: Easing.out(Easing.quad),
        toValue: 0.94,
        useNativeDriver: true,
      }),
      Animated.spring(valor, {
        damping: 8,
        mass: 0.6,
        stiffness: 180,
        toValue: 1.05,
        useNativeDriver: true,
      }),
      Animated.spring(valor, {
        damping: 12,
        mass: 0.5,
        stiffness: 200,
        toValue: 1,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activo, movimientoReducido, valor]);

  return { transform: [{ scale: valor }] };
}

// Crossfade de valores (importes/filtros): el contenido nuevo entra en fade corto.
export function useCrossfade(llave: string | number) {
  const [progreso] = useState(() => new Animated.Value(1));

  useEffect(() => {
    progreso.setValue(0);
    Animated.timing(progreso, {
      duration: movimiento.rapido,
      easing: Easing.out(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [llave, progreso]);

  return { opacity: progreso };
}

// Sacudida breve para errores de validación (180-240 ms).
export function useSacudida() {
  const { movimientoReducido } = useTema();
  const [valor] = useState(() => new Animated.Value(0));

  const sacudir = useCallback(() => {
    if (movimientoReducido) return;
    valor.setValue(0);
    Animated.sequence([
      Animated.timing(valor, { duration: 45, toValue: 1, useNativeDriver: true }),
      Animated.timing(valor, { duration: 55, toValue: -1, useNativeDriver: true }),
      Animated.timing(valor, { duration: 55, toValue: 0.6, useNativeDriver: true }),
      Animated.timing(valor, { duration: 55, toValue: 0, useNativeDriver: true }),
    ]).start();
  }, [movimientoReducido, valor]);

  const estilo: EstiloAnimado = {
    transform: [
      {
        translateX: valor.interpolate({
          inputRange: [-1, 0, 1],
          outputRange: [-6, 0, 6],
        }),
      },
    ],
  };

  return { sacudir, estilo };
}
