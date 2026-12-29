import { useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';

export function BotonFlotante({
  onPress,
  accessibilityLabel,
  estilo,
  icono = 'mas',
}: {
  onPress: () => void;
  accessibilityLabel: string;
  estilo?: StyleProp<ViewStyle>;
  icono?: 'mas' | 'venta' | 'ventaMas' | 'abono' | 'clientesMas';
}) {
  const { tema, sombra, movimientoReducido } = useTema();
  const [escala] = useState(() => new Animated.Value(1));

  const animar = (destino: number, duracion: number) => {
    if (movimientoReducido) {
      escala.setValue(1);
      return;
    }
    Animated.timing(escala, {
      duration: duracion,
      easing: Easing.out(Easing.quad),
      toValue: destino,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[styles.contenedor, estilo, { transform: [{ scale: escala }] }]}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        onPress={onPress}
        onPressIn={() => animar(0.96, 90)}
        onPressOut={() => animar(1, 140)}
        style={[
          styles.boton,
          { backgroundColor: tema.primario, borderColor: tema.menta, shadowColor: tema.sombra },
          sombra.media,
        ]}
      >
        <IconoLinea color="#FFFFFF" nombre={icono} size={24} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  contenedor: { position: 'absolute', right: 20 },
  boton: {
    alignItems: 'center',
    borderRadius: 26,
    borderWidth: 1,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
});
