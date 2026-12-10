import type { ReactNode } from 'react';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia } from '@/shared/theme/tema';

type Props = TextInputProps & {
  etiqueta: string;
  icono?: ReactNode;
  error?: string;
  derecha?: ReactNode;
  nativeIdError?: string;
};

// Campo de texto UI 3.0: label flotante estático, icono guía y estados de foco/error.
export function Campo({
  etiqueta,
  icono,
  error,
  derecha,
  nativeIdError,
  onFocus,
  onBlur,
  ...resto
}: Props) {
  const { tema } = useTema();
  const [enfocado, setEnfocado] = useState(false);
  const borde = error ? tema.error : enfocado ? tema.primario : tema.borde;

  return (
    <View style={styles.grupo}>
      <Text style={[styles.etiqueta, { color: tema.textoSecundario }]}>{etiqueta}</Text>
      <View
        style={[
          styles.campo,
          {
            backgroundColor: tema.superficieElevada,
            borderColor: borde,
            borderWidth: enfocado || error ? 1.5 : 1,
          },
        ]}
      >
        {icono ? <View style={styles.icono}>{icono}</View> : null}
        <TextInput
          {...resto}
          accessibilityHint={error ?? resto.accessibilityHint}
          accessibilityValue={error ? { text: `Error: ${error}` } : resto.accessibilityValue}
          onBlur={(evento) => {
            setEnfocado(false);
            onBlur?.(evento);
          }}
          onFocus={(evento) => {
            setEnfocado(true);
            onFocus?.(evento);
          }}
          placeholderTextColor={tema.textoApagado}
          style={[styles.input, { color: tema.textoPrincipal }, resto.style]}
        />
        {derecha}
      </View>
      {error ? (
        <Text nativeID={nativeIdError} style={[styles.error, { color: tema.error }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: { marginBottom: espaciado.lg },
  etiqueta: { ...tipografia.etiqueta, fontWeight: '700', marginBottom: 6 },
  campo: {
    alignItems: 'center',
    borderRadius: radios.md,
    flexDirection: 'row',
    minHeight: 54,
  },
  icono: { alignItems: 'center', justifyContent: 'center', paddingLeft: 14, paddingRight: 10 },
  input: { ...tipografia.cuerpoGrande, flex: 1, paddingVertical: 12, paddingRight: 12 },
  error: { fontSize: 12, lineHeight: 17, marginTop: 6 },
});
