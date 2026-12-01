import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { obtenerPerfilSeguro, type DatosPerfilSeguro } from '@/services/sesion.service';

type EstadoPerfil =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; perfil: DatosPerfilSeguro }
  | { tipo: 'recuperable' }
  | { tipo: 'error' };

function convertirResultado(
  resultado: Awaited<ReturnType<typeof obtenerPerfilSeguro>>,
): EstadoPerfil {
  if (resultado.tipo === 'perfil') return { tipo: 'listo', perfil: resultado.perfil };
  if (resultado.tipo === 'sinPerfil' || resultado.tipo === 'perfilCorrupto') {
    return { tipo: 'recuperable' };
  }
  return { tipo: 'error' };
}

export function usePerfilViewModel() {
  const [estado, setEstado] = useState<EstadoPerfil>({ tipo: 'cargando' });
  const reintentar = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    setEstado(convertirResultado(await obtenerPerfilSeguro()));
  }, []);

  useFocusEffect(useCallback(() => {
    let activo = true;
    const inicio = setTimeout(() => {
      setEstado({ tipo: 'cargando' });
      void obtenerPerfilSeguro().then((resultado) => {
        if (activo) setEstado(convertirResultado(resultado));
      });
    }, 0);
    return () => {
      clearTimeout(inicio);
      activo = false;
    };
  }, []));
  return { estado, reintentar };
}
