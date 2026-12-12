import { format } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { listarCuotasAtencion, type CuotasAtencion } from '@/db/panel.repository';
import {
  CONFIG_RECORDATORIOS_DEFECTO,
  listarHistorialRecordatoriosLocal,
  obtenerConfigRecordatoriosLocal,
  type RecordatorioHistorialDetalle,
} from '@/db/recordatorios.repository';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';

const CUOTAS_VACIAS: CuotasAtencion = { hoy: [], proximas: [], vencidas: [] };

async function obtenerHoyCuenta(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Respaldo con fecha del dispositivo.
  }
  return format(new Date(), 'yyyy-MM-dd');
}

// RF-34 / RF-42 / RF-43: ViewModel del centro de recordatorios y avisos de cobro.
export function useRecordatoriosCentroViewModel() {
  const [cuotas, setCuotas] = useState<CuotasAtencion>(CUOTAS_VACIAS);
  const [historial, setHistorial] = useState<RecordatorioHistorialDetalle[]>([]);
  const [diasAntes, setDiasAntes] = useState(CONFIG_RECORDATORIOS_DEFECTO.diasAntes);
  const [cargando, setCargando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState(false);
  const enSync = useRef(false);
  const montado = useRef(true);

  useEffect(() => () => {
    montado.current = false;
  }, []);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const cargar = useCallback(async () => {
    setError(false);
    try {
      const [hoy, config] = await Promise.all([
        obtenerHoyCuenta(),
        obtenerConfigRecordatoriosLocal().catch(() => CONFIG_RECORDATORIOS_DEFECTO),
      ]);
      const [cuotasAtencion, historialRec] = await Promise.all([
        listarCuotasAtencion(hoy, config.diasAntes),
        listarHistorialRecordatoriosLocal(),
      ]);
      if (!montado.current) return;
      setDiasAntes(config.diasAntes);
      setCuotas(cuotasAtencion);
      setHistorial(historialRec);
    } catch {
      if (montado.current) setError(true);
    } finally {
      if (montado.current) setCargando(false);
    }
  }, []);

  const sincronizar = useCallback(async () => {
    if (enSync.current) return;
    enSync.current = true;
    if (montado.current) setSincronizando(true);
    try {
      const res = await sincronizarCuenta();
      if (!montado.current) return;
      if (res.estado === 'sinConexion') setOnline(false);
      else setOnline(true);
      await cargar();
    } catch (err) {
      if (montado.current && esErrorSinConexion(err)) setOnline(false);
    } finally {
      enSync.current = false;
      if (montado.current) setSincronizando(false);
    }
  }, [cargar]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
      if (online) void sincronizar();
    }, [cargar, online, sincronizar]),
  );

  return {
    cuotas,
    historial,
    diasAntes,
    cargando,
    sincronizando,
    online,
    error,
    cargar,
    sincronizar,
  };
}
