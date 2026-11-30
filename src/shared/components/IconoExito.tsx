import type { SvgProps } from 'react-native-svg';
import Svg, { Polyline } from 'react-native-svg';

import { colores } from '@/shared/theme/colores';

type IconoExitoProps = Pick<SvgProps, 'style'> & {
  color?: string;
};

// RF-01 (propuesta Stitch «Cuenta creada»): trazo de exito del icono de 74 px.
// Decorativo: el nombre accesible lo aporta el contenedor, no el SVG.
export function IconoExito({ color = colores.exito, style }: IconoExitoProps) {
  return (
    <Svg
      accessible={false}
      fill="none"
      height={36}
      importantForAccessibility="no-hide-descendants"
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2.75}
      style={style}
      viewBox="0 0 24 24"
      width={36}
    >
      <Polyline points="20 6 9 17 4 12" />
    </Svg>
  );
}
