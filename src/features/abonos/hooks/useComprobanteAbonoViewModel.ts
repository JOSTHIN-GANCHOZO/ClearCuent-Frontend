import { useCallback, useEffect, useRef, useState } from 'react';

import { obtenerDetalleComprobanteAbono } from '@/db/abonos.repository';
import { listarCuentasCobroLocal } from '@/db/cuentasCobro.repository';
import { observarConexion } from '@/services/conexion.service';
import {
  compartirComprobante,
  construirContenidoComprobanteAbono,
  generarImagenComprobante,
  generarPdfComprobanteAbono,
  type ContenidoComprobanteAbono,
  type RefComprobante,
} from '@/services/comprobantes.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';

// RF-26: vista previa y generación local del comprobante individual de abono.
export function useComprobanteAbonoViewModel(abonoId: string) {
  const [contenido, setContenido] = useState<ContenidoComprobanteAbono | null>(null);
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
      const [abono, perfil, cuentas] = await Promise.all([
        obtenerDetalleComprobanteAbono(abonoId),
        obtenerPerfilSeguro(),
        listarCuentasCobroLocal().catch(() => []),
      ]);
      if (!abono) {
        setContenido(null);
        setNoEncontrado(true);
        return;
      }
      setContenido(
        construirContenidoComprobanteAbono(
          abono,
          perfil.tipo === 'perfil' ? perfil.perfil : null,
          cuentas,
        ),
      );
    } catch {
      setErrorCarga(true);
    } finally {
      setCargando(false);
    }
  }, [abonoId]);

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
      const uri = await generarPdfComprobanteAbono(contenido);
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
