import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { listarClientes, type ClienteLocal } from '@/db/clientes.repository';
import { hayConexion } from '@/services/clientes.service';
import { sincronizarClientes } from '@/sync/clientesSync.service';

type Listo = {
  tipo: 'listo';
  clientes: ClienteLocal[];
  online: boolean;
  sincronizando: boolean;
  errorSync: boolean;
  actualizacionIncompleta?: boolean;
};

type Estado = { tipo: 'cargando' } | Listo | { tipo: 'error' };

export function useClientesViewModel() {
  const [busqueda, setBusqueda] = useState('');
  const busquedaRef = useRef('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  const conLista = useCallback(async (cambios: Partial<Omit<Listo, 'tipo' | 'clientes'>>) => {
    const clientes = await listarClientes(busquedaRef.current);
    setEstado((actual) => ({
      tipo: 'listo',
      clientes,
      online: actual.tipo === 'listo' ? actual.online : false,
      sincronizando: false,
      errorSync: false,
      actualizacionIncompleta: false,
      ...cambios,
    }));
  }, []);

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
      const clientes = await listarClientes(busquedaRef.current);
      setEstado({ tipo: 'listo', clientes, online, sincronizando: false, errorSync, actualizacionIncompleta });
    } catch {
      setEstado({ tipo: 'error' });
    }
  }, []);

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

  const buscar = useCallback(async (texto: string) => {
    busquedaRef.current = texto;
    setBusqueda(texto);
    try {
      const clientes = await listarClientes(texto);
      setEstado((actual) =>
        actual.tipo === 'listo'
          ? { ...actual, clientes }
          : { tipo: 'listo', clientes, online: false, sincronizando: false, errorSync: false, actualizacionIncompleta: false },
      );
    } catch {
      setEstado({ tipo: 'error' });
    }
  }, []);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));
  return { busqueda, buscar, cargar, sincronizar, estado };
}
