import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { hayConexion } from '@/services/conexion.service';
import {
  sincronizarCuentaEnSegundoPlano,
  suscribirSyncCompletado,
} from '@/sync/coordinadorSync.service';

const INTERVALO_SYNC_MS = 20_000;

/**
 * Mantiene únicamente la pantalla enfocada actualizada en segundo plano:
 * sincroniza al volver del segundo plano y cada 20s mientras hay conexión,
 * ejecutando `onActualizar` cuando una sincronización termina con éxito.
 */
export function useSyncEnVivo(onActualizar: () => void | Promise<void>): void {
  const onActualizarRef = useRef(onActualizar);
  useEffect(() => {
    onActualizarRef.current = onActualizar;
  }, [onActualizar]);

  useFocusEffect(
    useCallback(() => {
      if (process.env.NODE_ENV === 'test') return undefined;

      const desuscribir = suscribirSyncCompletado(() => {
        void onActualizarRef.current();
      });

      const dispararSync = () => {
        if (AppState.currentState !== 'active') return;
        void hayConexion()
          .then((conectado) => {
            if (conectado) void sincronizarCuentaEnSegundoPlano();
          })
          .catch(() => undefined);
      };

      const suscripcionApp = AppState.addEventListener('change', (estado) => {
        if (estado === 'active') dispararSync();
      });
      const intervalo = setInterval(dispararSync, INTERVALO_SYNC_MS);

      return () => {
        desuscribir();
        suscripcionApp.remove();
        clearInterval(intervalo);
      };
    }, []),
  );
}
