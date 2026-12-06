import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { colores } from '@/shared/theme/colores';

type Props = { tipo: 'creado' | 'editado'; onContinuar: () => void };

// RF-09/RF-11: confirmación breve antes de volver al panel de clientes.
export function ConfirmacionCliente({ onContinuar, tipo }: Props) {
  const creado = tipo === 'creado';
  return (
    <View style={styles.fondo}>
      <View accessibilityViewIsModal style={styles.tarjeta}>
        <View style={styles.icono}>
          <IconoLinea color={colores.exito} nombre="check" size={36} />
        </View>
        <Text accessibilityRole="header" style={styles.titulo}>
          {creado ? 'Cliente creado exitosamente' : 'Cliente editado correctamente'}
        </Text>
        <Text style={styles.texto}>
          {creado
            ? 'Ya puedes verlo en tu panel de clientes.'
            : 'Sus datos ya están actualizados en tu panel de clientes.'}
        </Text>
        <Pressable accessibilityRole="button" onPress={onContinuar} style={styles.boton}>
          <Text style={styles.botonTexto}>Ir al panel de clientes</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fondo: {
    alignItems: 'center',
    backgroundColor: 'rgba(18, 53, 43, 0.45)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 24,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  tarjeta: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingVertical: 28,
    width: '100%',
  },
  icono: {
    alignItems: 'center',
    backgroundColor: colores.exitoFondo,
    borderRadius: 999,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 16,
    textAlign: 'center',
  },
  texto: {
    color: colores.textoSecundario,
    fontSize: 14,
    marginBottom: 22,
    marginTop: 8,
    textAlign: 'center',
  },
  boton: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 54,
    width: '100%',
  },
  botonTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
});
