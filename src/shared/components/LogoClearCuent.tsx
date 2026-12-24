import Svg, { Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { StyleSheet, Text, View } from 'react-native';

import { colores } from '@/shared/theme/colores';

type IconoClearCuentProps = {
  tamano?: number;
};

/** Ícono corporativo oficial de ClearCuent (degradado pino + monograma + barras). */
export function IconoClearCuent({ tamano = 52 }: IconoClearCuentProps) {
  return (
    <Svg height={tamano} viewBox="0 0 1254 1254" width={tamano}>
      <Defs>
        <LinearGradient id="cc-pine" x1="0" x2="0.95" y1="0" y2="1">
          <Stop offset="0" stopColor="#044434" />
          <Stop offset="0.53" stopColor="#022822" />
          <Stop offset="1" stopColor="#001715" />
        </LinearGradient>
        <RadialGradient cx="0.055" cy="0.09" id="cc-light" r="0.76">
          <Stop offset="0" stopColor="#006648" stopOpacity="0.93" />
          <Stop offset="0.54" stopColor="#00573E" stopOpacity="0.4" />
          <Stop offset="1" stopColor="#00573E" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect fill="url(#cc-pine)" height="1254" rx="201" width="1254" />
      <Rect fill="url(#cc-light)" height="1254" rx="201" width="1254" />
      <G scale={1.224609375}>
        <Path
          d="M744.959 291.033 A324 324 0 1 0 744.959 732.967 L637.45 632.714 A177 177 0 1 1 637.45 391.286 Z"
          fill="#FFFFFF"
        />
        <G fill="#36EAA4">
          <Path d="M505 506 595 461V589H505Z" />
          <Path d="M628 444.5 718 399.5V589H628Z" />
          <Path d="M751 383 841 338V589H751Z" />
        </G>
      </G>
    </Svg>
  );
}

type LogoClearCuentProps = {
  compacto?: boolean;
  variante?: 'claro' | 'oscuro';
};

export function LogoClearCuent({ compacto = false, variante = 'claro' }: LogoClearCuentProps) {
  const tamano = compacto ? 38 : 52;
  const sobreFondoOscuro = variante === 'oscuro';

  // Marca oficial: geometría de assets/ClearCuent-Corporativo.svg.
  const icono = <IconoClearCuent tamano={tamano} />;

  return (
    <View accessible accessibilityLabel="ClearCuent" style={styles.contenedor}>
      {/* RF-02, decisión de Josthin 23/11: chip blanco para que la «C» no se funda con el verde. */}
      {sobreFondoOscuro ? <View style={styles.chipIcono}>{icono}</View> : icono}
      <Text
        style={[
          styles.nombre,
          compacto && styles.nombreCompacto,
          sobreFondoOscuro && styles.nombreSobreOscuro,
        ]}
      >
        ClearCuent
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  chipIcono: {
    backgroundColor: colores.superficie,
    borderRadius: 10,
    padding: 4,
  },
  nombre: {
    color: colores.verdeProfundo,
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  nombreCompacto: {
    fontSize: 22,
  },
  // RF-02: la palabra pasa a blanco solo sobre la tarjetita verde del login.
  nombreSobreOscuro: {
    color: colores.superficie,
  },
});
