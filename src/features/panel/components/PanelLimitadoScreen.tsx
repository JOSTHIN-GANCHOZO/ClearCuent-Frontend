import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { colores } from '@/shared/theme/colores';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { sincronizarClientes } from '@/sync/clientesSync.service';
import { sincronizarVentas } from '@/sync/ventasSync.service';

export function PanelLimitadoScreen() {
  const { altura } = useBarraInferior();
  const tituloRef = useRef<number | null | undefined>(null);
  const sincronizandoRef = useRef(false);
  const [errorPrecarga, setErrorPrecarga] = useState<string | null>(null);

  const sincronizarSiHayRed = useCallback(async () => {
    if (sincronizandoRef.current) return;
    if (!(await hayConexion())) return;
    sincronizandoRef.current = true;
    try {
      // Clientes primero para empujar altas pendientes; ventas descarga el resto.
      await sincronizarClientes().catch(() => undefined);
      await sincronizarVentas();
      setErrorPrecarga(null);
    } catch (error) {
      setErrorPrecarga(error instanceof Error ? error.message : 'Error desconocido');
    } finally {
      sincronizandoRef.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // RF-46/RF-49: precarga al entrar al Panel y reintenta si la red aún no estaba lista.
      void sincronizarSiHayRed();
      const frame = requestAnimationFrame(() => {
        if (tituloRef.current) AccessibilityInfo.setAccessibilityFocus(tituloRef.current);
      });
      return () => cancelAnimationFrame(frame);
    }, [sincronizarSiHayRed]),
  );

  useEffect(
    () =>
      observarConexion((estado) => {
        if (estado === 'conectado') void sincronizarSiHayRed();
      }),
    [sincronizarSiHayRed],
  );

  return (
    <SafeAreaView edges={['top']} style={styles.seguro}>
      <ScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: Math.max(28, altura + 16) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.encabezado}>
          <LogoClearCuent compacto />
        </View>

        <Text
          accessibilityRole="header"
          ref={(elemento) => {
            tituloRef.current = findNodeHandle(elemento);
          }}
          style={styles.titulo}
        >
          Panel
        </Text>

        <View style={styles.bloqueInformativo}>
          <View
            accessibilityElementsHidden
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={styles.barraDecorativa}
          />
          <View style={styles.informacion}>
            <Text style={styles.tituloInformativo}>Información todavía no disponible</Text>
            <Text style={styles.detalle}>
              Este panel todavía no muestra información de tu negocio.
            </Text>
          </View>
        </View>

        {errorPrecarga ? (
          <View accessibilityLiveRegion="assertive" style={styles.errorPrecarga}>
            <Text style={styles.errorTitulo}>No pudimos precargar la información</Text>
            <Text style={styles.errorDetalle}>{errorPrecarga}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void sincronizarSiHayRed()}
              style={styles.reintentar}
            >
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.espacio} />
        <Text style={styles.pie}>ClearCuent Merchant</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  seguro: { backgroundColor: colores.fondo, flex: 1 },
  contenido: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 28,
  },
  encabezado: { alignItems: 'center' },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 38,
  },
  bloqueInformativo: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 20,
    overflow: 'hidden',
  },
  barraDecorativa: {
    backgroundColor: colores.esmeralda,
    width: 6,
  },
  informacion: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  tituloInformativo: {
    color: colores.textoPrincipal,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
  },
  detalle: {
    color: colores.textoSecundario,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
  },
  errorPrecarga: {
    backgroundColor: colores.errorFondo,
    borderLeftColor: colores.error,
    borderLeftWidth: 4,
    borderRadius: 14,
    marginTop: 14,
    padding: 14,
  },
  errorTitulo: { color: colores.error, fontSize: 15, fontWeight: '800' },
  errorDetalle: { color: colores.textoPrincipal, fontSize: 13, marginTop: 4 },
  reintentar: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 8, minHeight: 44 },
  reintentarTexto: { color: colores.error, fontSize: 14, fontWeight: '700' },
  espacio: { flex: 1, minHeight: 72 },
  pie: {
    color: colores.textoSecundario,
    fontSize: 12,
    marginTop: 18,
    textAlign: 'center',
  },
});
