import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, movimiento, tipografia } from '@/shared/theme/tema';

export function HojaInferior({
  visible,
  onCerrar,
  titulo,
  children,
}: {
  visible: boolean;
  onCerrar: () => void;
  titulo?: string;
  children: ReactNode;
}) {
  const { tema, sombra } = useTema();
  const insets = useSafeAreaInsets();
  const [cerrando, setCerrando] = useState(false);
  const [progreso] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    progreso.setValue(0);
    Animated.timing(progreso, {
      duration: movimiento.medio,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [progreso, visible]);

  const cerrar = useCallback(() => {
    setCerrando(true);
    Animated.timing(progreso, {
      duration: movimiento.salida,
      easing: Easing.in(Easing.quad),
      toValue: 0,
      useNativeDriver: true,
    }).start(() => {
      setCerrando(false);
      onCerrar();
    });
  }, [onCerrar, progreso]);

  if (!visible && !cerrando) return null;

  return (
    <Modal animationType="none" onRequestClose={cerrar} statusBarTranslucent transparent visible>
      <View style={styles.raiz}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: tema.overlay, opacity: progreso }]}>
          <Pressable accessibilityLabel="Cerrar" onPress={cerrar} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View
          style={[
            styles.hoja,
            {
              backgroundColor: tema.superficie,
              borderColor: tema.bordeSuave,
              paddingBottom: insets.bottom + espaciado.xl,
              shadowColor: tema.sombra,
              transform: [
                {
                  translateY: progreso.interpolate({
                    inputRange: [0, 1],
                    outputRange: [320, 0],
                  }),
                },
              ],
            },
            sombra.alta,
          ]}
        >
          <View style={[styles.asidero, { backgroundColor: tema.borde }]} />
          {titulo ? (
            <View style={styles.cabecera}>
              <Text accessibilityRole="header" style={[styles.titulo, { color: tema.textoPrincipal }]}>
                {titulo}
              </Text>
              <Pressable
                accessibilityLabel="Cerrar"
                accessibilityRole="button"
                onPress={cerrar}
                style={[styles.cerrar, { backgroundColor: tema.superficieSecundaria }]}
              >
                <IconoLinea color={tema.textoSecundario} nombre="mas" size={16} />
              </Pressable>
            </View>
          ) : null}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  hoja: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    maxHeight: '88%',
    paddingHorizontal: espaciado.xl,
    paddingTop: espaciado.sm,
  },
  asidero: {
    alignSelf: 'center',
    borderRadius: 999,
    height: 4,
    marginBottom: espaciado.md,
    width: 44,
  },
  cabecera: { alignItems: 'center', flexDirection: 'row', marginBottom: espaciado.md },
  titulo: { ...tipografia.subtitulo, flex: 1, fontWeight: '800' },
  cerrar: {
    alignItems: 'center',
    borderRadius: radios.sm,
    height: 32,
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
    width: 32,
  },
});
