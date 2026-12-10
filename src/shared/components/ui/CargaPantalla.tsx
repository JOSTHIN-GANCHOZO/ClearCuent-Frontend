import { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { CargadorPuntos } from '@/shared/components/ui/CargadorPuntos';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, tipografia, type PaletaTema } from '@/shared/theme/tema';

type CargaPantallaProps = {
  titulo: string;
  detalle?: string;
};

/** Estado de carga de pantalla con la identidad visual de inicio y sesión. */
export function CargaPantalla({
  titulo,
  detalle = 'Esto tomará solo un momento.',
}: CargaPantallaProps) {
  const { tema, modoResuelto } = useTema();
  const styles = useMemo(() => StyleSheet.create(crearEstilos(tema)), [tema]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.segura}>
      <Halos />
      <OndasFondo animada />
      <ScrollView
        contentContainerStyle={styles.contenido}
        showsVerticalScrollIndicator={false}
      >
        <View accessibilityState={{ busy: true }} style={styles.cuerpo}>
          <View style={styles.marca}>
            <LogoClearCuent variante={modoResuelto === 'oscuro' ? 'oscuro' : 'claro'} />
            <View style={styles.acento} />
          </View>

          <View style={styles.estado}>
            <CargadorPuntos />
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
              style={styles.titulo}
            >
              {titulo}
            </Text>
            {detalle ? <Text style={styles.detalle}>{detalle}</Text> : null}
            <ActivityIndicator
              accessibilityElementsHidden
              color={tema.primario}
              importantForAccessibility="no-hide-descendants"
              size="small"
              style={styles.indicadorOculto}
            />
          </View>

          <Text style={styles.pie}>ClearCuent Merchant</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return {
    segura: { backgroundColor: tema.fondo, flex: 1, overflow: 'hidden' as const },
    contenido: { flexGrow: 1 },
    cuerpo: {
      alignItems: 'center' as const,
      flexGrow: 1,
      justifyContent: 'space-between' as const,
      paddingBottom: 116,
      paddingHorizontal: espaciado.xxl,
      paddingTop: espaciado.xxhuge,
    },
    marca: { alignItems: 'center' as const },
    acento: {
      backgroundColor: tema.esmeralda,
      borderRadius: 2,
      height: 4,
      marginTop: espaciado.lg,
      width: 56,
    },
    estado: { alignItems: 'center' as const, flex: 1, justifyContent: 'center' as const, width: '100%' as const },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 21,
      fontWeight: '800' as const,
      lineHeight: 28,
      marginTop: espaciado.xxl,
      textAlign: 'center' as const,
    },
    detalle: {
      color: tema.textoSecundario,
      ...tipografia.apoyo,
      lineHeight: 20,
      marginTop: espaciado.sm,
      maxWidth: 320,
      textAlign: 'center' as const,
    },
    indicadorOculto: { height: 0, opacity: 0, position: 'absolute' as const, width: 0 },
    pie: {
      color: tema.textoSecundario,
      ...tipografia.micro,
      fontWeight: '600' as const,
      letterSpacing: 0.3,
      lineHeight: 18,
      textAlign: 'center' as const,
    },
  };
}
