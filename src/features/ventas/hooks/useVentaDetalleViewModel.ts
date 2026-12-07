import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { obtenerVenta, type VentaDetalle } from '@/db/ventas.repository';
import { observarConexion } from '@/services/conexion.service';

// RF-19 CA3/RF-49: detalle local que se recarga al recuperar el foco para reflejar abonos/sync.
export function useVentaDetalleViewModel(ventaId: string) {
  const [detalle, setDetalle] = useState<VentaDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [online, setOnline] = useState(true);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const cargar = useCallback(async () => {
    setError(false);
    setNoEncontrado(false);
    try {
      const resultado = await obtenerVenta(ventaId);
      if (!montado.current) return;
      setDetalle(resultado);
      setNoEncontrado(resultado === null);
    } catch {
      if (montado.current) setError(true);
    } finally {
      if (montado.current) setCargando(false);
    }
  }, [ventaId]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  return { detalle, cargando, error, noEncontrado, online, cargar };
}
