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
  const { tema, sombra } = useTema();
  const [escala] = useState(() => new Animated.Value(1));

  const animar = (destino: number) => {
    Animated.timing(escala, {
      duration: 130,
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
        onPressIn={() => animar(0.92)}
        onPressOut={() => animar(1)}
        style={[
          styles.boton,
          { backgroundColor: tema.primario, borderColor: tema.menta, shadowColor: tema.sombra },
          sombra.alta,
        ]}
      >
        <IconoLinea color="#FFFFFF" nombre={icono} size={26} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  contenedor: { position: 'absolute', right: 22 },
  boton: {
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: 1,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
});
