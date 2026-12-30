import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconoClearCuent } from '@/shared/components/LogoClearCuent';
import { Boton } from '@/shared/components/ui/Boton';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type BloqueoLocalOverlayProps = {
  verificando: boolean;
  error: string | null;
  onDesbloquear: () => void;
};

export function BloqueoLocalOverlay({
  verificando,
  error,
  onDesbloquear,
}: BloqueoLocalOverlayProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <SafeAreaView
      accessibilityViewIsModal
      style={[styles.contenedor, StyleSheet.absoluteFill]}
    >
      <Halos />
      <View style={styles.tarjeta}>
        <View style={styles.iconoMarco}>
          <IconoClearCuent />
        </View>
        <Text accessibilityRole="header" style={styles.titulo}>
          ClearCuent bloqueado
        </Text>
        <Text style={styles.detalle}>
          Confirma con tu huella, rostro o PIN del dispositivo para ver tus saldos y movimientos.
        </Text>
        {error ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Boton
          cargando={verificando}
          deshabilitado={verificando}
          onPress={onDesbloquear}
          titulo="Desbloquear"
        />
      </View>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: {
      zIndex: 999,
      backgroundColor: tema.fondo,
      justifyContent: 'center',
      paddingHorizontal: espaciado.xl,
    },
    tarjeta: {
      backgroundColor: tema.superficie,
      borderRadius: radios.xl,
      borderWidth: 1,
      borderColor: tema.borde,
      padding: espaciado.xl,
      gap: espaciado.md,
      alignItems: 'center',
    },
    iconoMarco: {
      marginBottom: espaciado.xs,
    },
    titulo: {
      ...tipografia.subtitulo,
      color: tema.textoPrincipal,
      textAlign: 'center',
    },
    detalle: {
      ...tipografia.cuerpo,
      color: tema.textoSecundario,
      textAlign: 'center',
    },
    error: {
      ...tipografia.apoyo,
      color: tema.error,
      textAlign: 'center',
    },
  });
}
