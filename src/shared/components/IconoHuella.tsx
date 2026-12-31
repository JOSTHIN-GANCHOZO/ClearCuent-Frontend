import type { SvgProps } from 'react-native-svg';
import Svg, { Path } from 'react-native-svg';

type IconoHuellaProps = SvgProps & {
  color?: string;
  size?: number;
};

// Ícono SVG de huella digital sin dependencias externas (usa react-native-svg)
export function IconoHuella({ color = '#059669', size = 44, ...props }: IconoHuellaProps) {
  const trazo = {
    fill: 'none',
    stroke: color,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.9,
  };

  return (
    <Svg accessible={false} height={size} viewBox="0 0 24 24" width={size} {...props}>
      <Path {...trazo} d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <Path {...trazo} d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <Path {...trazo} d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <Path {...trazo} d="M2 12a10 10 0 0 1 18-6" />
      <Path {...trazo} d="M2 16h.01" />
      <Path {...trazo} d="M21.8 16c.2-2 .131-5.354 0-6" />
      <Path {...trazo} d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <Path {...trazo} d="M8.65 22c.21-.66.45-1.32.57-2" />
      <Path {...trazo} d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </Svg>
  );
}
