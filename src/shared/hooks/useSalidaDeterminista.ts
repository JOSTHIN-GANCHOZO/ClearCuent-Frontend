import { useCallback, useEffect, useRef, useState } from 'react';
import { type Href, usePreventRemove, useRouter } from 'expo-router';

export function useSalidaDeterminista(destino: Href): () => void {
  const router = useRouter();
  const [salidaSolicitada, setSalidaSolicitada] = useState(false);
  const navegacionIniciadaRef = useRef(false);

  const solicitarSalida = useCallback(() => setSalidaSolicitada(true), []);
  const desactivarPrevencion = usePreventRemove(!salidaSolicitada, solicitarSalida);

  useEffect(() => {
    if (!salidaSolicitada || navegacionIniciadaRef.current) return;
    navegacionIniciadaRef.current = true;
    desactivarPrevencion();
    // H-2/RF-04: dismissTo encuentra el destino existente o lo usa como fallback sin duplicarlo.
    router.dismissTo(destino);
  }, [desactivarPrevencion, destino, router, salidaSolicitada]);

  return solicitarSalida;
}
