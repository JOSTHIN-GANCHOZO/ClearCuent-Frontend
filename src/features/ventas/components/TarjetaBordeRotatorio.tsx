import { type ReactNode, useEffect, useId, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { radios } from '@/shared/theme/tema';

type Props = {
  activo: boolean;
  colorBase: string;
  colorBrillo: string;
  desfaseInicial?: number;
  children: ReactNode;
};

/** Envuelve una tarjeta con un borde sutil que rota de forma continua y natural. */
export function TarjetaBordeRotatorio({
  activo,
  colorBase,
  colorBrillo,
  desfaseInicial = 0,
  children,
}: Props) {
  const gradId = `borde-rot-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const progreso = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!activo) {
      progreso.setValue(0);
      return;
    }

    progreso.setValue(0);
    const animacion = Animated.loop(
      Animated.timing(progreso, {
        duration: 5200,
        easing: Easing.linear,
        isInteraction: false,
        toValue: 1,
        useNativeDriver: true,
      }),
    );

    animacion.start();
    return () => animacion.stop();
  }, [activo, progreso]);

  const gradosInicio = `${desfaseInicial}deg`;
  const gradosFin = `${desfaseInicial + 360}deg`;
  const rotacion = progreso.interpolate({
    inputRange: [0, 1],
    outputRange: [gradosInicio, gradosFin],
  });

  return (
    <View style={[styles.marco, { backgroundColor: colorBase }]}>
      <View pointerEvents="none" style={styles.capaRotatoria}>
        <Animated.View style={[styles.haz, { transform: [{ rotate: rotacion }] }]}>
          <Svg height={420} width={420}>
            <Defs>
              <LinearGradient id={gradId} x1="0" x2="1" y1="0" y2="1">
                <Stop offset="0" stopColor={colorBrillo} stopOpacity="0.08" />
                <Stop offset="0.35" stopColor={colorBrillo} stopOpacity="0.35" />
                <Stop offset="0.5" stopColor={colorBrillo} stopOpacity="0.85" />
                <Stop offset="0.65" stopColor={colorBrillo} stopOpacity="0.35" />
                <Stop offset="1" stopColor={colorBrillo} stopOpacity="0.08" />
              </LinearGradient>
            </Defs>
            <Rect fill={`url(#${gradId})`} height={420} width={420} />
          </Svg>
        </Animated.View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  marco: {
    borderRadius: radios.md + 1.5,
    overflow: 'hidden',
    padding: 1.5,
    position: 'relative',
  },
  capaRotatoria: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haz: {
    height: 420,
    width: 420,
  },
});
