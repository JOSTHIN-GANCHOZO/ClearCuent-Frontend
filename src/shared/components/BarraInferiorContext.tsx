import { createContext, type PropsWithChildren, useContext, useMemo, useState } from 'react';

type BarraInferiorContexto = {
  oculta: boolean;
  setOculta: (oculta: boolean) => void;
  altura: number;
  setAltura: (altura: number) => void;
};

const ContextoBarraInferior = createContext<BarraInferiorContexto>({
  oculta: false,
  setOculta: () => undefined,
  altura: 0,
  setAltura: () => undefined,
});

export function ProveedorBarraInferior({ children }: PropsWithChildren) {
  const [oculta, setOculta] = useState(false);
  const [altura, setAltura] = useState(0);
  const valor = useMemo(() => ({ oculta, setOculta, altura, setAltura }), [altura, oculta]);
  return <ContextoBarraInferior.Provider value={valor}>{children}</ContextoBarraInferior.Provider>;
}

export function useBarraInferior() {
  return useContext(ContextoBarraInferior);
}
