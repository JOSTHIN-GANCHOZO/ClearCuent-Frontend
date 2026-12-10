import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = { tipo: 'creado' | 'editado'; onContinuar: () => void };

// RF-09/RF-11: confirmación breve antes de volver al panel de clientes.
export function ConfirmacionCliente({ onContinuar, tipo }: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  // React 19 prohíbe leer refs durante el render: los valores animados viven en estado.
  const [opacidadFondo] = useState(() => new Animated.Value(0));
  const [opacidadTarjeta] = useState(() => new Animated.Value(0));
  const [escalaTarjeta] = useState(() => new Animated.Value(0.92));
  const [desplazamientoTarjeta] = useState(() => new Animated.Value(18));
  const creado = tipo === 'creado';

  useEffect(() => {
    const animacion = Animated.parallel([
      Animated.timing(opacidadFondo, {
        duration: 180,
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.timing(opacidadTarjeta, {
        duration: 220,
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.spring(escalaTarjeta, {
        damping: 16,
        stiffness: 190,
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.spring(desplazamientoTarjeta, {
        damping: 17,
        stiffness: 180,
        toValue: 0,
        useNativeDriver: true,
      }),
    ]);
    animacion.start();
    return () => animacion.stop();
  }, [desplazamientoTarjeta, escalaTarjeta, opacidadFondo, opacidadTarjeta]);

  return (
    <Animated.View style={[styles.fondo, { opacity: opacidadFondo }]}>
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.tarjeta,
          {
            opacity: opacidadTarjeta,
            transform: [{ translateY: desplazamientoTarjeta }, { scale: escalaTarjeta }],
          },
        ]}
      >
        <View style={styles.icono}>
          <IconoLinea color={tema.exito} nombre="check" size={36} />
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
      </Animated.View>
    </Animated.View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    fondo: {
      alignItems: 'center',
      backgroundColor: tema.overlay,
      bottom: 0,
      justifyContent: 'center',
      left: 0,
      padding: espaciado.xxl,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    tarjeta: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.xxl,
      borderWidth: 1,
      paddingHorizontal: espaciado.xxl,
      paddingVertical: espaciado.xxxl,
      width: '100%',
    },
    icono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 76,
      justifyContent: 'center',
      width: 76,
    },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 22,
      fontWeight: '800',
      marginTop: espaciado.lg,
      textAlign: 'center',
    },
    texto: {
      color: tema.textoSecundario,
      fontSize: 14,
      marginBottom: 22,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    boton: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
      width: '100%',
    },
    botonTexto: { color: '#FFFFFF', ...tipografia.cuerpoGrande, fontWeight: '800' },
  });
}
