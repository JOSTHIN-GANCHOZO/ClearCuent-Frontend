import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import {
  iniciarLogoutTemporal,
  reanudarLogoutTemporal,
  type ResultadoLogoutTemporal,
} from '@/services/logout.service';
import {
  obtenerEstadoPreparacionLogout,
  obtenerPerfilSeguro,
  type DatosPerfilSeguro,
} from '@/services/sesion.service';

type EstadoPerfil =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; perfil: DatosPerfilSeguro }
  | { tipo: 'recuperable' }
  | { tipo: 'error' };

export type EstadoLogoutPerfil =
  | { tipo: 'inactivo' }
  | { tipo: 'procesando' }
  | { tipo: 'sinConexion' }
  | { tipo: 'pendientes' }
  | { tipo: 'sesionNoDisponible' }
  | { tipo: 'limiteSolicitudes' }
  | { tipo: 'errorTecnico' }
  | { tipo: 'errorLimpieza' };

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
  const [estadoLogout, setEstadoLogout] = useState<EstadoLogoutPerfil>({ tipo: 'inactivo' });
  const logoutEnCursoRef = useRef(false);
  const reanudarRef = useRef(false);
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

  const cerrarSesion = useCallback(async () => {
    if (logoutEnCursoRef.current) return;
    logoutEnCursoRef.current = true;
    setEstadoLogout({ tipo: 'procesando' });
    let resultado: ResultadoLogoutTemporal;
    try {
      resultado = reanudarRef.current
        ? await reanudarLogoutTemporal()
        : await iniciarLogoutTemporal();
    } catch {
      resultado = { tipo: 'errorTecnico' };
    } finally {
      logoutEnCursoRef.current = false;
    }
    if (resultado.tipo === 'exito') return;

    const preparacion = await obtenerEstadoPreparacionLogout();
    reanudarRef.current = preparacion.tipo === 'logoutEnProgreso';
    setEstadoLogout({ tipo: resultado.tipo });
  }, []);

  return { cerrarSesion, estado, estadoLogout, reintentar };
}
