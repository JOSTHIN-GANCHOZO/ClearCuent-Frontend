import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { obtenerPerfilSeguro } from '@/services/sesion.service';

export type IdentidadPanel = { nombre: string; negocio: string } | null;

// Nombre y negocio para el saludo del panel. Se lee del perfil local ya guardado
// (RF-02); si no está disponible se usa el saludo genérico sin bloquear el panel.
export function useIdentidadPanel(): IdentidadPanel {
  const [identidad, setIdentidad] = useState<IdentidadPanel>(null);

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      void obtenerPerfilSeguro()
        .then((resultado) => {
          if (!activo || resultado.tipo !== 'perfil') return;
          setIdentidad({ nombre: resultado.perfil.nombre, negocio: resultado.perfil.negocio });
        })
        .catch(() => undefined);
      return () => {
        activo = false;
      };
    }, []),
  );

  return identidad;
}
