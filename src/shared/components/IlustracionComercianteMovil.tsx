import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import { useTema } from '@/shared/theme/TemaContext';

type IlustracionComercianteMovilProps = {
  size?: number;
};

// Ilustración vectorial de comerciante caminando y registrando ventas en su celular (Emerald & Mint)
export function IlustracionComercianteMovil({ size = 210 }: IlustracionComercianteMovilProps) {
  const { modoResuelto, tema } = useTema();
  const esOscuro = modoResuelto === 'oscuro';

  const piel = esOscuro ? '#E6B89C' : '#F2C6A7';
  const cabello = esOscuro ? '#1F2937' : '#1E293B';
  const pantalon = esOscuro ? '#1E293B' : '#0F172A';
  const camisa = tema.primario;
  const camisaSombra = tema.primarioFuerte;
  const menta = tema.menta;
  const tarjetaFondo = tema.superficie;
  const tarjetaBorde = tema.borde;
  const haloFondo = tema.acentoSuaveTab;
  const sombraSuelo = esOscuro ? 'rgba(16, 185, 129, 0.16)' : 'rgba(5, 150, 105, 0.12)';

  return (
    <Svg accessible={false} height={size} viewBox="0 0 240 220" width={(size * 240) / 220}>
      {/* Halo decorativo de fondo */}
      <Circle cx="120" cy="106" fill={haloFondo} opacity={0.85} r="84" />
      <Circle
        cx="120"
        cy="106"
        fill="none"
        r="96"
        stroke={menta}
        strokeDasharray="6 8"
        strokeOpacity={0.35}
        strokeWidth="1.5"
      />

      {/* Sombra en el suelo y líneas de movimiento al caminar */}
      <Ellipse cx="116" cy="194" fill={sombraSuelo} rx="62" ry="10" />
      <Line
        stroke={menta}
        strokeLinecap="round"
        strokeOpacity={0.65}
        strokeWidth="2.5"
        x1="40"
        x2="64"
        y1="184"
        y2="184"
      />
      <Line
        stroke={camisa}
        strokeLinecap="round"
        strokeOpacity={0.45}
        strokeWidth="2"
        x1="48"
        x2="66"
        y1="176"
        y2="176"
      />

      {/* Tarjeta flotante de venta registrada */}
      <G transform="translate(136, 40)">
        <Rect
          fill={tarjetaFondo}
          height="50"
          rx="12"
          stroke={tarjetaBorde}
          strokeWidth="1.6"
          width="74"
          x="0"
          y="0"
        />
        <Circle cx="17" cy="19" fill={haloFondo} r="9" />
        <Path
          d="M13 19l3 3 5-5.5"
          fill="none"
          stroke={camisa}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        />
        <Rect fill={tema.textoPrincipal} height="4.5" opacity={0.85} rx="2" width="32" x="32" y="13" />
        <Rect fill={menta} height="4" rx="2" width="24" x="32" y="21" />
        <Rect fill={tema.textoApagado} height="3.5" opacity={0.45} rx="1.75" width="52" x="11" y="34" />
      </G>

      {/* Piernas en paso de caminata */}
      <Path
        d="M104 134l-14 34-8 18"
        fill="none"
        stroke={pantalon}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="13"
      />
      <Path
        d="M118 134l16 32 10 18"
        fill="none"
        stroke={pantalon}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="13"
      />
      {/* Zapatos */}
      <Path d="M74 186h17a4 4 0 0 1 0 8H72a4 4 0 0 1 2-8z" fill={camisaSombra} />
      <Path d="M138 184h18a4 4 0 0 1 0 8h-19a4 4 0 0 1 1-8z" fill={camisa} />

      {/* Brazo trasero */}
      <Path
        d="M94 84l-16 24 6 12"
        fill="none"
        stroke={camisaSombra}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="10"
      />
      <Circle cx="84" cy="121" fill={piel} r="5" />

      {/* Torso / camisa Emerald */}
      <Path
        d="M91 78c0-6 5-11 11-11h16c7 0 12 5 12 11l-3 56H95l-4-56z"
        fill={camisa}
      />
      <Path d="M104 67h14l-7 12-7-12z" fill={menta} opacity={0.85} />

      {/* Cabeza y cabello */}
      <Rect fill={piel} height="12" rx="4" width="10" x="105" y="56" />
      <Circle cx="112" cy="44" fill={piel} r="15" />
      <Path
        d="M97 42c0-10 8-17 17-16 9 1 14 7 13 15-4-4-10-5-16-4-5 1-10 3-14 5z"
        fill={cabello}
      />
      <Circle cx="119" cy="45" fill={cabello} r="1.6" />

      {/* Brazo delantero sosteniendo el celular */}
      <Path
        d="M124 83l14 19 14-4"
        fill="none"
        stroke={camisa}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="10"
      />
      <Circle cx="153" cy="97" fill={piel} r="5" />

      {/* Celular en mano con pantalla de venta */}
      <G transform="translate(148, 76) rotate(-10)">
        <Rect
          fill={pantalon}
          height="32"
          rx="5"
          stroke={tarjetaBorde}
          strokeWidth="1.2"
          width="19"
          x="0"
          y="0"
        />
        <Rect fill={tarjetaFondo} height="24" rx="2.5" width="14" x="2.5" y="4" />
        <Rect fill={camisa} height="5" rx="1.5" width="10" x="4.5" y="7" />
        <Rect fill={menta} height="3" rx="1.5" width="8" x="4.5" y="15" />
        <Rect fill={tema.textoApagado} height="2.5" opacity={0.5} rx="1" width="10" x="4.5" y="20" />
      </G>

      {/* Destello sutil */}
      <Path
        d="M66 56l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z"
        fill={menta}
        opacity={0.75}
      />
    </Svg>
  );
}
