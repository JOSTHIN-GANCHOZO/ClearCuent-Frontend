import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';
import { tipografia } from '@/shared/theme/tema';

// Indicador de carga: tres puntos que saltan y, por turnos, se colocan en
// triángulo y giran como un spinner. Con «Reducir movimiento» quedan quietos.
export function CargadorPuntos({ mensaje }: { mensaje?: string }) {
  const { tema, movimientoReducido } = useTema();
  const [fase] = useState(() => new Animated.Value(0));
  const [giro] = useState(() => new Animated.Value(0));
  const [saltos] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));

  useEffect(() => {
    // En pruebas se evita el bucle de animación para no interferir con los
    // temporizadores simulados; en la app siempre se anima.
    if (movimientoReducido || process.env.NODE_ENV === 'test') {
      fase.setValue(0);
      saltos.forEach((valor) => valor.setValue(0));
      return;
    }

    const ciclo = Animated.loop(
      Animated.sequence([
        Animated.delay(1200),
        Animated.timing(fase, {
          duration: 340,
          easing: Easing.inOut(Easing.quad),
          toValue: 1,
          useNativeDriver: true,
        }),
        Animated.delay(1200),
        Animated.timing(fase, {
          duration: 340,
          easing: Easing.inOut(Easing.quad),
          toValue: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    ciclo.start();

    const rotacion = Animated.loop(
      Animated.timing(giro, {
        duration: 1300,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      }),
    );
    rotacion.start();

    const rebotes = saltos.map((valor, indice) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(indice * 130),
          Animated.timing(valor, {
            duration: 230,
            easing: Easing.out(Easing.quad),
            toValue: 1,
            useNativeDriver: true,
          }),
          Animated.timing(valor, {
            duration: 230,
            easing: Easing.in(Easing.quad),
            toValue: 0,
            useNativeDriver: true,
          }),
          Animated.delay((2 - indice) * 130),
        ]),
      ),
    );
    rebotes.forEach((animacion) => animacion.start());

    return () => {
      ciclo.stop();
      rotacion.stop();
      rebotes.forEach((animacion) => animacion.stop());
    };
  }, [fase, giro, movimientoReducido, saltos]);

  const opacidadFila = fase.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const opacidadSpinner = fase;
  const rotacionGrados = giro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const punto = { backgroundColor: tema.primario };

  return (
    <View style={styles.contenedor}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.pista}
      >
        <Animated.View style={[styles.capaFila, { opacity: opacidadFila }]}>
          {saltos.map((valor, indice) => (
            <Animated.View
              key={`fila-${indice}`}
              style={[
                styles.punto,
                punto,
                {
                  transform: [
                    {
                      translateY: valor.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }),
                    },
                  ],
                },
              ]}
            />
          ))}
        </Animated.View>

        <Animated.View
          style={[styles.capaSpinner, { opacity: opacidadSpinner, transform: [{ rotate: rotacionGrados }] }]}
        >
          <View style={[styles.punto, styles.spinnerArriba, punto]} />
          <View style={[styles.punto, styles.spinnerIzquierda, punto]} />
          <View style={[styles.punto, styles.spinnerDerecha, punto]} />
        </Animated.View>
      </View>

      {mensaje ? (
        <Text accessibilityLiveRegion="polite" style={[styles.mensaje, { color: tema.textoSecundario }]}>
          {mensaje}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { alignItems: 'center' },
  pista: { height: 46, justifyContent: 'center', width: 62 },
  capaFila: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
  },
  capaSpinner: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  punto: { borderRadius: 999, height: 9, width: 9 },
  spinnerArriba: { position: 'absolute', top: 4 },
  spinnerIzquierda: { bottom: 6, left: 10, position: 'absolute' },
  spinnerDerecha: { bottom: 6, position: 'absolute', right: 10 },
  mensaje: { ...tipografia.apoyo, marginTop: 4, textAlign: 'center' },
});
