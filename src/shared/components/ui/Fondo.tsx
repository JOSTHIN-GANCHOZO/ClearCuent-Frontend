import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';

// Fondo claro/oscuro con halos suaves (sustituye el degradado bgGlow de los
// mockups sin añadir expo-linear-gradient). Debe ir detrás del contenido.
export function Halos({ estilo }: { estilo?: StyleProp<ViewStyle> }) {
  const { tema } = useTema();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, estilo]}>
      <View
        style={[
          styles.halo,
          { backgroundColor: tema.haloA, height: 230, right: -120, top: -90, width: 230 },
        ]}
      />
      <View
        style={[
          styles.halo,
          { backgroundColor: tema.haloB, bottom: -140, height: 220, left: -110, width: 220 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { borderRadius: 999, position: 'absolute' },
});
