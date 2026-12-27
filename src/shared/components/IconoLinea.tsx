import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

type NombreIcono =
  | 'abono'
  | 'apariencia'
  | 'buscar'
  | 'calendario'
  | 'campana'
  | 'celular'
  | 'check'
  | 'catalogo'
  | 'chevron'
  | 'clientes'
  | 'clientesMas'
  | 'egreso'
  | 'info'
  | 'logout'
  | 'luna'
  | 'mas'
  | 'nota'
  | 'panel'
  | 'perfil'
  | 'privacidad'
  | 'reloj'
  | 'sol'
  | 'telefono'
  | 'ubicacion'
  | 'usuario'
  | 'venta'
  | 'ventaMas'
  | 'wallet';

type IconoLineaProps = { color: string; nombre: NombreIcono; size?: number };

export function IconoLinea({ color, nombre, size = 20 }: IconoLineaProps) {
  const comunes = { fill: 'none', stroke: color, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeWidth: 1.8 };
  return (
    <Svg accessible={false} height={size} viewBox="0 0 24 24" width={size}>
      {nombre === 'venta' && <><Path {...comunes} d="M4 3v18l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V3l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" /><Line {...comunes} x1="8" x2="16" y1="9" y2="9" /><Line {...comunes} x1="8" x2="14" y1="14" y2="14" /></>}
      {nombre === 'ventaMas' && <><Path {...comunes} d="M3 4v16l2-1 2 1 2-1 2 1 2-1 2 1V4l-2 1-2-1-2 1-2-1-2 1-2-1Z" /><Line {...comunes} x1="6.5" x2="11.5" y1="9" y2="9" /><Line {...comunes} x1="6.5" x2="10.5" y1="13" y2="13" /><Line {...comunes} x1="19" x2="19" y1="9" y2="15" /><Line {...comunes} x1="16" x2="22" y1="12" y2="12" /></>}
      {nombre === 'abono' && <><Rect {...comunes} height="14" rx="2" width="20" x="2" y="5" /><Line {...comunes} x1="2" x2="22" y1="10" y2="10" /><Path {...comunes} d="m10 16 2-2 2 2M12 14v5" /></>}
      {nombre === 'clientes' && <><Circle {...comunes} cx="9" cy="8" r="4" /><Path {...comunes} d="M3 21v-2a6 6 0 0 1 12 0v2M17 4a4 4 0 0 1 0 8M18 15a5 5 0 0 1 4 5" /></>}
      {nombre === 'clientesMas' && <><Circle {...comunes} cx="9" cy="8" r="4" /><Path {...comunes} d="M3 20v-2a6 6 0 0 1 12 0v2" /><Line {...comunes} x1="19" x2="19" y1="8" y2="14" /><Line {...comunes} x1="16" x2="22" y1="11" y2="11" /></>}
      {nombre === 'egreso' && <Path {...comunes} d="M12 5v14m0 0-6-6m6 6 6-6" />}
      {nombre === 'catalogo' && <><Rect {...comunes} height="7" rx="1" width="7" x="3" y="3" /><Rect {...comunes} height="7" rx="1" width="7" x="14" y="3" /><Rect {...comunes} height="7" rx="1" width="7" x="3" y="14" /><Rect {...comunes} height="7" rx="1" width="7" x="14" y="14" /></>}
      {nombre === 'calendario' && <><Rect {...comunes} height="16" rx="2" width="18" x="3" y="5" /><Line {...comunes} x1="3" x2="21" y1="9" y2="9" /><Line {...comunes} x1="8" x2="8" y1="3" y2="6" /><Line {...comunes} x1="16" x2="16" y1="3" y2="6" /><Circle cx="8" cy="13" fill={color} r="1" /><Circle cx="12" cy="13" fill={color} r="1" /><Circle cx="16" cy="13" fill={color} r="1" /></>}
      {nombre === 'campana' && <><Path {...comunes} d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" /><Path {...comunes} d="M10 19a2 2 0 0 0 4 0" /></>}
      {nombre === 'panel' && <><Rect {...comunes} height="18" rx="2" width="18" x="3" y="3" /><Line {...comunes} x1="3" x2="21" y1="9" y2="9" /><Line {...comunes} x1="9" x2="9" y1="9" y2="21" /></>}
      {nombre === 'perfil' && <><Circle {...comunes} cx="12" cy="8" r="5" /><Path {...comunes} d="M4 21a8 8 0 0 1 16 0" /></>}
      {nombre === 'wallet' && <><Rect {...comunes} height="13" rx="2.5" width="18" x="3" y="6" /><Line {...comunes} x1="3" x2="21" y1="10" y2="10" /><Circle cx="16.5" cy="14.5" fill={color} r="1.2" /></>}
      {nombre === 'reloj' && <><Circle {...comunes} cx="12" cy="12" r="9" /><Path {...comunes} d="M12 7v5l3.5 2" /></>}
      {nombre === 'privacidad' && <><Path {...comunes} d="m12 3 7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" /><Polyline {...comunes} points="9 12 11 14 15 10" /></>}
      {nombre === 'logout' && <><Path {...comunes} d="M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7" /><Path {...comunes} d="M12 12h8m-3-3 3 3-3 3" /></>}
      {nombre === 'info' && <><Circle {...comunes} cx="12" cy="12" r="9" /><Line {...comunes} x1="12" x2="12" y1="11" y2="16" /><Circle cx="12" cy="7.8" fill={color} r="1" /></>}
      {nombre === 'chevron' && <Polyline {...comunes} points="9 6 15 12 9 18" />}
      {nombre === 'buscar' && <><Circle {...comunes} cx="11" cy="11" r="7" /><Line {...comunes} x1="16.5" x2="21" y1="16.5" y2="21" /></>}
      {nombre === 'check' && <Polyline {...comunes} points="4 12 9 17 20 6" />}
      {nombre === 'usuario' && <><Circle {...comunes} cx="12" cy="8" r="4" /><Path {...comunes} d="M4 21a8 8 0 0 1 16 0" /></>}
      {nombre === 'telefono' && <Path {...comunes} d="M6.5 3h3l1.5 4-2 1.5a15 15 0 0 0 6.5 6.5l1.5-2 4 1.5v3a3 3 0 0 1-3 3C10 20.5 3.5 14 3.5 6.5a3 3 0 0 1 3-3Z" />}
      {nombre === 'ubicacion' && <><Path {...comunes} d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><Circle {...comunes} cx="12" cy="10" r="2.5" /></>}
      {nombre === 'nota' && <><Path {...comunes} d="M5 3h14v18H5z" /><Line {...comunes} x1="8" x2="16" y1="8" y2="8" /><Line {...comunes} x1="8" x2="16" y1="12" y2="12" /><Line {...comunes} x1="8" x2="13" y1="16" y2="16" /></>}
      {nombre === 'mas' && <><Line {...comunes} x1="12" x2="12" y1="5" y2="19" /><Line {...comunes} x1="5" x2="19" y1="12" y2="12" /></>}
      {nombre === 'sol' && <><Circle {...comunes} cx="12" cy="12" r="4" /><Line {...comunes} x1="12" x2="12" y1="2" y2="4" /><Line {...comunes} x1="12" x2="12" y1="20" y2="22" /><Line {...comunes} x1="4.93" x2="6.34" y1="4.93" y2="6.34" /><Line {...comunes} x1="17.66" x2="19.07" y1="17.66" y2="19.07" /><Line {...comunes} x1="2" x2="4" y1="12" y2="12" /><Line {...comunes} x1="20" x2="22" y1="12" y2="12" /><Line {...comunes} x1="6.34" x2="4.93" y1="17.66" y2="19.07" /><Line {...comunes} x1="19.07" x2="17.66" y1="4.93" y2="6.34" /></>}
      {nombre === 'luna' && <Path {...comunes} d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />}
      {nombre === 'celular' && <><Rect {...comunes} height="18" rx="2.5" width="12" x="6" y="3" /><Line {...comunes} x1="10" x2="14" y1="17.5" y2="17.5" /></>}
      {nombre === 'apariencia' && <><Circle {...comunes} cx="12" cy="12" r="9" /><Path d="M12 3a9 9 0 0 0 0 18Z" fill={color} /></>}
    </Svg>
  );
}
