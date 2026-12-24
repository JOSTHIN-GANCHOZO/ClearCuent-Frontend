import type { ComponentProps } from 'react';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { useAparicion } from '@/shared/hooks/useAnimaciones';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia } from '@/shared/theme/tema';

type NombreIcono = ComponentProps<typeof IconoLinea>['nombre'];

export function EstadoVacio({
  icono = 'info',
  titulo,
  descripcion,
  textoAccion,
  onAccion,
}: {
  icono?: NombreIcono;
  titulo: string;
  descripcion?: string;
  textoAccion?: string;
  onAccion?: () => void;
}) {
  const { tema } = useTema();
  const { estilo } = useAparicion({ desdeY: 6 });
  return (
    <Animated.View style={[styles.vacio, estilo]}>
      <View style={[styles.vacioIcono, { backgroundColor: tema.mentaClaro }]}>
        <IconoLinea color={tema.primario} nombre={icono} size={26} />
      </View>
      <Text style={[styles.vacioTitulo, { color: tema.textoPrincipal }]}>{titulo}</Text>
      {descripcion ? (
        <Text style={[styles.vacioTexto, { color: tema.textoSecundario }]}>{descripcion}</Text>
      ) : null}
      {textoAccion && onAccion ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAccion}
          style={({ pressed }) => [
            styles.vacioAccion,
            { backgroundColor: tema.superficieTerciaria, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[styles.vacioAccionTexto, { color: tema.primario }]}>{textoAccion}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

export function Esqueleto({
  alto = 16,
  ancho = '100%',
  radio = radios.sm,
}: {
  alto?: number;
  ancho?: number | `${number}%`;
  radio?: number;
}) {
  const { tema, movimientoReducido } = useTema();
  const [pulso] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    if (movimientoReducido) {
      pulso.setValue(1);
      return;
    }
    const animacion = Animated.loop(
      Animated.sequence([
        Animated.timing(pulso, {
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          toValue: 1,
          useNativeDriver: true,
        }),
        Animated.timing(pulso, {
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          toValue: 0.55,
          useNativeDriver: true,
        }),
      ]),
    );
    animacion.start();
    return () => animacion.stop();
  }, [movimientoReducido, pulso]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        backgroundColor: tema.esqueleto,
        borderRadius: radio,
        height: alto,
        opacity: pulso,
        width: ancho,
      }}
    />
  );
}

/** Esqueleto reutilizable para pantallas con listas de tarjetas mientras cargan. */
export function ListaTarjetasEsqueleto({
  cantidad = 4,
  mostrarHero = false,
  conMargenHorizontal = false,
}: {
  cantidad?: number;
  mostrarHero?: boolean;
  conMargenHorizontal?: boolean;
}) {
  const { tema } = useTema();
  return (
    <View style={[styles.esqueletoLista, conMargenHorizontal && styles.esqueletoConMargen]}>
      {mostrarHero ? <Esqueleto alto={108} radio={radios.xl} /> : null}
      {Array.from({ length: cantidad }, (_, i) => (
        <View
          key={i}
          style={[
            styles.esqueletoTarjeta,
            { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
          ]}
        >
          <View style={styles.esqueletoFila}>
            <Esqueleto alto={17} ancho="58%" radio={radios.sm} />
            <Esqueleto alto={24} ancho={78} radio={radios.pill} />
          </View>
          <Esqueleto alto={13} ancho="38%" radio={radios.sm} />
          <View style={[styles.esqueletoFila, styles.esqueletoPie]}>
            <Esqueleto alto={24} ancho={84} radio={radios.pill} />
            <Esqueleto alto={16} ancho="28%" radio={radios.sm} />
          </View>
        </View>
      ))}
    </View>
  );
}

export type EstadoSyncUI = 'pendiente' | 'sincronizando' | 'alDia' | 'error';

export function IndicadorSync({
  estado,
  onReintentar,
}: {
  estado: EstadoSyncUI;
  onReintentar?: () => void;
}) {
  const { tema, movimientoReducido } = useTema();
  const [giro] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (estado !== 'sincronizando' || movimientoReducido) {
      giro.setValue(0);
      return;
    }
    const animacion = Animated.loop(
      Animated.timing(giro, {
        duration: 1400,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      }),
    );
    animacion.start();
    return () => animacion.stop();
  }, [estado, giro, movimientoReducido]);

  const rotacion = giro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const config = {
    pendiente: { color: tema.textoSecundario, fondo: tema.superficieSecundaria, texto: 'Pendiente de sincronizar' },
    sincronizando: { color: tema.primario, fondo: tema.mentaClaro, texto: 'Sincronizando datos…' },
    alDia: { color: tema.exito, fondo: tema.exitoFondo, texto: 'Datos al día' },
    error: { color: tema.error, fondo: tema.errorFondo, texto: 'No pudimos sincronizar' },
  }[estado];

  const contenido = (
    <View style={[styles.sync, { backgroundColor: config.fondo }]}>
      <Animated.View style={{ transform: [{ rotate: rotacion }] }}>
        <IconoLinea
          color={config.color}
          nombre={estado === 'alDia' ? 'check' : estado === 'error' ? 'info' : 'reloj'}
          size={14}
        />
      </Animated.View>
      <Text accessibilityLiveRegion="polite" style={[styles.syncTexto, { color: config.color }]}>
        {estado === 'error' ? `${config.texto} · Reintentar` : config.texto}
      </Text>
    </View>
  );

  if (estado === 'error' && onReintentar) {
    return (
      <Pressable accessibilityRole="button" onPress={onReintentar}>
        {contenido}
      </Pressable>
    );
  }
  return contenido;
}

const styles = StyleSheet.create({
  vacio: { alignItems: 'center', paddingHorizontal: espaciado.xxl, paddingVertical: espaciado.xxhuge },
  vacioIcono: {
    alignItems: 'center',
    borderRadius: radios.xxl,
    height: 56,
    justifyContent: 'center',
    marginBottom: espaciado.lg,
    width: 56,
  },
  vacioTitulo: { ...tipografia.subtitulo, fontWeight: '800', textAlign: 'center' },
  vacioTexto: {
    ...tipografia.cuerpo,
    marginTop: espaciado.sm,
    textAlign: 'center',
  },
  vacioAccion: {
    borderRadius: radios.lg,
    marginTop: espaciado.xl,
    paddingHorizontal: espaciado.xl,
    paddingVertical: espaciado.md,
  },
  vacioAccionTexto: { ...tipografia.cuerpo, fontWeight: '800' },
  sync: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radios.pill,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  syncTexto: { fontSize: 10, fontWeight: '700' },
  esqueletoLista: {
    gap: espaciado.sm,
    marginTop: espaciado.md,
  },
  esqueletoConMargen: {
    paddingHorizontal: espaciado.xl,
    paddingTop: espaciado.sm,
  },
  esqueletoTarjeta: {
    borderRadius: radios.lg,
    borderWidth: 1,
    gap: espaciado.sm,
    minHeight: 112,
    padding: espaciado.lg,
  },
  esqueletoPie: {
    marginTop: espaciado.xs,
  },
  esqueletoFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: espaciado.md,
  },
});
