import type { SvgProps } from 'react-native-svg';
import Svg, { Circle, Path } from 'react-native-svg';

import { colores } from '@/shared/theme/colores';

type IconoUsuarioProps = Pick<SvgProps, 'style'> & {
  color?: string;
};

// RF-01 (propuesta UI RF-01 — Crear cuenta): icono guia del campo Nombre.
// Decorativo: el nombre accesible lo aporta el TextInput, no el SVG.
export function IconoUsuario({ color = colores.textoSecundario, style }: IconoUsuarioProps) {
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
      <Path d="M20 21 A8 8 0 0 0 4 21" />
      <Circle cx="12" cy="7" r="4" />
    </Svg>
  );
}
