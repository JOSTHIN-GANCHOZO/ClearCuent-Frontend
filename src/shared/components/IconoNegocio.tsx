import type { SvgProps } from 'react-native-svg';
import Svg, { Path } from 'react-native-svg';

import { colores } from '@/shared/theme/colores';

type IconoNegocioProps = Pick<SvgProps, 'style'> & {
  color?: string;
};

// RF-01 (propuesta UI RF-01 — Crear cuenta): icono guia del campo Nombre del negocio.
// Decorativo: el nombre accesible lo aporta el TextInput, no el SVG.
export function IconoNegocio({ color = colores.textoSecundario, style }: IconoNegocioProps) {
  return (
    <Svg
      accessible={false}
      fill="none"
      height={20}
      importantForAccessibility="no-hide-descendants"
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.8}
      style={style}
      viewBox="0 0 24 24"
      width={20}
    >
      <Path d="M3 9 H21 L19.5 4 H4.5 Z" />
      <Path d="M5 9 V20 H19 V9" />
      <Path d="M9 20 V14 H15 V20" />
    </Svg>
  );
}
