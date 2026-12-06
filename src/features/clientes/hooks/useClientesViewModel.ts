import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { listarClientes, type ClienteResumen } from '@/db/clientes.repository';
import { hayConexion } from '@/services/clientes.service';
import { observarConexion } from '@/services/conexion.service';
import { sincronizarClientes } from '@/sync/clientesSync.service';

export type FiltroClientes = 'todos' | 'con_deuda' | 'al_dia';
export type ResumenClientes = { total: number; conDeuda: number; porCobrar: number };

type Listo = {
  tipo: 'listo';
  clientes: ClienteResumen[];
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

export function useClientesViewModel() {
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroClientes>('todos');
  const busquedaRef = useRef('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  const cargarListas = useCallback(async () => {
    // La búsqueda filtra por nombre o teléfono; el resumen siempre usa la lista completa.
    const [clientes, todos] = await Promise.all([
      listarClientes(busquedaRef.current),
      listarClientes(''),
    ]);
    return { clientes, resumen: resumir(todos) };
  }, []);

  const conLista = useCallback(
    async (cambios: Partial<Omit<Listo, 'tipo' | 'clientes' | 'resumen'>>) => {
      const { clientes, resumen } = await cargarListas();
      setEstado((actual) => ({
        tipo: 'listo',
        clientes,
        resumen,
        online: actual.tipo === 'listo' ? actual.online : false,
        sincronizando: false,
        errorSync: false,
        actualizacionIncompleta: false,
        ...cambios,
      }));
    },
    [cargarListas],
  );

  const cargar = useCallback(async () => {
    try {
      const online = await hayConexion();
      let errorSync = false;
      let actualizacionIncompleta = false;
      if (online) {
        // RF-09: un fallo de sincronización se muestra; la lista local sigue disponible.
        try {
          const resultado = await sincronizarClientes();
          actualizacionIncompleta = resultado?.descarga === 'fallida';
        } catch {
          errorSync = true;
        }
      }
      const { clientes, resumen } = await cargarListas();
      setEstado({ tipo: 'listo', clientes, resumen, online, sincronizando: false, errorSync, actualizacionIncompleta });
    } catch {
      setEstado({ tipo: 'error' });
    }
  }, [cargarListas]);

  const sincronizar = useCallback(async () => {
    setEstado((actual) =>
      actual.tipo === 'listo'
        ? { ...actual, sincronizando: true, errorSync: false, actualizacionIncompleta: false }
        : actual,
    );
    try {
      const resultado = await sincronizarClientes();
      await conLista({ online: true, actualizacionIncompleta: resultado?.descarga === 'fallida' });
    } catch {
      await conLista({ errorSync: true });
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
  useEffect(
    () =>
      observarConexion((conexion) =>
        setEstado((actual) =>
          actual.tipo === 'listo' ? { ...actual, online: conexion !== 'desconectado' } : actual,
        ),
      ),
    [],
  );

  const visibles = useMemo(() => {
    if (estado.tipo !== 'listo') return [];
    if (filtro === 'con_deuda') return estado.clientes.filter((cliente) => cliente.saldoPendiente > 0);
    if (filtro === 'al_dia') return estado.clientes.filter((cliente) => cliente.saldoPendiente <= 0);
    return estado.clientes;
  }, [estado, filtro]);

  const resumen: ResumenClientes =
    estado.tipo === 'listo'
      ? (estado.resumen ?? { total: 0, conDeuda: 0, porCobrar: 0 })
      : { total: 0, conDeuda: 0, porCobrar: 0 };

  return { busqueda, buscar, cargar, sincronizar, estado, filtro, setFiltro, visibles, resumen };
}
