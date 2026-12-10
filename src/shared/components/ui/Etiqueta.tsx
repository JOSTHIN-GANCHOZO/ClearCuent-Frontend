import { StyleSheet, Text, View } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';
import { radios } from '@/shared/theme/tema';

export type TonoEtiqueta = 'marca' | 'exito' | 'advertencia' | 'error' | 'info' | 'neutro';

export function Etiqueta({ texto, tono = 'marca' }: { texto: string; tono?: TonoEtiqueta }) {
  const { tema } = useTema();
  const mapa: Record<TonoEtiqueta, { fondo: string; texto: string }> = {
    marca: { fondo: tema.mentaClaro, texto: tema.primario },
    exito: { fondo: tema.exitoFondo, texto: tema.exito },
    advertencia: { fondo: tema.advertenciaFondo, texto: tema.advertencia },
    error: { fondo: tema.errorFondo, texto: tema.error },
    info: { fondo: tema.informacionFondo, texto: tema.informacion },
    neutro: { fondo: tema.superficieSecundaria, texto: tema.textoSecundario },
  };
  const elegido = mapa[tono];
  return (
    <View style={[styles.etiqueta, { backgroundColor: elegido.fondo }]}>
      <Text style={[styles.texto, { color: elegido.texto }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  etiqueta: {
    alignSelf: 'flex-start',
    borderRadius: radios.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  texto: { fontSize: 9, fontWeight: '700', letterSpacing: 0.2 },
});
