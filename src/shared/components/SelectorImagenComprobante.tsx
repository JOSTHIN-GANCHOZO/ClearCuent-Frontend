import * as ImagePicker from 'expo-image-picker';
import { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { resolverUrlImagenApi } from '@/services/comprobanteImagen.service';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { useTema } from '@/shared/theme/TemaContext';

type Props = {
  uri: string | null;
  onCambiar: (uri: string | null) => void;
  deshabilitado?: boolean;
};

/** Selector de foto opcional para comprobantes de transferencia (galería o cámara). */
export function SelectorImagenComprobante({ uri, onCambiar, deshabilitado = false }: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [vistaPrevia, setVistaPrevia] = useState(false);

  const uriResuelta = resolverUrlImagenApi(uri);

  const elegirDeGaleria = async () => {
    if (deshabilitado) return;
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      Alert.alert('Permiso necesario', 'Autoriza el acceso a tus fotos para adjuntar el comprobante.');
      return;
    }
    const resultado = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.45,
    });
    if (!resultado.canceled && resultado.assets[0]?.uri) {
      onCambiar(resultado.assets[0].uri);
    }
  };

  const tomarFoto = async () => {
    if (deshabilitado) return;
    const permiso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permiso.granted) {
      Alert.alert('Permiso necesario', 'Autoriza el uso de la cámara para fotografiar el comprobante.');
      return;
    }
    const resultado = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.45,
    });
    if (!resultado.canceled && resultado.assets[0]?.uri) {
      onCambiar(resultado.assets[0].uri);
    }
  };

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>Foto del comprobante (opcional)</Text>
      {uriResuelta ? (
        <View style={styles.tarjeta}>
          <Pressable
            accessibilityLabel="Ver foto del comprobante"
            accessibilityRole="button"
            onPress={() => setVistaPrevia(true)}
            style={styles.previewFila}
          >
            <Image source={{ uri: uriResuelta }} style={styles.miniatura} />
            <View style={styles.previewInfo}>
              <Text style={styles.previewTitulo}>Comprobante adjunto</Text>
              <Text style={styles.previewSubtitulo}>Toca para ampliar</Text>
            </View>
          </Pressable>
          {!deshabilitado ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onCambiar(null)}
              style={styles.quitarBoton}
            >
              <Text style={styles.quitarTexto}>Quitar</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.filaBotones}>
          <Pressable
            accessibilityRole="button"
            disabled={deshabilitado}
            onPress={() => void elegirDeGaleria()}
            style={styles.boton}
          >
            <IconoLinea color={tema.primario} nombre="clientes" size={16} />
            <Text style={styles.botonTexto}>Galería</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={deshabilitado}
            onPress={() => void tomarFoto()}
            style={styles.boton}
          >
            <IconoLinea color={tema.primario} nombre="mas" size={16} />
            <Text style={styles.botonTexto}>Cámara</Text>
          </Pressable>
        </View>
      )}

      <Modal
        animationType="fade"
        onRequestClose={() => setVistaPrevia(false)}
        statusBarTranslucent
        transparent
        visible={vistaPrevia && Boolean(uriResuelta)}
      >
        <Pressable onPress={() => setVistaPrevia(false)} style={styles.modalFondo}>
          <Pressable onPress={() => undefined} style={styles.modalCaja}>
            <View style={styles.modalCabecera}>
              <Text style={styles.modalTitulo}>Comprobante de transferencia</Text>
              <Pressable accessibilityRole="button" onPress={() => setVistaPrevia(false)}>
                <Text style={styles.modalCerrar}>Cerrar</Text>
              </Pressable>
            </View>
            {uriResuelta ? (
              <Image resizeMode="contain" source={{ uri: uriResuelta }} style={styles.imagenGrande} />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: { marginTop: espaciado.sm },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 6,
      marginTop: 6,
    },
    filaBotones: { flexDirection: 'row', gap: espaciado.sm },
    boton: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderStyle: 'dashed',
      borderWidth: 1.5,
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      justifyContent: 'center',
      minHeight: 46,
      paddingHorizontal: espaciado.md,
    },
    botonTexto: { color: tema.primario, fontSize: 13, fontWeight: '700' },
    tarjeta: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      padding: espaciado.sm,
    },
    previewFila: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: espaciado.md },
    miniatura: { borderRadius: radios.md, height: 48, width: 48 },
    previewInfo: { flex: 1 },
    previewTitulo: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700' },
    previewSubtitulo: { color: tema.textoSecundario, fontSize: 12, marginTop: 2 },
    quitarBoton: { paddingHorizontal: espaciado.sm, paddingVertical: 6 },
    quitarTexto: { color: tema.error, fontSize: 13, fontWeight: '700' },
    modalFondo: {
      alignItems: 'center',
      backgroundColor: 'rgba(0,0,0,0.75)',
      flex: 1,
      justifyContent: 'center',
      padding: espaciado.lg,
    },
    modalCaja: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      maxWidth: 420,
      padding: espaciado.lg,
      width: '100%',
    },
    modalCabecera: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
    },
    modalTitulo: { color: tema.textoPrincipal, flex: 1, ...tipografia.subtitulo, fontWeight: '800' },
    modalCerrar: { color: tema.primario, fontSize: 14, fontWeight: '700' },
    imagenGrande: {
      backgroundColor: tema.fondo,
      borderRadius: radios.lg,
      height: 320,
      width: '100%',
    },
  });
}
