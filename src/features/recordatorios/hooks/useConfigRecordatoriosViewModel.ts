import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  CONFIG_RECORDATORIOS_DEFECTO,
  obtenerConfigRecordatoriosLocal,
} from '@/db/recordatorios.repository';
import { configRecordatoriosSchema } from '@/features/recordatorios/schemas/configRecordatorio.schema';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import {
  guardarConfigRecordatoriosOnline,
  obtenerConfigRecordatoriosOnline,
} from '@/services/recordatorios.service';

// RF-40 CA1-CA4: configuración de recordatorios (edición solo online).
export function useConfigRecordatoriosViewModel() {
  const [diasAntes, setDiasAntes] = useState(CONFIG_RECORDATORIOS_DEFECTO.diasAntes);
  const [avisoDiaVencimiento, setAvisoDiaVencimiento] = useState(
    CONFIG_RECORDATORIOS_DEFECTO.avisoDiaVencimiento,
  );
  const [frecuenciaMora, setFrecuenciaMora] = useState(
    CONFIG_RECORDATORIOS_DEFECTO.frecuenciaMora,
  );
  const [maxRecordatorios, setMaxRecordatorios] = useState(
    CONFIG_RECORDATORIOS_DEFECTO.maxRecordatorios,
  );
  const [horaEnvio, setHoraEnvio] = useState(CONFIG_RECORDATORIOS_DEFECTO.horaEnvio);
  const [plantillaMensaje, setPlantillaMensaje] = useState(
    CONFIG_RECORDATORIOS_DEFECTO.plantillaMensaje,
  );

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardadoOk, setGuardadoOk] = useState(false);
  const enCurso = useRef(false);
  const montado = useRef(true);

  useEffect(() => () => {
    montado.current = false;
  }, []);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const aplicarValores = useCallback(
    (c: typeof CONFIG_RECORDATORIOS_DEFECTO) => {
      if (!montado.current) return;
      setDiasAntes(c.diasAntes);
      setAvisoDiaVencimiento(c.avisoDiaVencimiento);
      setFrecuenciaMora(c.frecuenciaMora);
      setMaxRecordatorios(c.maxRecordatorios);
      setHoraEnvio(c.horaEnvio);
      setPlantillaMensaje(c.plantillaMensaje);
    },
    [],
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const local = await obtenerConfigRecordatoriosLocal();
      aplicarValores(local);
      if (online) {
        const remota = await obtenerConfigRecordatoriosOnline();
        aplicarValores(remota);
      }
    } catch (err) {
      if (montado.current && !esErrorSinConexion(err)) {
        setError('No pudimos actualizar la configuración desde el servidor.');
      }
    } finally {
      if (montado.current) setCargando(false);
    }
  }, [aplicarValores, online]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const guardar = useCallback(async (): Promise<boolean> => {
    setGuardadoOk(false);
    setError(null);
    if (!online) {
      setError('Necesitas conexión a internet para guardar la configuración.');
      return false;
    }
    const validacion = configRecordatoriosSchema.safeParse({
      diasAntes,
      avisoDiaVencimiento,
      frecuenciaMora,
      maxRecordatorios,
      horaEnvio,
      plantillaMensaje,
    });
    if (!validacion.success) {
      setError(validacion.error.issues[0]?.message ?? 'Revisa los datos ingresados.');
      return false;
    }
    if (enCurso.current) return false;
    enCurso.current = true;
    setGuardando(true);
    try {
      const actualizada = await guardarConfigRecordatoriosOnline(validacion.data);
      aplicarValores(actualizada);
      if (montado.current) setGuardadoOk(true);
      return true;
    } catch (err) {
      if (montado.current) {
        setError(
          esErrorSinConexion(err)
            ? 'Sin conexión a internet. Intenta nuevamente cuando tengas red.'
            : 'No pudimos guardar la configuración.',
        );
      }
      return false;
    } finally {
      enCurso.current = false;
      if (montado.current) setGuardando(false);
    }
  }, [
    aplicarValores,
    avisoDiaVencimiento,
    diasAntes,
    frecuenciaMora,
    horaEnvio,
    maxRecordatorios,
    online,
    plantillaMensaje,
  ]);

  return {
    diasAntes,
    setDiasAntes,
    avisoDiaVencimiento,
    setAvisoDiaVencimiento,
    frecuenciaMora,
    setFrecuenciaMora,
    maxRecordatorios,
    setMaxRecordatorios,
    horaEnvio,
    setHoraEnvio,
    plantillaMensaje,
    setPlantillaMensaje,
    cargando,
    guardando,
    online,
    error,
    guardadoOk,
    cargar,
    guardar,
  };
}
