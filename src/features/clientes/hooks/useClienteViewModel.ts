import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { obtenerCliente, obtenerResumenCliente, type ClienteLocal, type ResumenCliente } from '@/db/clientes.repository';
import {
  cambiarRecordatoriosClienteOnline,
  hayConexion,
} from '@/services/clientes.service';
import { observarConexion } from '@/services/conexion.service';

type Estado =
  | { tipo: 'cargando' }
  | {
      tipo: 'listo';
      cliente: ClienteLocal;
      resumen: ResumenCliente;
      online: boolean;
      guardandoRecordatorios: boolean;
      errorRecordatorios: string | null;
    }
  | { tipo: 'error' };

export function useClienteViewModel(id: string) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const guardandoRef = useRef(false);
  const cargar = useCallback(async () => {
    try {
      const [cliente, resumen, online] = await Promise.all([
        obtenerCliente(id),
        obtenerResumenCliente(id).catch(() => null),
        hayConexion(),
      ]);
      setEstado(cliente ? {
        tipo: 'listo',
        cliente,
        resumen: resumen ?? { saldoPendiente: 0, ultimaActividad: null, creditos: 0 },
        online,
        guardandoRecordatorios: false,
        errorRecordatorios: null,
      } : { tipo: 'error' });
    } catch { setEstado({ tipo: 'error' }); }
  }, [id]);

  const cambiarRecordatorios = useCallback(async (activos: boolean) => {
    if (guardandoRef.current) return;
    guardandoRef.current = true;
    setEstado((actual) => actual.tipo === 'listo'
      ? { ...actual, guardandoRecordatorios: true, errorRecordatorios: null }
      : actual);
    const resultado = await cambiarRecordatoriosClienteOnline(id, activos).catch(() => 'error' as const);
    if (resultado === 'exito') {
      // RF-14 CA1-CA2: la UI adopta el valor canónico persistido desde la respuesta,
      // no el valor solicitado por el interruptor.
      const clienteConfirmado = await obtenerCliente(id).catch(() => null);
      setEstado((actual) => actual.tipo === 'listo'
        ? clienteConfirmado ? {
            ...actual,
            cliente: clienteConfirmado,
            guardandoRecordatorios: false,
            errorRecordatorios: null,
          } : {
            ...actual,
            guardandoRecordatorios: false,
            errorRecordatorios: 'No pudimos confirmar el cambio. Inténtalo nuevamente.',
          }
        : actual);
    } else {
      const mensaje = resultado === 'sinConexion'
        ? 'Conéctate a internet para cambiar los recordatorios.'
        : resultado === 'inexistente'
          ? 'Este cliente ya no está disponible.'
          : 'No pudimos guardar el cambio. Inténtalo nuevamente.';
      setEstado((actual) => actual.tipo === 'listo'
        ? { ...actual, guardandoRecordatorios: false, errorRecordatorios: mensaje }
        : actual);
    }
    guardandoRef.current = false;
  }, [id]);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));
  useEffect(() => observarConexion((conexion) => setEstado((actual) => actual.tipo === 'listo' ? { ...actual, online: conexion !== 'desconectado' } : actual)), []);
  return { estado, cargar, cambiarRecordatorios };
}
