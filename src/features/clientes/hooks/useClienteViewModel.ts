import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { obtenerCliente, type ClienteLocal } from '@/db/clientes.repository';
import { hayConexion } from '@/services/clientes.service';

type Estado = { tipo: 'cargando' } | { tipo: 'listo'; cliente: ClienteLocal; online: boolean } | { tipo: 'error' };

export function useClienteViewModel(id: string) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const cargar = useCallback(async () => {
    try {
      const [cliente, online] = await Promise.all([obtenerCliente(id), hayConexion()]);
      setEstado(cliente ? { tipo: 'listo', cliente, online } : { tipo: 'error' });
    } catch { setEstado({ tipo: 'error' }); }
  }, [id]);
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));
  return { estado, cargar };
}
