import { useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { EstadoRestauracionSesion } from '@/features/cuenta/hooks/useRestauracionSesionViewModel';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { CargadorPuntos } from '@/shared/components/ui/CargadorPuntos';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type RestauracionSesionScreenProps = {
  estado: Exclude<EstadoRestauracionSesion, 'inicio' | 'autorizada'>;
  onCancelar?: () => void;
  onReintentar?: () => void;
  procesando?: boolean;
  segundosRestantes?: number;
};

type ContenidoEstado = {
  titulo: string;
  detalle: string;
  semantica: 'actividad' | 'informacion' | 'advertencia' | 'error';
};

function formatearEspera(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  if (minutos === 0) return `${resto} s`;
  if (resto === 0) return `${minutos} min`;
  return `${minutos} min ${resto} s`;
}

function obtenerContenido(
  estado: RestauracionSesionScreenProps['estado'],
  segundosRestantes?: number,
): ContenidoEstado {
  switch (estado) {
    case 'verificando':
      return {
        titulo: 'Comprobando tu sesión',
        detalle: 'Esto tomará solo un momento.',
        semantica: 'actividad',
      };
    case 'renovando':
      return {
        titulo: 'Restableciendo tu sesión',
        detalle: 'Mantén ClearCuent abierto.',
        semantica: 'actividad',
      };
    case 'sinConexion':
      return {
        titulo: 'No hay conexión',
        detalle: 'Conéctate a internet y vuelve a intentarlo. Tu sesión sigue guardada.',
        semantica: 'informacion',
      };
    case 'limiteSolicitudes':
      return {
        titulo: 'Espera para reintentar',
        detalle:
          segundosRestantes && segundosRestantes > 0
            ? `Podrás intentarlo de nuevo en ${formatearEspera(segundosRestantes)}. Tu sesión sigue guardada.`
            : 'Ya puedes volver a intentarlo.',
        semantica: 'advertencia',
      };
    case 'cierreSinConfirmar':
      return {
        titulo: 'Cierre de sesión sin confirmar',
        detalle:
          'No pudimos confirmar que tu sesión se cerró. Puedes cancelar para volver a la app sin borrar tus datos, o conectarte a internet y reintentar.',
        semantica: 'advertencia',
      };
    case 'errorLimpieza':
      return {
        titulo: 'No pudimos cerrar la sesión',
        detalle: 'Por seguridad, no puedes continuar todavía. Vuelve a intentarlo.',
        semantica: 'error',
      };
    default:
      return {
        titulo: 'No pudimos restablecer tu sesión',
        detalle: 'Tu sesión sigue guardada. Vuelve a intentarlo.',
        semantica: 'error',
      };
  }
}

export function RestauracionSesionScreen({
  estado,
  onCancelar,
  onReintentar,
  procesando = false,
  segundosRestantes,
}: RestauracionSesionScreenProps) {
  const { tema, modoResuelto } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const tituloNodoRef = useRef<number | null | undefined>(null);
  const contenido = obtenerContenido(estado, segundosRestantes);
  const esActividad = contenido.semantica === 'actividad';
  const reintentoBloqueado =
    procesando || (estado === 'limiteSolicitudes' && (segundosRestantes ?? 0) > 0);
  const muestraAccion = !esActividad;

  useEffect(() => {
    if (esActividad) return;
    if (tituloNodoRef.current) AccessibilityInfo.setAccessibilityFocus(tituloNodoRef.current);
  }, [esActividad, estado]);

  useEffect(() => {
    if (estado === 'limiteSolicitudes' && segundosRestantes === 0) {
      AccessibilityInfo.announceForAccessibility('Ya puedes volver a intentarlo');
    }
  }, [estado, segundosRestantes]);

  if (esActividad) {
    return <CargaPantalla detalle={contenido.detalle} titulo={contenido.titulo} />;
  }

  const tonoInsignia =
    contenido.semantica === 'advertencia'
      ? { fondo: tema.advertenciaFondo, texto: tema.advertencia }
      : contenido.semantica === 'informacion'
        ? { fondo: tema.informacionFondo, texto: tema.informacion }
        : { fondo: tema.errorFondo, texto: tema.error };

  return (
    <SafeAreaView style={styles.seguro}>
      <Halos />
      <OndasFondo animada />
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.logo}
        >
          <LogoClearCuent variante={modoResuelto === 'oscuro' ? 'oscuro' : 'claro'} />
        </View>

        <View accessibilityState={{ busy: esActividad || procesando }} style={styles.centro}>
          {esActividad ? (
            <CargadorPuntos />
          ) : (
            <View accessibilityElementsHidden style={[styles.insignia, { backgroundColor: tonoInsignia.fondo }]}>
              <Text style={[styles.simbolo, { color: tonoInsignia.texto }]}>
                {contenido.semantica === 'informacion' ? 'i' : '!'}
              </Text>
            </View>
          )}

          <Text
            accessibilityLiveRegion={esActividad ? 'polite' : 'none'}
            accessibilityRole="header"
            ref={(elemento) => {
              tituloNodoRef.current = findNodeHandle(elemento);
            }}
            style={styles.titulo}
          >
            {contenido.titulo}
          </Text>
          <Text style={styles.detalle}>{contenido.detalle}</Text>

          {muestraAccion ? (
            <View style={styles.acciones}>
              {estado === 'cierreSinConfirmar' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !onCancelar }}
                  disabled={!onCancelar}
                  onPress={onCancelar}
                  style={({ pressed }) => [
                    styles.botonSecundario,
                    !onCancelar && styles.botonSecundarioDeshabilitado,
                    pressed && onCancelar && styles.botonSecundarioPresionado,
                  ]}
                >
                  <Text style={styles.botonSecundarioTexto}>Cancelar y volver a la app</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: reintentoBloqueado }}
                disabled={reintentoBloqueado}
                onPress={onReintentar}
                style={({ pressed }) => [
                  styles.boton,
                  reintentoBloqueado && styles.botonDeshabilitado,
                  pressed && !reintentoBloqueado && styles.botonPresionado,
                ]}
              >
                <Text
                  style={[
                    styles.botonTexto,
                    reintentoBloqueado && styles.botonTextoDeshabilitado,
                  ]}
                >
                  Reintentar
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Text style={styles.pie}>ClearCuent Merchant</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: {
      alignItems: 'center',
      flexGrow: 1,
      // Reserva la franja inferior para las ondas decorativas.
      paddingBottom: 120,
      paddingHorizontal: espaciado.xxl,
      paddingTop: espaciado.xxhuge,
    },
    logo: { alignItems: 'center', marginTop: 72 },
    centro: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
    insignia: {
      alignItems: 'center',
      borderRadius: 24,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    simbolo: { fontSize: 24, fontWeight: '800' },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 23,
      fontWeight: '800',
      lineHeight: 30,
      marginTop: espaciado.xxl,
      textAlign: 'center',
    },
    detalle: {
      color: tema.textoSecundario,
      fontSize: 16,
      lineHeight: 24,
      marginTop: espaciado.md,
      maxWidth: 330,
      textAlign: 'center',
    },
    acciones: { alignSelf: 'stretch', gap: espaciado.md, marginTop: espaciado.xxxl },
    boton: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 18,
    },
    botonPresionado: { backgroundColor: tema.primarioFuerte },
    botonDeshabilitado: { backgroundColor: tema.superficieSecundaria },
    botonTexto: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
    botonTextoDeshabilitado: { color: tema.textoApagado },
    botonSecundario: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 18,
    },
    botonSecundarioDeshabilitado: { opacity: 0.45 },
    botonSecundarioPresionado: { backgroundColor: tema.exitoFondo },
    botonSecundarioTexto: { color: tema.primario, fontSize: 16, fontWeight: '700' },
    pie: {
      color: tema.textoSecundario,
      ...tipografia.micro,
      lineHeight: 18,
      marginTop: espaciado.xxl,
      textAlign: 'center',
    },
  });
}
