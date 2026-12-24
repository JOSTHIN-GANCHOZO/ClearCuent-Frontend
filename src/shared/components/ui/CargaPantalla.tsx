import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconoClearCuent } from '@/shared/components/LogoClearCuent';
import { CargadorPuntos } from '@/shared/components/ui/CargadorPuntos';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, tipografia, type PaletaTema } from '@/shared/theme/tema';

type CargaPantallaProps = {
  titulo: string;
  detalle?: string;
};

/**
 * Estado de carga de pantalla con animación escalonada de marca:
 * 1) Aparición elástica del ícono corporativo.
 * 2) Desplazamiento suave y revelación de ClearCuent + subtítulo.
 * 3) Respiración sutil mientras se completa la carga.
 */
export function CargaPantalla({
  titulo,
  detalle = 'Esto tomará solo un momento.',
}: CargaPantallaProps) {
  const { tema } = useTema();
  const styles = useMemo(() => StyleSheet.create(crearEstilos(tema)), [tema]);

  const [escalaIcono] = useState(() => new Animated.Value(0.45));
  const [opacidadIcono] = useState(() => new Animated.Value(0));
  const [desplazamientoIcono] = useState(() => new Animated.Value(48));
  const [opacidadPalabra] = useState(() => new Animated.Value(0));
  const [desplazamientoPalabra] = useState(() => new Animated.Value(20));
  const [pulsoIcono] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const entrada = Animated.sequence([
      Animated.parallel([
        Animated.timing(opacidadIcono, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(escalaIcono, {
          toValue: 1,
          duration: 340,
          easing: Easing.elastic(1.15),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(desplazamientoIcono, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacidadPalabra, {
          toValue: 1,
          duration: 240,
          delay: 40,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(desplazamientoPalabra, {
          toValue: 0,
          duration: 260,
          delay: 40,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    const respiracion = Animated.loop(
      Animated.sequence([
        Animated.timing(pulsoIcono, {
          toValue: 1.05,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulsoIcono, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    entrada.start(() => {
      respiracion.start();
    });

    return () => {
      entrada.stop();
      respiracion.stop();
    };
  }, [
    desplazamientoIcono,
    desplazamientoPalabra,
    escalaIcono,
    opacidadIcono,
    opacidadPalabra,
    pulsoIcono,
  ]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.segura}>
      <Halos />
      <OndasFondo animada />
      <ScrollView
        contentContainerStyle={styles.contenido}
        showsVerticalScrollIndicator={false}
      >
        <View accessibilityState={{ busy: true }} style={styles.cuerpo}>
          <View style={styles.marca}>
            <View accessible accessibilityLabel="ClearCuent" style={styles.filaMarca}>
              <Animated.View
                style={{
                  opacity: opacidadIcono,
                  transform: [
                    { translateX: desplazamientoIcono },
                    { scale: Animated.multiply(escalaIcono, pulsoIcono) },
                  ],
                }}
              >
                <IconoClearCuent tamano={56} />
              </Animated.View>
              <Animated.View
                style={[
                  styles.bloquePalabra,
                  {
                    opacity: opacidadPalabra,
                    transform: [{ translateX: desplazamientoPalabra }],
                  },
                ]}
              >
                <Text style={styles.nombreMarca}>ClearCuent</Text>
                <Text style={styles.lemaMarca}>TU NEGOCIO AL DÍA</Text>
              </Animated.View>
            </View>
            <View style={styles.acento} />
          </View>

          <View style={styles.estado}>
            <CargadorPuntos />
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
              style={styles.titulo}
            >
              {titulo}
            </Text>
            {detalle ? <Text style={styles.detalle}>{detalle}</Text> : null}
            <ActivityIndicator
              accessibilityElementsHidden
              color={tema.primario}
              importantForAccessibility="no-hide-descendants"
              size="small"
              style={styles.indicadorOculto}
            />
          </View>

          <Text style={styles.pie}>ClearCuent Merchant</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return {
    segura: { backgroundColor: tema.fondo, flex: 1, overflow: 'hidden' as const },
    contenido: { flexGrow: 1 },
    cuerpo: {
      alignItems: 'center' as const,
      flexGrow: 1,
      justifyContent: 'space-between' as const,
      paddingBottom: 116,
      paddingHorizontal: espaciado.xxl,
      paddingTop: espaciado.xxhuge,
    },
    marca: { alignItems: 'center' as const },
    filaMarca: {
      alignItems: 'center' as const,
      flexDirection: 'row' as const,
      gap: 14,
    },
    bloquePalabra: {
      justifyContent: 'center' as const,
    },
    nombreMarca: {
      color: tema.textoPrincipal,
      fontSize: 28,
      fontWeight: '800' as const,
      letterSpacing: -0.7,
    },
    lemaMarca: {
      color: tema.esmeralda,
      fontSize: 10,
      fontWeight: '700' as const,
      letterSpacing: 1.8,
      marginTop: 2,
    },
    acento: {
      backgroundColor: tema.esmeralda,
      borderRadius: 2,
      height: 4,
      marginTop: espaciado.lg,
      width: 56,
    },
    estado: { alignItems: 'center' as const, flex: 1, justifyContent: 'center' as const, width: '100%' as const },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 21,
      fontWeight: '800' as const,
      lineHeight: 28,
      marginTop: espaciado.xxl,
      textAlign: 'center' as const,
    },
    detalle: {
      color: tema.textoSecundario,
      ...tipografia.apoyo,
      lineHeight: 20,
      marginTop: espaciado.sm,
      maxWidth: 320,
      textAlign: 'center' as const,
    },
    indicadorOculto: { height: 0, opacity: 0, width: 0 },
    pie: {
      color: tema.textoSecundario,
      ...tipografia.etiqueta,
      letterSpacing: 0.4,
      textAlign: 'center' as const,
    },
  };
}
