import { format } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { listarClientes, type ClienteResumen } from '@/db/clientes.repository';
import { obtenerConfigRecordatoriosLocal } from '@/db/recordatorios.repository';
import { hayConexion } from '@/services/clientes.service';
import { observarConexion } from '@/services/conexion.service';
import {
  clasificarEstadoCliente,
  type ClasificacionCliente,
} from '@/features/clientes/estadoCliente';
import { obtenerHoyNegocio } from '@/features/clientes/utils/hoyNegocio';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { useSyncEnVivo } from '@/sync/useSyncEnVivo';

export type FiltroClientes = 'todos' | 'con_deuda' | 'al_dia' | 'en_mora';
export type ResumenClientes = { total: number; conDeuda: number; porCobrar: number };

// RF-13 CA1: el listado añade la clasificación calculada con el "hoy" de la cuenta.
// `clasificacion` es opcional para no romper consumidores que solo usan datos básicos.
export type ClienteListado = ClienteResumen & { clasificacion?: ClasificacionCliente };

type Listo = {
  tipo: 'listo';
  clientes: ClienteListado[];
  resumen?: ResumenClientes;
  online: boolean;
  sincronizando: boolean;
  errorSync: boolean;
  actualizacionIncompleta?: boolean;
};

type Estado = { tipo: 'cargando' } | Listo | { tipo: 'error' };

const resumir = (clientes: ClienteResumen[]): ResumenClientes => ({
  total: clientes.length,
  conDeuda: clientes.filter((cliente) => cliente.saldoPendiente > 0).length,
  porCobrar: clientes.reduce((suma, cliente) => suma + cliente.saldoPendiente, 0),
});

export function useClientesViewModel(): {
  busqueda: string;
  buscar: (texto: string) => Promise<void>;
  cargar: () => Promise<void>;
  sincronizar: () => Promise<void>;
  estado: Estado;
  filtro: FiltroClientes;
  setFiltro: (filtro: FiltroClientes) => void;
  visibles: ClienteListado[];
  resumen: ResumenClientes;
  /** Fecha de negocio usada para RF-13; opcional en el tipo por compatibilidad. */
  hoy?: string;
  /** RF-40 no existe: siempre `null`. */
  diasAnticipacion?: number | null;
} {
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroClientes>('todos');
  const busquedaRef = useRef('');
  const [hoy, setHoy] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const hoyRef = useRef(hoy);
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  // RF-40/RF-13: días de aviso configurados en Ajustes → Recordatorios.
  const diasAnticipacionRef = useRef<number | null>(null);
  const [diasAnticipacion, setDiasAnticipacion] = useState<number | null>(null);

  const clasificarLista = useCallback(
    (clientes: ClienteResumen[], dia: string, dias: number | null = diasAnticipacionRef.current): ClienteListado[] =>
      clientes.map((cliente) => ({
        ...cliente,
        clasificacion: clasificarEstadoCliente({
          hoy: dia,
          proximaCuota: cliente.proximaCuota ?? null,
          tieneCuotaVencida: cliente.tieneCuotaVencida ?? false,
          datosIncompletos: cliente.datosIncompletos ?? false,
          diasAnticipacion: dias,
        }),
      })),
    [],
  );

  const cargarListas = useCallback(async () => {
    const config = await obtenerConfigRecordatoriosLocal().catch(() => null);
    const dias = config?.diasAntes ?? null;
    diasAnticipacionRef.current = dias;
    setDiasAnticipacion(dias);
    // La búsqueda filtra por nombre o teléfono; el resumen siempre usa la lista completa.
    if (!busquedaRef.current.trim()) {
      const todos = await listarClientes('', hoyRef.current);
      return { clientes: todos, resumen: resumir(todos) };
    }
    const [clientes, todos] = await Promise.all([
      listarClientes(busquedaRef.current, hoyRef.current),
      listarClientes('', hoyRef.current),
    ]);
    return { clientes, resumen: resumir(todos) };
  }, []);

  const conLista = useCallback(
    async (cambios: Partial<Omit<Listo, 'tipo' | 'clientes' | 'resumen'>>) => {
      const { clientes, resumen } = await cargarListas();
      const clasificados = clasificarLista(clientes, hoyRef.current);
      setEstado((actual) => ({
        tipo: 'listo',
        clientes: clasificados,
        resumen,
        online: actual.tipo === 'listo' ? actual.online : false,
        sincronizando: false,
        errorSync: false,
        actualizacionIncompleta: false,
        ...cambios,
      }));
    },
    [cargarListas, clasificarLista],
  );

  const cargar = useCallback(async () => {
    try {
      const online = await hayConexion();
      let errorSync = false;
      let actualizacionIncompleta = false;
      if (online) {
        // RF-09/RF-49: el coordinador encadena clientes y ventas; su resultado se
        // traduce a los avisos de la lista sin romper el estado local.
        try {
          const resultado = await sincronizarCuenta();
          if (resultado.estado === 'parcial') actualizacionIncompleta = true;
          else if (resultado.estado !== 'ok') errorSync = true;
        } catch {
          errorSync = true;
        }
      }
      const { clientes, resumen } = await cargarListas();
      setEstado({
        tipo: 'listo',
        clientes: clasificarLista(clientes, hoyRef.current),
        resumen,
        online,
        sincronizando: false,
        errorSync,
        actualizacionIncompleta,
      });
    } catch {
      setEstado({ tipo: 'error' });
    }
  }, [cargarListas, clasificarLista]);

  const sincronizar = useCallback(async () => {
    setEstado((actual) =>
      actual.tipo === 'listo'
        ? { ...actual, sincronizando: true, errorSync: false, actualizacionIncompleta: false }
        : actual,
    );
    try {
      const resultado = await sincronizarCuenta();
      if (resultado.estado === 'ok' || resultado.estado === 'parcial') {
        await conLista({ online: true, actualizacionIncompleta: resultado.estado === 'parcial' });
      } else {
        await conLista({ errorSync: true });
      }
    } catch {
      await conLista({ errorSync: true }).catch(() => undefined);
    } finally {
      // RF-49: nunca dejar la lista indefinidamente en «Sincronizando».
      setEstado((actual) => (actual.tipo === 'listo' ? { ...actual, sincronizando: false } : actual));
    }
  }, [conLista]);

  const buscar = useCallback(
    async (texto: string) => {
      busquedaRef.current = texto;
      setBusqueda(texto);
      try {
        await conLista({});
      } catch {
        setEstado({ tipo: 'error' });
      }
    },
    [conLista],
  );

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));
  useSyncEnVivo(useCallback(() => conLista({}), [conLista]));
  useEffect(
    () =>
      observarConexion((conexion) =>
        setEstado((actual) =>
          actual.tipo === 'listo' ? { ...actual, online: conexion !== 'desconectado' } : actual,
        ),
      ),
    [],
  );

  // RF-13/RF-24 CA6: el estado depende del día de negocio. Se recalcula solo por
  // intervalo y al volver la app al primer plano, con la fecha de la zona del perfil.
  useEffect(() => {
    let activo = true;
    const revisarDia = async () => {
      try {
        const actual = await obtenerHoyNegocio();
        if (!activo || actual === hoyRef.current) return;
        hoyRef.current = actual;
        setHoy(actual);
        // RF-13: al cambiar el día de negocio se vuelve a clasificar con el nuevo "hoy".
        await conLista({});
      } catch {
        // Se conserva la fecha disponible; el siguiente intento la corregirá.
      }
    };
    void revisarDia();
    const intervalo = setInterval(() => void revisarDia(), 60_000);
    const suscripcion = AppState.addEventListener('change', (appEstado) => {
      if (appEstado === 'active') {
        void revisarDia();
        void conLista({}).catch(() => setEstado({ tipo: 'error' }));
      }
    });
    return () => {
      activo = false;
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [conLista]);

  const visibles = useMemo(() => {
    if (estado.tipo !== 'listo') return [];
    if (filtro === 'con_deuda') return estado.clientes.filter((cliente) => cliente.saldoPendiente > 0);
    if (filtro === 'al_dia') return estado.clientes.filter((cliente) => cliente.saldoPendiente <= 0);
    if (filtro === 'en_mora') {
      return estado.clientes.filter((cliente) => cliente.clasificacion?.estado === 'en_mora');
    }
    return estado.clientes;
  }, [estado, filtro]);

  const resumen: ResumenClientes =
    estado.tipo === 'listo'
      ? (estado.resumen ?? { total: 0, conDeuda: 0, porCobrar: 0 })
      : { total: 0, conDeuda: 0, porCobrar: 0 };

  return {
    busqueda,
    buscar,
    cargar,
    sincronizar,
    estado,
    filtro,
    setFiltro,
    visibles,
    resumen,
    hoy,
    diasAnticipacion,
  };
}
