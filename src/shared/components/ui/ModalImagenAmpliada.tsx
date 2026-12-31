import * as SecureStore from 'expo-secure-store';
import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  visible: boolean;
  titulo: string;
  uri: string | null;
  onCerrar: () => void;
};

/** Botón píldora elegante compartido para cerrar modales. */
export function BotonCerrarModal({
  onPress,
  accessibilityLabel = 'Cerrar',
}: {
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.botonCerrar, pressed && styles.botonCerrarPresionado]}
    >
      <Text style={styles.botonCerrarTexto}>Cerrar</Text>
    </Pressable>
  );
}

/** Visor modal unificado para fotos de productos y comprobantes de transferencia. */
export function ModalImagenAmpliada({ visible, titulo, uri, onCerrar }: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [tokenAcceso, setTokenAcceso] = useState<string | null>(null);
  const esComprobantePrivado = Boolean(
    uri && uri.includes('/api/v1/abonos/') && uri.includes('/comprobante-imagen'),
  );

  useEffect(() => {
    let activo = true;
    if (!visible || !esComprobantePrivado) {
      setTokenAcceso(null);
      return () => {
        activo = false;
      };
    }
    void SecureStore.getItemAsync('sesion.tokenAcceso')
      .then((token) => {
        if (activo) setTokenAcceso(token);
      })
      .catch(() => {
        if (activo) setTokenAcceso(null);
      });
    return () => {
      activo = false;
    };
  }, [esComprobantePrivado, visible]);

  return (
    <Modal
      animationType="fade"
      onRequestClose={onCerrar}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <Pressable onPress={onCerrar} style={styles.fondo}>
        <Pressable onPress={() => undefined} style={styles.caja}>
          <View style={styles.cabecera}>
            <Text numberOfLines={2} style={styles.titulo}>
              {titulo}
            </Text>
            <BotonCerrarModal accessibilityLabel="Cerrar vista previa" onPress={onCerrar} />
          </View>
          {uri ? (
            <View style={styles.marcoImagen}>
              <Image
                resizeMode="contain"
                source={
                  esComprobantePrivado && tokenAcceso
                    ? { uri, headers: { Authorization: `Bearer ${tokenAcceso}` } }
                    : { uri }
                }
                style={styles.imagen}
              />
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    fondo: {
      alignItems: 'center',
      backgroundColor: 'rgba(0,0,0,0.78)',
      flex: 1,
      justifyContent: 'center',
      padding: espaciado.lg,
    },
    caja: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      maxWidth: 420,
      padding: espaciado.lg,
      width: '100%',
    },
    cabecera: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
    },
    titulo: {
      color: tema.textoPrincipal,
      flex: 1,
      flexShrink: 1,
      ...tipografia.subtitulo,
      fontWeight: '800',
      lineHeight: 22,
    },
    botonCerrar: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      paddingHorizontal: espaciado.md,
      paddingVertical: 7,
    },
    botonCerrarPresionado: {
      opacity: 0.72,
    },
    botonCerrarTexto: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
    },
    marcoImagen: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      overflow: 'hidden',
      width: '100%',
    },
    imagen: {
      height: 320,
      width: '100%',
    },
  });
}
