import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { colores } from '@/shared/theme/colores';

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
    deshabilitada: true,
    nombreAccesible: 'Clientes, próximamente, no disponible',
  },
  {
    clave: 'ventas',
    nombre: 'venta',
    etiqueta: 'Ventas',
    deshabilitada: true,
    nombreAccesible: 'Ventas, próximamente, no disponible',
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

export function BarraInferior({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { oculta, altura, setAltura } = useBarraInferior();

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
        style={styles.barra}
      >
        {PESTANAS.map((pestana) => {
          const indiceRuta = pestana.ruta ? state.routes.findIndex((ruta) => ruta.name === pestana.ruta) : -1;
          const seleccionada = indiceRuta === state.index;
          const colorIcono = pestana.deshabilitada
            ? colores.textoApagado
            : seleccionada
              ? colores.primario
              : colores.textoSecundario;
          const colorEtiqueta = pestana.deshabilitada
            ? colores.textoSecundario
            : seleccionada
              ? colores.primario
              : colores.textoSecundario;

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
              style={({ pressed }) => [styles.pestana, pressed && styles.pestanaPresionada]}
            >
              <View
                collapsable={false}
                style={[styles.pildora, seleccionada && !pestana.deshabilitada && styles.pildoraActiva]}
              >
                <IconoLinea color={colorIcono} nombre={pestana.nombre} size={24} />
              </View>
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.etiqueta, { color: colorEtiqueta, fontWeight: seleccionada ? '700' : '600' }]}
              >
                {pestana.etiqueta}
              </Text>
              {pestana.deshabilitada ? (
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  maxFontSizeMultiplier={1.4}
                  numberOfLines={2}
                  style={styles.auxiliar}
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
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 24,
    borderWidth: 1,
    elevation: 6,
    flexDirection: 'row',
    maxWidth: 480,
    minHeight: 68,
    overflow: 'visible',
    shadowColor: colores.verdeProfundo,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    width: '100%',
  },
  pestana: {
    alignItems: 'center',
    // RN Android #52415: fondo base para que el estado presionado conserve el radio.
    backgroundColor: colores.superficie,
    borderRadius: 16,
    flex: 1,
    justifyContent: 'flex-start',
    minHeight: 68,
    minWidth: 48,
    paddingBottom: 8,
    paddingHorizontal: 2,
    paddingTop: 6,
  },
  pestanaPresionada: {
    backgroundColor: colores.superficieSecundaria,
  },
  pildora: {
    alignItems: 'center',
    // RN Android #52415: el fondo debe existir desde el montaje para conservar el radio.
    backgroundColor: colores.superficie,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    marginBottom: 2,
    overflow: 'hidden',
    width: 40,
  },
  pildoraActiva: {
    backgroundColor: colores.mentaClaro,
  },
  etiqueta: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  auxiliar: {
    color: colores.textoSecundario,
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
