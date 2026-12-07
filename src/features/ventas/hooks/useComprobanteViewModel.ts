import { useCallback, useEffect, useRef, useState } from 'react';

import { listarCuentasCobroLocal } from '@/db/cuentasCobro.repository';
import { obtenerVenta } from '@/db/ventas.repository';
import { observarConexion } from '@/services/conexion.service';
import {
  compartirComprobante,
  construirContenidoComprobante,
  generarImagenComprobante,
  generarPdfComprobante,
  type ContenidoComprobante,
  type RefComprobante,
} from '@/services/comprobantes.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

// RF-20: vista previa y generación local del comprobante con datos reales de la venta.
export function useComprobanteViewModel(ventaId: string) {
  const [contenido, setContenido] = useState<ContenidoComprobante | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [generando, setGenerando] = useState<'pdf' | 'imagen' | null>(null);
  const [errorGeneracion, setErrorGeneracion] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const enCurso = useRef(false);

  const cargar = useCallback(async () => {
    setErrorCarga(false);
    setNoEncontrado(false);
    try {
      const [venta, perfil, cuentas] = await Promise.all([
        obtenerVenta(ventaId),
        obtenerPerfilSeguro(),
        // RF-06 CA2: lectura local de cuentas de cobro, sin HTTP; si no hay copia o
        // falla, el comprobante se genera sin ese bloque sin romper la generación.
        listarCuentasCobroLocal().catch(() => []),
      ]);
      if (!venta) {
        setContenido(null);
        setNoEncontrado(true);
        return;
      }
      setContenido(
        construirContenidoComprobante(
          venta,
          perfil.tipo === 'perfil' ? perfil.perfil : null,
          cuentas,
        ),
      );
    } catch {
      setErrorCarga(true);
    } finally {
      setCargando(false);
    }
  }, [ventaId]);

  useEffect(() => {
    void Promise.resolve().then(cargar);
  }, [cargar]);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const compartirPdf = async () => {
    if (!contenido || enCurso.current) return;
    enCurso.current = true;
    setGenerando('pdf');
    setErrorGeneracion(false);
    setAviso(null);
    try {
      const uri = await generarPdfComprobante(contenido);
      const resultado = await compartirComprobante(uri, 'pdf');
      setAviso(
        resultado === 'compartido'
          ? 'Se abrió el menú para compartir. La app no envía el comprobante por sí misma.'
          : 'Compartir no está disponible en este dispositivo.',
      );
    } catch {
      setErrorGeneracion(true);
    } finally {
      enCurso.current = false;
      setGenerando(null);
    }
  };

  const compartirImagen = async (ref: RefComprobante) => {
    if (!contenido || enCurso.current) return;
    enCurso.current = true;
    setGenerando('imagen');
    setErrorGeneracion(false);
    setAviso(null);
    try {
      const uri = await generarImagenComprobante(ref);
      const resultado = await compartirComprobante(uri, 'imagen');
      setAviso(
        resultado === 'compartido'
          ? 'Se abrió el menú para compartir. La app no envía el comprobante por sí misma.'
          : 'Compartir no está disponible en este dispositivo.',
      );
    } catch {
      setErrorGeneracion(true);
    } finally {
      enCurso.current = false;
      setGenerando(null);
    }
  };

  return {
    contenido,
    cargando,
    errorCarga,
    noEncontrado,
    generando,
    errorGeneracion,
    aviso,
    online,
    cargar,
    compartirPdf,
    compartirImagen,
  };
}
