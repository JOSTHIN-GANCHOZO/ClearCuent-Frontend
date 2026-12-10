import { useId, useState, useEffect } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { useTema } from '@/shared/theme/TemaContext';

// Banda decorativa inferior con el degradado de la marca. Se dibuja detrás del
// contenido, no captura toques y se mide para evitar los porcentajes del SVG.
// Con `animada` la banda se desplaza lentamente como si el agua se moviera.
export function OndasFondo({ animada = false }: { animada?: boolean }) {
  const { tema, modoResuelto, movimientoReducido } = useTema();
  const id = `clearcuent-onda-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const [tamano, setTamano] = useState({ alto: 0, ancho: 0 });
  const [desplazamiento] = useState(() => new Animated.Value(0));
  const opacidad = modoResuelto === 'oscuro' ? 0.3 : 0.45;

  useEffect(() => {
    if (!animada || movimientoReducido || process.env.NODE_ENV === 'test') {
      desplazamiento.setValue(0);
      return;
    }
    const movimiento = Animated.loop(
      Animated.sequence([
        Animated.timing(desplazamiento, {
          duration: 7000,
          easing: Easing.inOut(Easing.sin),
          toValue: 1,
          useNativeDriver: true,
        }),
        Animated.timing(desplazamiento, {
          duration: 7000,
          easing: Easing.inOut(Easing.sin),
          toValue: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    movimiento.start();
    return () => movimiento.stop();
  }, [animada, desplazamiento, movimientoReducido]);

  const traslacion = desplazamiento.interpolate({ inputRange: [0, 1], outputRange: [0, 44] });

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.recorte]}>
      <Animated.View
        onLayout={(evento) => {
          const { height, width } = evento.nativeEvent.layout;
          setTamano((actual) =>
            actual.ancho === width && actual.alto === height
              ? actual
              : { alto: height, ancho: width },
          );
        }}
        style={[styles.lienzo, animada && { transform: [{ translateX: traslacion }] }]}
      >
        {tamano.ancho > 0 && tamano.alto > 0 ? (
          <Svg
            height={tamano.alto}
            preserveAspectRatio="xMidYMax slice"
            viewBox="0 0 390 844"
            width={tamano.ancho}
          >
            <Defs>
              <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
                <Stop offset="0" stopColor={tema.heroInicio} />
                <Stop offset="0.58" stopColor={tema.primario} />
                <Stop offset="1" stopColor={tema.heroFin} />
              </LinearGradient>
            </Defs>
            {/* Banda principal: curva suave que cierra la pantalla por abajo. */}
            <Path
              d="M0 716 C64 686 126 744 196 718 C268 692 328 736 390 708 L390 844 L0 844 Z"
              fill={`url(#${id})`}
              opacity={opacidad}
            />
            {/* Segunda banda más tenue para dar profundidad al degradado. */}
            <Path
              d="M0 754 C70 726 138 780 208 754 C280 728 336 768 390 744 L390 844 L0 844 Z"
              fill={`url(#${id})`}
              opacity={opacidad * 0.55}
            />
          </Svg>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  recorte: { overflow: 'hidden' },
  // Se extiende a los lados para que el desplazamiento no deje huecos.
  lienzo: { bottom: 0, left: -44, position: 'absolute', right: -44, top: 0 },
});
