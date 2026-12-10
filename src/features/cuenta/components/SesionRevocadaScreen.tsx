import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, sombras, tipografia, type PaletaTema } from '@/shared/theme/tema';

type SesionRevocadaScreenProps = {
  onIniciarSesion: () => void;
};

export function SesionRevocadaScreen({ onIniciarSesion }: SesionRevocadaScreenProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <Halos />
      <View style={styles.contenido}>
        <LogoClearCuent compacto />
        <View style={[styles.tarjeta, sombras(tema).alta]}>
          <View style={styles.insignia}>
            <Text accessibilityElementsHidden style={styles.insigniaTexto}>
              !
            </Text>
          </View>
          <Text accessibilityRole="header" style={styles.titulo}>
            Tu sesión dejó de estar activa
          </Text>
          <Text style={styles.descripcion}>
            Por seguridad, vuelve a iniciar sesión para continuar.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onIniciarSesion}
            style={({ pressed }) => [styles.boton, pressed && styles.botonPresionado]}
          >
            <Text style={styles.botonTexto}>Iniciar sesión nuevamente</Text>
          </Pressable>
        </View>
        <Text style={styles.pie}>ClearCuent Merchant</Text>
      </View>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { flex: 1, justifyContent: 'center', paddingHorizontal: espaciado.xl, paddingVertical: espaciado.xxl },
    tarjeta: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.vidrioBorde,
      borderRadius: radios.xxl,
      borderWidth: 1,
      marginTop: espaciado.xxl,
      padding: espaciado.xxl,
    },
    insignia: {
      alignItems: 'center',
      backgroundColor: tema.informacionFondo,
      borderRadius: 22,
      height: 68,
      justifyContent: 'center',
      width: 68,
    },
    insigniaTexto: { color: tema.informacion, fontSize: 36, fontWeight: '800' },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 25,
      fontWeight: '800',
      letterSpacing: -0.5,
      lineHeight: 31,
      marginTop: 22,
      textAlign: 'center',
    },
    descripcion: {
      color: tema.textoSecundario,
      ...tipografia.cuerpoGrande,
      lineHeight: 23,
      marginTop: 10,
      textAlign: 'center',
    },
    boton: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      marginTop: espaciado.xxl,
      minHeight: 54,
      paddingHorizontal: espaciado.lg,
    },
    botonPresionado: { backgroundColor: tema.primarioFuerte },
    botonTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    pie: { color: tema.textoSecundario, fontSize: 12, marginTop: 18, textAlign: 'center' },
  });
}
