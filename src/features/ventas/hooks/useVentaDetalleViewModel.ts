import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  anularVentaLocal,
  obtenerVenta,
  reintentarSyncVentaLocal,
  type VentaDetalle,
} from '@/db/ventas.repository';
import { observarConexion } from '@/services/conexion.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';

// RF-19 CA3/RF-49: detalle local que se recarga al recuperar el foco para reflejar abonos/sync.
export function useVentaDetalleViewModel(ventaId: string) {
  const [detalle, setDetalle] = useState<VentaDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [online, setOnline] = useState(true);
  const [anulando, setAnulando] = useState(false);
  const [errorAnular, setErrorAnular] = useState<string | null>(null);
  const [reintentandoSync, setReintentandoSync] = useState(false);
  const enAnulacion = useRef(false);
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

  const anularVenta = useCallback(
    async (motivo: string): Promise<boolean> => {
      const limpio = motivo.trim();
      if (!limpio) {
        setErrorAnular('Ingresa el motivo de anulación.');
        return false;
      }
      if (enAnulacion.current) return false;
      enAnulacion.current = true;
      setAnulando(true);
      setErrorAnular(null);
      try {
        await anularVentaLocal(ventaId, limpio);
        await cargar();
        if (online) void sincronizarCuenta();
        return true;
      } catch {
        if (montado.current) setErrorAnular('No pudimos anular la venta.');
        return false;
      } finally {
        enAnulacion.current = false;
        if (montado.current) setAnulando(false);
      }
    },
    [cargar, online, ventaId],
  );

  const reintentarSincronizacion = useCallback(async () => {
    if (reintentandoSync) return;
    setReintentandoSync(true);
    try {
      await reintentarSyncVentaLocal(ventaId);
      await sincronizarCuenta();
      await cargar();
    } finally {
      if (montado.current) setReintentandoSync(false);
    }
  }, [cargar, reintentandoSync, ventaId]);

  return {
    detalle,
    cargando,
    error,
    noEncontrado,
    online,
    anulando,
    errorAnular,
    setErrorAnular,
    reintentandoSync,
    reintentarSincronizacion,
    cargar,
    anularVenta,
  };
}
