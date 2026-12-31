import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconoHuella } from '@/shared/components/IconoHuella';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { IlustracionComercianteMovil } from '@/shared/components/IlustracionComercianteMovil';
import { IconoClearCuent } from '@/shared/components/LogoClearCuent';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type BloqueoLocalOverlayProps = {
  verificando: boolean;
  error: string | null;
  onDesbloquear: () => void;
  nombreUsuario?: string;
  negocio?: string;
  autoSolicitar?: boolean;
  onCerrarSesion?: () => void;
};

export function BloqueoLocalOverlay({
  verificando,
  error,
  onDesbloquear,
  nombreUsuario,
  negocio,
  autoSolicitar = false,
  onCerrarSesion,
}: BloqueoLocalOverlayProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  const [floteIlustracion] = useState(() => new Animated.Value(0));
  const [pulsoHuella] = useState(() => new Animated.Value(0));
  const [escalaBoton] = useState(() => new Animated.Value(1));
  const autoSolicitadoRef = useRef(false);

  useEffect(() => {
    const animFlote = Animated.loop(
      Animated.sequence([
        Animated.timing(floteIlustracion, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floteIlustracion, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const animPulso = Animated.loop(
      Animated.sequence([
        Animated.timing(pulsoHuella, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pulsoHuella, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

    animFlote.start();
    animPulso.start();
    return () => {
      animFlote.stop();
      animPulso.stop();
    };
  }, [floteIlustracion, pulsoHuella]);

  useEffect(() => {
    Animated.spring(escalaBoton, {
      toValue: verificando ? 0.96 : 1,
      useNativeDriver: true,
      speed: 20,
      bounciness: 6,
    }).start();
  }, [escalaBoton, verificando]);

  useEffect(() => {
    if (!autoSolicitar || autoSolicitadoRef.current || verificando) return undefined;
    autoSolicitadoRef.current = true;
    const timer = setTimeout(() => {
      onDesbloquear();
    }, 220);
    return () => clearTimeout(timer);
  }, [autoSolicitar, onDesbloquear, verificando]);

  const estiloFlote = {
    transform: [
      {
        translateY: floteIlustracion.interpolate({
          inputRange: [0, 1],
          outputRange: [3, -5],
        }),
      },
    ],
  };

  const estiloPulso = {
    opacity: pulsoHuella.interpolate({
      inputRange: [0, 0.4, 1],
      outputRange: [0.45, 0.2, 0],
    }),
    transform: [
      {
        scale: pulsoHuella.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.48],
        }),
      },
    ],
  };

  const primerNombre = nombreUsuario?.trim().split(/\s+/)[0];
  const colorAcento = error ? tema.error : tema.primario;

  return (
    <SafeAreaView
      accessibilityViewIsModal
      style={[styles.contenedor, StyleSheet.absoluteFill]}
    >
      <Halos />

      <View style={styles.cabecera}>
        <View style={styles.insigniaMarca}>
          <IconoClearCuent />
          <Text style={styles.marcaTexto}>ClearCuent</Text>
        </View>

        <Text
          accessibilityLabel="ClearCuent bloqueado"
          accessibilityRole="header"
          style={styles.saludo}
        >
          {primerNombre ? `Hola, ${primerNombre}` : 'ClearCuent bloqueado'}
        </Text>
        <Text style={styles.subtitulo}>
          {negocio?.trim()
            ? `${negocio.trim()} • Tu negocio en movimiento`
            : 'Tu negocio protegido en todo momento'}
        </Text>
      </View>

      <View style={styles.centro}>
        <Animated.View style={estiloFlote}>
          <IlustracionComercianteMovil size={215} />
        </Animated.View>

        {error ? (
          <View style={styles.cajaError}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>
              {error}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.pie}>
        <Animated.View style={{ transform: [{ scale: escalaBoton }] }}>
          <Pressable
            accessibilityLabel="Desbloquear"
            accessibilityRole="button"
            disabled={verificando}
            onPress={onDesbloquear}
            style={({ pressed }) => [
              styles.botonHuella,
              {
                borderColor: colorAcento,
                backgroundColor: tema.superficie,
                opacity: pressed || verificando ? 0.86 : 1,
              },
            ]}
          >
            <View style={styles.iconoPulsoContenedor}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.anilloPulso,
                  { borderColor: colorAcento, backgroundColor: tema.acentoSuaveTab },
                  estiloPulso,
                ]}
              />
              <View style={[styles.circuloHuella, { backgroundColor: colorAcento }]}>
                <IconoHuella color="#FFFFFF" size={24} />
              </View>
            </View>

            <View style={styles.textosBoton}>
              <Text style={styles.tituloBoton}>
                {verificando ? 'Verificando...' : 'Huella o PIN'}
              </Text>
              <Text style={styles.subtituloBoton}>
                Toca para ingresar a tus ventas y saldos
              </Text>
            </View>
          </Pressable>
        </Animated.View>

        {onCerrarSesion ? (
          <Pressable
            accessibilityRole="button"
            disabled={verificando}
            onPress={onCerrarSesion}
            style={({ pressed }) => [styles.botonSecundario, { opacity: pressed ? 0.65 : 1 }]}
          >
            <IconoLinea color={tema.textoSecundario} nombre="logout" size={16} />
            <Text style={styles.textoCerrarSesion}>Cerrar sesión</Text>
          </Pressable>
        ) : null}

        <View style={styles.selloSeguridad}>
          <IconoLinea color={tema.textoApagado} nombre="privacidad" size={14} />
          <Text style={styles.textoSeguridad}>
            Tus saldos y ventas están cifrados en este dispositivo
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: {
      zIndex: 999,
      backgroundColor: tema.fondo,
      justifyContent: 'space-between',
      paddingHorizontal: espaciado.xl,
      paddingVertical: espaciado.xl,
    },
    cabecera: {
      alignItems: 'center',
      marginTop: espaciado.md,
      gap: espaciado.xs,
    },
    insigniaMarca: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaciado.xs,
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderWidth: 1,
      borderRadius: radios.pill,
      paddingHorizontal: espaciado.md,
      paddingVertical: 6,
      marginBottom: espaciado.xs,
    },
    marcaTexto: {
      ...tipografia.etiqueta,
      color: tema.textoPrincipal,
      fontWeight: '700',
    },
    saludo: {
      ...tipografia.titulo,
      color: tema.textoPrincipal,
      textAlign: 'center',
    },
    subtitulo: {
      ...tipografia.cuerpo,
      color: tema.textoSecundario,
      textAlign: 'center',
      paddingHorizontal: espaciado.md,
    },
    centro: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: espaciado.md,
    },
    cajaError: {
      backgroundColor: tema.errorFondo,
      borderRadius: radios.md,
      paddingHorizontal: espaciado.md,
      paddingVertical: espaciado.sm,
      maxWidth: 320,
    },
    error: {
      ...tipografia.apoyo,
      color: tema.error,
      textAlign: 'center',
    },
    pie: {
      gap: espaciado.md,
      marginBottom: espaciado.sm,
    },
    botonHuella: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaciado.md,
      borderWidth: 1.5,
      borderRadius: radios.xl,
      paddingVertical: espaciado.sm + 4,
      paddingHorizontal: espaciado.md,
    },
    iconoPulsoContenedor: {
      width: 52,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    anilloPulso: {
      position: 'absolute',
      width: 48,
      height: 48,
      borderRadius: 24,
      borderWidth: 1.5,
    },
    circuloHuella: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textosBoton: {
      flex: 1,
      gap: 2,
    },
    tituloBoton: {
      ...tipografia.subtitulo,
      color: tema.textoPrincipal,
    },
    subtituloBoton: {
      ...tipografia.apoyo,
      color: tema.textoSecundario,
    },
    botonSecundario: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: espaciado.xs,
      paddingVertical: espaciado.xs,
    },
    textoCerrarSesion: {
      ...tipografia.apoyo,
      color: tema.textoSecundario,
      fontWeight: '600',
    },
    selloSeguridad: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: espaciado.xs,
    },
    textoSeguridad: {
      ...tipografia.micro,
      color: tema.textoApagado,
      textAlign: 'center',
    },
  });
}
