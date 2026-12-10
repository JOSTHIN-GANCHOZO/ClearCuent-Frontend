import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useEscalaPresion } from '@/shared/hooks/useAnimaciones';
import { useTema } from '@/shared/theme/TemaContext';
import { radios, tipografia } from '@/shared/theme/tema';

type Variante = 'primario' | 'secundario' | 'fantasma' | 'peligro';

type Props = {
  titulo: string;
  onPress?: () => void;
  variante?: Variante;
  cargando?: boolean;
  deshabilitado?: boolean;
  icono?: ReactNode;
  compacto?: boolean;
  estilo?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Boton({
  titulo,
  onPress,
  variante = 'primario',
  cargando = false,
  deshabilitado = false,
  icono,
  compacto = false,
  estilo,
  accessibilityLabel,
}: Props) {
  const { tema, sombra } = useTema();
  const { estilo: estiloPresion, alPresionar, alSoltar } = useEscalaPresion(0.97);
  const bloqueado = deshabilitado || cargando;

  const coloresVariante: Record<Variante, { fondo: string; texto: string; borde: string }> = {
    primario: { fondo: tema.primario, texto: '#FFFFFF', borde: tema.menta },
    secundario: { fondo: tema.superficieTerciaria, texto: tema.primario, borde: tema.borde },
    fantasma: { fondo: 'transparent', texto: tema.primario, borde: 'transparent' },
    peligro: { fondo: tema.errorFondo, texto: tema.error, borde: tema.error },
  };
  const elegido = coloresVariante[variante];

  return (
    <Animated.View style={[estiloPresion, estilo]}>
      <Pressable
        accessibilityLabel={accessibilityLabel ?? titulo}
        accessibilityRole="button"
        accessibilityState={{ busy: cargando, disabled: bloqueado }}
        disabled={bloqueado}
        onPress={onPress}
        onPressIn={alPresionar}
        onPressOut={alSoltar}
        style={[
          styles.boton,
          compacto ? styles.compacto : styles.normal,
          {
            backgroundColor: elegido.fondo,
            borderColor: elegido.borde,
            opacity: bloqueado ? 0.6 : 1,
          },
          variante === 'primario' && !bloqueado ? sombra.media : null,
        ]}
      >
        {cargando ? <ActivityIndicator color={elegido.texto} size="small" /> : icono}
        <Text style={[styles.texto, { color: elegido.texto }]} numberOfLines={1}>
          {titulo}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  boton: {
    alignItems: 'center',
    borderRadius: radios.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  normal: { minHeight: 52 },
  compacto: { minHeight: 44, paddingHorizontal: 14 },
  texto: { ...tipografia.cuerpoGrande, fontWeight: '800' },
});
