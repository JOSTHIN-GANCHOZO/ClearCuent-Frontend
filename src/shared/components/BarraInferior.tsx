import type { ComponentProps } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePulsoActivo } from '@/shared/hooks/useAnimaciones';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';

type IconoNombre = ComponentProps<typeof IconoLinea>['nombre'];

type Pestana = {
  clave: string;
  nombre: IconoNombre;
  etiqueta: string;
  ruta?: string;
  deshabilitada?: boolean;
  nombreAccesible: string;
};

const PESTANAS: Pestana[] = [
  { clave: 'panel', nombre: 'panel', etiqueta: 'Panel', ruta: 'panel', nombreAccesible: 'Panel' },
  {
    clave: 'clientes',
    nombre: 'clientes',
    etiqueta: 'Clientes',
    ruta: 'clientes',
    nombreAccesible: 'Clientes',
  },
  {
    clave: 'ventas',
    nombre: 'venta',
    etiqueta: 'Ventas',
    ruta: 'ventas',
    nombreAccesible: 'Ventas',
  },
  {
    clave: 'egresos',
    nombre: 'egreso',
    etiqueta: 'Egresos',
    deshabilitada: true,
    nombreAccesible: 'Egresos, próximamente, no disponible',
  },
  { clave: 'perfil', nombre: 'perfil', etiqueta: 'Perfil', ruta: 'perfil', nombreAccesible: 'Perfil' },
];

function IconoPestana({ activa, nombre, color }: { activa: boolean; nombre: IconoNombre; color: string }) {
  const estilo = usePulsoActivo(activa);
  return (
    <Animated.View style={estilo}>
      <IconoLinea color={color} nombre={nombre} size={24} />
    </Animated.View>
  );
}

export function BarraInferior({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { oculta, altura, setAltura } = useBarraInferior();
  const { tema, sombra } = useTema();

  if (oculta) return null;

  return (
    <View
      onLayout={(evento) => {
        const siguienteAltura = Math.ceil(evento.nativeEvent.layout.height);
        if (siguienteAltura !== altura) setAltura(siguienteAltura);
      }}
      pointerEvents="box-none"
      style={[styles.contenedor, { paddingBottom: insets.bottom + 8 }]}
    >
      <View
        accessibilityLabel="Navegación principal"
        accessibilityRole="tablist"
        style={[
          styles.barra,
          {
            backgroundColor: tema.vidrio,
            borderColor: tema.vidrioBorde,
            shadowColor: tema.sombra,
          },
          sombra.alta,
        ]}
      >
        {PESTANAS.map((pestana) => {
          const indiceRuta = pestana.ruta ? state.routes.findIndex((ruta) => ruta.name === pestana.ruta) : -1;
          const seleccionada = indiceRuta === state.index;
          const colorIcono = pestana.deshabilitada
            ? tema.textoApagado
            : seleccionada
              ? tema.tabsActivo
              : tema.tabsInactivo;
          const colorEtiqueta = pestana.deshabilitada
            ? tema.textoSecundario
            : seleccionada
              ? tema.tabsActivo
              : tema.tabsInactivo;
          // RF #52415: fondo base siempre presente para conservar el radio en Android.
          const fondoPildora = pestana.deshabilitada
            ? tema.superficie
            : seleccionada
              ? tema.acentoSuaveTab
              : tema.superficie;

          return (
            <Pressable
              key={pestana.clave}
              accessibilityLabel={pestana.nombreAccesible}
              accessibilityRole="tab"
              accessibilityState={{ disabled: pestana.deshabilitada, selected: seleccionada }}
              collapsable={false}
              disabled={pestana.deshabilitada}
              onPress={() => {
                if (pestana.deshabilitada || !pestana.ruta || indiceRuta < 0) return;
                if (!seleccionada) {
                  navigateToTab(state.routes[indiceRuta].key);
                }
              }}
              style={({ pressed }) => [
                styles.pestana,
                pressed && { backgroundColor: tema.superficieSecundaria, borderRadius: 22 },
              ]}
            >
              <View
                collapsable={false}
                style={[styles.pildora, { backgroundColor: fondoPildora }]}
              >
                <IconoPestana
                  activa={seleccionada && !pestana.deshabilitada}
                  color={colorIcono}
                  nombre={pestana.nombre}
                />
              </View>
              <Text
                maxFontSizeMultiplier={1.4}
                style={[
                  styles.etiqueta,
                  { color: colorEtiqueta, fontWeight: seleccionada ? '700' : '600' },
                ]}
              >
                {pestana.etiqueta}
              </Text>
              {pestana.deshabilitada ? (
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  maxFontSizeMultiplier={1.4}
                  numberOfLines={2}
                  style={[styles.auxiliar, { color: tema.textoSecundario }]}
                >
                  Próximamente
                </Text>
              ) : (
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  maxFontSizeMultiplier={1.4}
                  numberOfLines={2}
                  style={styles.auxiliarOculto}
                >
                  {' '}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: 'transparent',
    bottom: 0,
    left: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    position: 'absolute',
    right: 0,
  },
  barra: {
    alignSelf: 'center',
    borderRadius: 32,
    borderWidth: 1,
    elevation: 8,
    flexDirection: 'row',
    maxWidth: 480,
    minHeight: 60,
    overflow: 'visible',
    width: '100%',
  },
  pestana: {
    alignItems: 'center',
    borderRadius: 22,
    flex: 1,
    justifyContent: 'flex-start',
    minHeight: 60,
    minWidth: 48,
    paddingBottom: 6,
    paddingHorizontal: 2,
    paddingTop: 6,
  },
  pildora: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    marginBottom: 2,
    overflow: 'hidden',
    width: 40,
  },
  etiqueta: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  auxiliar: {
    fontSize: 10,
    fontWeight: '500',
    lineHeight: 12,
    marginTop: 1,
    textAlign: 'center',
  },
  auxiliarOculto: {
    color: 'transparent',
    fontSize: 10,
    lineHeight: 12,
    marginTop: 1,
  },
});
