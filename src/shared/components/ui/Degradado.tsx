import { useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// Degradado diagonal sin dependencias nuevas: usa react-native-svg, ya presente
// en el stack para los iconos. Se mide con onLayout y se dibuja con tamaño
// numérico real, porque los porcentajes del Svg fallan en algunos Android.
export function Degradado({
  inicio,
  medio,
  fin,
}: {
  inicio: string;
  medio: string;
  fin: string;
}) {
  const id = `clearcuent-grad-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const [tamano, setTamano] = useState({ alto: 0, ancho: 0 });

  return (
    <View
      onLayout={(evento) => {
        const { height, width } = evento.nativeEvent.layout;
        setTamano((actual) =>
          actual.ancho === width && actual.alto === height ? actual : { alto: height, ancho: width },
        );
      }}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.capa]}
    >
      {tamano.ancho > 0 && tamano.alto > 0 ? (
        <Svg height={tamano.alto} width={tamano.ancho}>
          <Defs>
            <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
              <Stop offset="0" stopColor={inicio} />
              <Stop offset="0.58" stopColor={medio} />
              <Stop offset="1" stopColor={fin} />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${id})`} height={tamano.alto} width={tamano.ancho} />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  capa: { overflow: 'hidden' },
});
