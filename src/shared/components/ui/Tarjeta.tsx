import type { ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useEscalaPresion } from '@/shared/hooks/useAnimaciones';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios } from '@/shared/theme/tema';
import { Degradado } from '@/shared/components/ui/Degradado';

type PropsTarjeta = {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
  sinRelleno?: boolean;
};

export function Tarjeta({ children, estilo, sinRelleno }: PropsTarjeta) {
  const { tema, sombra } = useTema();
  return (
    <View
      style={[
        styles.tarjeta,
        {
          backgroundColor: tema.superficieElevada,
          borderColor: tema.vidrioBorde,
          shadowColor: tema.sombra,
        },
        sombra.media,
        sinRelleno ? null : styles.relleno,
        estilo,
      ]}
    >
      {children}
    </View>
  );
}

type PropsPresionable = PropsTarjeta & {
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  deshabilitada?: boolean;
};

export function TarjetaPresionable({
  children,
  estilo,
  sinRelleno,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  deshabilitada = false,
}: PropsPresionable) {
  const { tema, sombra } = useTema();
  const { estilo: presion, alPresionar, alSoltar } = useEscalaPresion(0.98);
  return (
    <Animated.View style={presion}>
      <Pressable
        accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={onPress ? 'button' : undefined}
        disabled={deshabilitada || !onPress}
        onPress={onPress}
        onPressIn={alPresionar}
        onPressOut={alSoltar}
        style={[
          styles.tarjeta,
          {
            backgroundColor: tema.superficieElevada,
            borderColor: tema.vidrioBorde,
            shadowColor: tema.sombra,
          },
          sombra.media,
          sinRelleno ? null : styles.relleno,
          estilo,
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

// Tarjeta destacada emerald (hero). Sin expo-linear-gradient se usa emerald
// sólido con halos translúcidos para conservar profundidad.
export function TarjetaHero({ children, estilo }: PropsTarjeta) {
  const { tema, sombra } = useTema();
  return (
    <View
      style={[
        styles.tarjeta,
        styles.hero,
        { backgroundColor: tema.heroMedio, borderColor: tema.heroBorde, shadowColor: tema.sombra },
        sombra.alta,
        estilo,
      ]}
    >
      <Degradado fin={tema.heroFin} inicio={tema.heroInicio} medio={tema.heroMedio} />
      <View pointerEvents="none" style={styles.heroHaloGrande} />
      <View pointerEvents="none" style={styles.heroHaloPequeno} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    borderWidth: 1,
    borderRadius: radios.xxl,
    overflow: 'hidden',
  },
  relleno: { padding: espaciado.xl },
  hero: { borderRadius: radios.xxl, overflow: 'hidden' },
  heroHaloGrande: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 999,
    height: 220,
    position: 'absolute',
    right: -90,
    top: -110,
    width: 220,
  },
  heroHaloPequeno: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 999,
    bottom: -70,
    height: 150,
    left: -60,
    position: 'absolute',
    width: 150,
  },
});
