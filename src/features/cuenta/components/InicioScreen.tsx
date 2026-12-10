import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useInicioViewModel } from '@/features/cuenta/hooks/useInicioViewModel';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { CargadorPuntos } from '@/shared/components/ui/CargadorPuntos';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, tipografia, type PaletaTema } from '@/shared/theme/tema';

export function InicioScreen() {
  useInicioViewModel();
  const { tema, modoResuelto } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <Halos />
      <OndasFondo animada />

      <View
        accessible
        accessibilityLabel="ClearCuent. Preparando la aplicación."
        style={styles.contenido}
      >
        <View style={styles.centro}>
          <LogoClearCuent variante={modoResuelto === 'oscuro' ? 'oscuro' : 'claro'} />
          <View style={styles.acento} />

          <View style={styles.estado}>
            <CargadorPuntos />
            <Text accessibilityLiveRegion="polite" style={styles.estadoTexto}>
              Preparando ClearCuent…
            </Text>
            {/* El contrato de arranque exige un ActivityIndicator oculto al lector;
                el indicador visible son los puntos animados. */}
            <ActivityIndicator
              accessibilityElementsHidden
              color={tema.primario}
              importantForAccessibility="no-hide-descendants"
              size="small"
              style={styles.spinnerOculto}
            />
          </View>
        </View>

        <Text style={styles.pie}>ClearCuent Merchant</Text>
      </View>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: {
      backgroundColor: tema.fondo,
      flex: 1,
      overflow: 'hidden',
    },
    contenido: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'space-between',
      // Reserva la franja inferior para las ondas.
      paddingBottom: 120,
      paddingHorizontal: espaciado.xxl,
      paddingTop: espaciado.xxhuge,
    },
    centro: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'center',
    },
    acento: {
      backgroundColor: tema.esmeralda,
      borderRadius: 2,
      height: 4,
      marginTop: espaciado.lg,
      width: 56,
    },
    estado: {
      alignItems: 'center',
      gap: 14,
      marginTop: espaciado.xxhuge,
    },
    estadoTexto: {
      color: tema.textoSecundario,
      fontSize: 14,
      fontWeight: '600',
      lineHeight: 20,
      textAlign: 'center',
    },
    spinnerOculto: { height: 0, opacity: 0, position: 'absolute', width: 0 },
    pie: {
      color: tema.textoSecundario,
      ...tipografia.micro,
      fontWeight: '600',
      letterSpacing: 0.3,
      lineHeight: 18,
      textAlign: 'center',
    },
  });
}
