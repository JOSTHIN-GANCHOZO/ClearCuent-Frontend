import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconoExito } from '@/shared/components/IconoExito';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { colores } from '@/shared/theme/colores';

type CuentaCreadaScreenProps = {
  onIrPanel: () => void;
};

// RF-01 CA1: confirmacion posterior al registro; la sesion ya fue persistida por el servicio.
export function CuentaCreadaScreen({ onIrPanel }: CuentaCreadaScreenProps) {
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <View style={styles.cabecera}>
          <LogoClearCuent compacto />
        </View>

        <View style={styles.tarjeta}>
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

const styles = StyleSheet.create({
  seguro: { backgroundColor: colores.fondo, flex: 1 },
  contenido: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  cabecera: { alignItems: 'center', marginBottom: 24 },
  // RF-01 (propuesta Stitch «Cuenta creada»): el contenido se concentra en una tarjeta.
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 26,
    width: '100%',
  },
  estado: { alignItems: 'center', marginBottom: 28 },
  exito: {
    alignItems: 'center',
    backgroundColor: colores.exitoFondo,
    borderColor: colores.mentaClaro,
    borderRadius: 16,
    borderWidth: 1,
    height: 74,
    justifyContent: 'center',
    width: 74,
  },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.7,
    marginTop: 22,
    textAlign: 'center',
  },
  mensaje: {
    color: colores.textoPrincipal,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
    textAlign: 'center',
  },
  detalle: {
    color: colores.textoSecundario,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
    textAlign: 'center',
  },
  botonPrincipal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 14,
    height: 52,
    justifyContent: 'center',
    paddingHorizontal: 24,
    width: '100%',
  },
  botonPresionado: { backgroundColor: colores.verdeProfundo },
  botonPrincipalTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
  pie: { color: colores.textoApagado, fontSize: 12, marginTop: 24, textAlign: 'center' },
});
