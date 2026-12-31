import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { observarConexion } from '@/services/conexion.service';
import {
  iniciarLogoutTemporal,
  reanudarLogoutTemporal,
  type ResultadoLogoutTemporal,
} from '@/services/logout.service';
import {
  actualizarPerfilOnline,
  eliminarCuentaOnline,
  type ResultadoEditarPerfil,
  type ResultadoEliminarCuenta,
} from '@/services/perfil-sesion.service';
import {
  obtenerEstadoPreparacionLogout,
  obtenerPerfilSeguro,
  type DatosPerfilSeguro,
} from '@/services/sesion.service';
import { obtenerEstadoOffline, type EstadoOffline } from '@/sync/estadoOffline.service';
import { comprobarPendientesLogout } from '@/sync/precondicionesLogout.service';

type EstadoPerfil =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; perfil: DatosPerfilSeguro }
  | { tipo: 'recuperable' }
  | { tipo: 'error' };

export type EstadoLogoutPerfil =
  | { tipo: 'inactivo' }
  | { tipo: 'procesando' }
  | Exclude<ResultadoLogoutTemporal, { tipo: 'exito' }>;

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
  const [online, setOnline] = useState(true);
  const [estadoOffline, setEstadoOffline] = useState<EstadoOffline>({
    nivel: 'normal',
    diasSinSincronizar: 0,
  });
  const [pendientesSync, setPendientesSync] = useState(0);
  const [editandoPerfil, setEditandoPerfil] = useState(false);
  const [eliminandoCuenta, setEliminandoCuenta] = useState(false);
  const logoutEnCursoRef = useRef(false);
  const reanudarRef = useRef(false);

  useEffect(() => observarConexion((e) => setOnline(e !== 'desconectado')), []);

  const cargar = useCallback(async () => {
    const [resultadoPerfil, off, pendientes] = await Promise.all([
      obtenerPerfilSeguro(),
      obtenerEstadoOffline(),
      comprobarPendientesLogout().catch(() => ({ tipo: 'errorLectura' as const })),
    ]);
    setEstado(convertirResultado(resultadoPerfil));
    setEstadoOffline(off);
    setPendientesSync(pendientes.tipo === 'pendientes' ? pendientes.pendientes : 0);
  }, []);

  const reintentar = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    await cargar();
  }, [cargar]);

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      const inicio = setTimeout(() => {
        // Refresca en segundo plano si ya hay perfil cargado para evitar parpadeo al esqueleto.
        void cargar().catch(() => {
          if (activo) {
            setEstado((prev) => (prev.tipo === 'listo' ? prev : { tipo: 'error' }));
          }
        });
      }, 0);
      return () => {
        clearTimeout(inicio);
        activo = false;
      };
    }, [cargar]),
  );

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
    setEstadoLogout(resultado);
  }, []);

  const editarPerfil = useCallback(
    async (cambios: {
      nombre: string;
      negocio: string;
      zonaHoraria: string;
    }): Promise<ResultadoEditarPerfil> => {
      setEditandoPerfil(true);
      try {
        const res = await actualizarPerfilOnline(cambios);
        if (res.tipo === 'exito') {
          setEstado({ tipo: 'listo', perfil: res.perfil });
        }
        return res;
      } finally {
        setEditandoPerfil(false);
      }
    },
    [],
  );

  const eliminarCuenta = useCallback(async (contrasena: string): Promise<ResultadoEliminarCuenta> => {
    setEliminandoCuenta(true);
    try {
      return await eliminarCuentaOnline(contrasena);
    } finally {
      setEliminandoCuenta(false);
    }
  }, []);

  return {
    cerrarSesion,
    editarPerfil,
    editandoPerfil,
    eliminarCuenta,
    eliminandoCuenta,
    estado,
    estadoLogout,
    estadoOffline,
    online,
    pendientesSync,
    reintentar,
  };
}
