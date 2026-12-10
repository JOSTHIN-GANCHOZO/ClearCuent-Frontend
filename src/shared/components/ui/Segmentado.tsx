import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';
import { radios, sombras } from '@/shared/theme/tema';

export type OpcionSegmento = { clave: string; etiqueta: string };

export function Segmentado({
  opciones,
  activo,
  onCambiar,
  etiquetaAccesible,
}: {
  opciones: OpcionSegmento[];
  activo: string;
  onCambiar: (clave: string) => void;
  etiquetaAccesible?: (opcion: OpcionSegmento) => string;
}) {
  const { tema } = useTema();
  const sombra = sombras(tema);
  return (
    <ScrollView
      contentContainerStyle={styles.fila}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      {opciones.map((opcion) => {
        const seleccionado = opcion.clave === activo;
        return (
          <Pressable
            accessibilityLabel={etiquetaAccesible ? etiquetaAccesible(opcion) : opcion.etiqueta}
            accessibilityRole="button"
            accessibilityState={{ selected: seleccionado }}
            key={opcion.clave}
            onPress={() => onCambiar(opcion.clave)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: seleccionado ? tema.primario : tema.vidrio,
                borderColor: seleccionado ? 'transparent' : tema.vidrioBorde,
                opacity: pressed ? 0.85 : 1,
              },
              !seleccionado ? sombra.suave : null,
            ]}
          >
            <Text
              style={[
                styles.texto,
                { color: seleccionado ? '#FFFFFF' : tema.textoPrincipal },
              ]}
            >
              {opcion.etiqueta}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// Variante "píldora" blanca con sliders (para filtros de listas).
export function SegmentadoSuave({
  opciones,
  activo,
  onCambiar,
}: {
  opciones: OpcionSegmento[];
  activo: string;
  onCambiar: (clave: string) => void;
}) {
  const { tema } = useTema();
  return (
    <View style={[styles.suave, { backgroundColor: tema.superficieSecundaria }]}>
      {opciones.map((opcion) => {
        const seleccionado = opcion.clave === activo;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: seleccionado }}
            key={opcion.clave}
            onPress={() => onCambiar(opcion.clave)}
            style={[
              styles.suaveOpcion,
              {
                backgroundColor: seleccionado ? tema.superficie : 'transparent',
              },
            ]}
          >
            <Text
              style={[
                styles.suaveTexto,
                { color: seleccionado ? tema.primario : tema.textoSecundario },
              ]}
            >
              {opcion.etiqueta}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: radios.pill,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  texto: { fontSize: 11, fontWeight: '700' },
  suave: { borderRadius: radios.pill, flexDirection: 'row', padding: 4 },
  suaveOpcion: {
    alignItems: 'center',
    borderRadius: radios.pill,
    flex: 1,
    paddingVertical: 7,
  },
  suaveTexto: { fontSize: 12, fontWeight: '700' },
});
