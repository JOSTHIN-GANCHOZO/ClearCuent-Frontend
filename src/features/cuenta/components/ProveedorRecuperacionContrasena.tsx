import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

type ComprobanteRecuperacion = {
  valor: string;
  expiraEn: number;
};

type ContextoRecuperacion = {
  correo: string | null;
  comprobante: ComprobanteRecuperacion | null;
  finalizado: boolean;
  guardarCorreo: (correo: string) => void;
  guardarComprobante: (valor: string, expiraEn: string) => boolean;
  finalizar: () => void;
  limpiar: () => void;
  limpiarComprobante: () => void;
};

const Contexto = createContext<ContextoRecuperacion | null>(null);

// RF-03 CA2/CA4: el progreso sensible vive únicamente en memoria durante estas tres rutas.
export function ProveedorRecuperacionContrasena({ children }: PropsWithChildren) {
  const [correo, setCorreo] = useState<string | null>(null);
  const [comprobante, setComprobante] = useState<ComprobanteRecuperacion | null>(null);
  const [finalizado, setFinalizado] = useState(false);

  useEffect(() => {
    if (!comprobante) return;
    const espera = Math.max(0, comprobante.expiraEn - Date.now());
    const temporizador = setTimeout(() => setComprobante(null), espera);
    return () => clearTimeout(temporizador);
  }, [comprobante]);

  const limpiar = useCallback(() => {
    setCorreo(null);
    setComprobante(null);
    setFinalizado(false);
  }, []);
  const limpiarComprobante = useCallback(() => setComprobante(null), []);
  const guardarCorreo = useCallback((valor: string) => {
    setCorreo(valor);
    setComprobante(null);
    setFinalizado(false);
  }, []);
  const guardarComprobante = useCallback((valor: string, vencimiento: string): boolean => {
    const expiraEn = Date.parse(vencimiento);
    if (!Number.isFinite(expiraEn) || expiraEn <= Date.now()) return false;
    setComprobante({ valor, expiraEn });
    return true;
  }, []);
  const finalizar = useCallback(() => {
    // RF-03 CA2/CA4: el comprobante de un solo uso se descarta al completar el cambio.
    setComprobante(null);
    setFinalizado(true);
  }, []);

  const contexto = useMemo(
    () => ({
      correo,
      comprobante,
      finalizado,
      finalizar,
      guardarCorreo,
      guardarComprobante,
      limpiar,
      limpiarComprobante,
    }),
    [comprobante, correo, finalizado, finalizar, guardarComprobante, guardarCorreo, limpiar, limpiarComprobante],
  );
  return <Contexto.Provider value={contexto}>{children}</Contexto.Provider>;
}

export function useFlujoRecuperacionContrasena(): ContextoRecuperacion {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error('ProveedorRecuperacionContrasena no disponible');
  return contexto;
}
