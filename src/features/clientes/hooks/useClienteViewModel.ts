import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import {
  listarHistorialCliente,
  obtenerCliente,
  obtenerComportamientoCliente,
  obtenerCreditosActivosCliente,
  obtenerResumenCliente,
  type ClienteLocal,
  type ComportamientoPagoCliente,
  type CreditoActivoCliente,
  type EventoHistorialCliente,
  type ResumenCliente,
} from '@/db/clientes.repository';
import { listarCuentasCobroLocal, type CuentaCobroLocal } from '@/db/cuentasCobro.repository';
import { obtenerConfigRecordatoriosLocal } from '@/db/recordatorios.repository';
import { listarCuentasCobroOnline } from '@/services/cuentasCobro.service';
import {
  clasificarEstadoCliente,
  type ClasificacionCliente,
  type ProximaCuotaCliente,
} from '@/features/clientes/estadoCliente';
import { obtenerHoyNegocio } from '@/features/clientes/utils/hoyNegocio';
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
      /** RF-12 CA3: opcional en el tipo por compatibilidad con consumidores previos. */
      creditos?: CreditoActivoCliente[];
      /** RF-12 CA2: opcional en el tipo por compatibilidad con consumidores previos. */
      historial?: EventoHistorialCliente[];
      /** RF-13: opcional en el tipo por compatibilidad con consumidores previos. */
      clasificacion?: ClasificacionCliente;
      comportamientoPago?: ComportamientoPagoCliente;
      cuentasCobro?: CuentaCobroLocal[];
      online: boolean;
      guardandoRecordatorios: boolean;
      errorRecordatorios: string | null;
    }
  | { tipo: 'error' };

// RF-13 CA1-CA2: agrega la información de los créditos activos a una única
// clasificación para el perfil, con el mismo criterio que la lista.
// RF-13: si no se pudieron leer los créditos y hay saldo, el estado no puede
// asegurarse como «al día»; se deja pendiente de confirmar.
function clasificarCredito(
  creditos: CreditoActivoCliente[],
  hoy: string,
  creditosDisponibles = true,
  saldoPendiente = 0,
  diasAnticipacion: number | null = null,
): ClasificacionCliente {
  if (!creditosDisponibles) {
    // Sin créditos legibles solo se puede afirmar «Al día» si no hay saldo.
    return saldoPendiente > 0
      ? {
          estado: 'pendiente_configuracion',
          detalle: 'No pudimos leer los créditos de este cliente.',
        }
      : { estado: 'al_dia', detalle: 'Sin cuotas pendientes.' };
  }
  let proximaCuota: ProximaCuotaCliente | null = null;
  for (const credito of creditos) {
    if (!credito.proximaCuota) continue;
    if (
      !proximaCuota ||
      credito.proximaCuota.fechaVencimiento < proximaCuota.fecha ||
      (credito.proximaCuota.fechaVencimiento === proximaCuota.fecha &&
        credito.proximaCuota.numero < proximaCuota.numero)
    ) {
      proximaCuota = {
        fecha: credito.proximaCuota.fechaVencimiento,
        numero: credito.proximaCuota.numero,
        pendiente: credito.proximaCuota.pendiente,
      };
    }
  }
  return clasificarEstadoCliente({
    hoy,
    proximaCuota,
    // La próxima cuota de un crédito es la primera pendiente: si alguna venció,
    // esa es su próxima y queda marcada como mora.
    tieneCuotaVencida: creditos.some(
      (credito) => credito.proximaCuota && credito.proximaCuota.fechaVencimiento < hoy,
    ),
    datosIncompletos: creditos.some((credito) => credito.datosIncompletos),
    diasAnticipacion,
  });
}

// RF-12: las lecturas complementarias (créditos e historial) no deben tumbar el
// perfil si fallan; se degradan a listas vacías y el resto sigue disponible.
async function intentarLectura<T>(operacion: () => Promise<T>): Promise<T | null> {
  try {
    return await operacion();
  } catch {
    return null;
  }
}

export function useClienteViewModel(id: string) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const guardandoRef = useRef(false);
  const hoyRef = useRef<string | null>(null);
  const cargar = useCallback(async () => {
    try {
      const hoy = await obtenerHoyNegocio();
      hoyRef.current = hoy;
      const [cliente, resumen, creditosCargados, historialCargado, online, configRecordatorios, comportamientoPago, cuentasLocales, cuentasOnline] = await Promise.all([
        obtenerCliente(id),
        intentarLectura(() => obtenerResumenCliente(id)),
        intentarLectura(() => obtenerCreditosActivosCliente(id)),
        intentarLectura(() => listarHistorialCliente(id)),
        hayConexion(),
        intentarLectura(() => obtenerConfigRecordatoriosLocal()),
        intentarLectura(() => obtenerComportamientoCliente(id, hoy)),
        intentarLectura(() => listarCuentasCobroLocal()),
        listarCuentasCobroOnline().catch(() => null),
      ]);
      const cuentasCobro = cuentasOnline?.tipo === 'exito' ? cuentasOnline.cuentas : cuentasLocales;
      const creditos = creditosCargados ?? [];
      const historial = historialCargado ?? [];
      setEstado(cliente ? {
        tipo: 'listo',
        cliente,
        resumen: resumen ?? { saldoPendiente: 0, ultimaActividad: null, creditos: 0 },
        creditos,
        historial,
        clasificacion: clasificarCredito(
          creditos,
          hoy,
          creditosCargados !== null,
          resumen?.saldoPendiente ?? 0,
          configRecordatorios?.diasAntes ?? null,
        ),
        comportamientoPago: comportamientoPago ?? 'sin_creditos',
        cuentasCobro: cuentasCobro ?? [],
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

  // RF-13: el perfil también debe reclasificarse al cambiar el día de negocio o
  // al volver la app a primer plano, no solo al enfocar la pantalla.
  useEffect(() => {
    let activo = true;
    const revisarDia = async () => {
      try {
        const actual = await obtenerHoyNegocio();
        if (activo && hoyRef.current !== null && actual !== hoyRef.current) void cargar();
      } catch {
        // Se conserva la fecha disponible hasta el siguiente intento.
      }
    };
    const intervalo = setInterval(() => void revisarDia(), 60_000);
    const suscripcion = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp === 'active') void revisarDia();
    });
    return () => {
      activo = false;
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [cargar]);

  return { estado, cargar, cambiarRecordatorios };
}
