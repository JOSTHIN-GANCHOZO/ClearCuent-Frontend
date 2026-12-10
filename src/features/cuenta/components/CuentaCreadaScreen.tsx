import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconoExito } from '@/shared/components/IconoExito';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, sombras, tipografia, type PaletaTema } from '@/shared/theme/tema';

type CuentaCreadaScreenProps = {
  onIrPanel: () => void;
};

// RF-01 CA1: confirmacion posterior al registro; la sesion ya fue persistida por el servicio.
export function CuentaCreadaScreen({ onIrPanel }: CuentaCreadaScreenProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <Halos />
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <View style={styles.cabecera}>
          <LogoClearCuent compacto />
        </View>

        <View style={[styles.tarjeta, sombras(tema).alta]}>
          <View style={styles.estado}>
            <View
              accessible
              accessibilityLabel="Operación completada con éxito"
              style={styles.exito}
            >
              <IconoExito />
            </View>
            <Text accessibilityRole="header" style={styles.titulo}>
              ¡Cuenta creada!
            </Text>
            <Text style={styles.mensaje}>
              Tu cuenta de comerciante ya está lista y tu sesión está activa.
            </Text>
            <Text style={styles.detalle}>
              Ya puedes entrar a tu panel para empezar a trabajar.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={onIrPanel}
            style={({ pressed }) => [styles.botonPrincipal, pressed && styles.botonPresionado]}
          >
            <Text style={styles.botonPrincipalTexto}>Ir al panel</Text>
          </Pressable>
        </View>

        <Text style={styles.pie}>ClearCuent Merchant</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: {
      alignItems: 'center',
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: espaciado.xxl,
      paddingVertical: espaciado.xxl,
    },
    cabecera: { alignItems: 'center', marginBottom: espaciado.xxl },
    // RF-01 (propuesta Stitch «Cuenta creada»): el contenido se concentra en una tarjeta.
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.vidrioBorde,
      borderRadius: radios.xxl,
      borderWidth: 1,
      paddingHorizontal: espaciado.xl,
      paddingVertical: espaciado.xxl,
      width: '100%',
    },
    estado: { alignItems: 'center', marginBottom: espaciado.xxl },
    exito: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.mentaClaro,
      borderRadius: radios.lg,
      borderWidth: 1,
      height: 74,
      justifyContent: 'center',
      width: 74,
    },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 28,
      fontWeight: '800',
      letterSpacing: -0.7,
      marginTop: 22,
      textAlign: 'center',
    },
    mensaje: {
      color: tema.textoPrincipal,
      fontSize: 16,
      lineHeight: 24,
      marginTop: 12,
      textAlign: 'center',
    },
    detalle: {
      color: tema.textoSecundario,
      fontSize: 14,
      lineHeight: 21,
      marginTop: 10,
      textAlign: 'center',
    },
    botonPrincipal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      height: 52,
      justifyContent: 'center',
      paddingHorizontal: espaciado.xxl,
      width: '100%',
    },
    botonPresionado: { backgroundColor: tema.primarioFuerte },
    botonPrincipalTexto: { color: '#FFFFFF', ...tipografia.cuerpoGrande, fontWeight: '800' },
    pie: { color: tema.textoApagado, fontSize: 12, marginTop: espaciado.xxl, textAlign: 'center' },
  });
}
