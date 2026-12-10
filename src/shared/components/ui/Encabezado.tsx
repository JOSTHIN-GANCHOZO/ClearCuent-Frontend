import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia } from '@/shared/theme/tema';

export function EncabezadoPantalla({
  titulo,
  subtitulo,
  onAtras,
  derecha,
}: {
  titulo: string;
  subtitulo?: string;
  onAtras?: () => void;
  derecha?: ReactNode;
}) {
  const { tema, sombra } = useTema();
  return (
    <View style={styles.fila}>
      <Pressable
        accessibilityLabel="Volver"
        accessibilityRole="button"
        onPress={onAtras ?? (() => router.back())}
        style={({ pressed }) => [
          styles.atras,
          {
            backgroundColor: tema.vidrio,
            borderColor: tema.vidrioBorde,
            shadowColor: tema.sombra,
            opacity: pressed ? 0.7 : 1,
          },
          sombra.suave,
        ]}
      >
        <IconoLinea color={tema.primario} nombre="chevron" size={20} />
      </Pressable>
      <View style={styles.textos}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.titulo, { color: tema.textoPrincipal }]}>
          {titulo}
        </Text>
        {subtitulo ? (
          <Text numberOfLines={1} style={[styles.subtitulo, { color: tema.textoSecundario }]}>
            {subtitulo}
          </Text>
        ) : null}
      </View>
      {derecha ? <View style={styles.derecha}>{derecha}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
  atras: {
    alignItems: 'center',
    borderRadius: radios.md,
    borderWidth: 1,
    height: 38,
    justifyContent: 'center',
    transform: [{ rotate: '180deg' }],
    width: 38,
  },
  textos: { flex: 1 },
  titulo: { ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.4 },
  subtitulo: { ...tipografia.apoyo, marginTop: 1 },
  derecha: { alignItems: 'flex-end' },
});
