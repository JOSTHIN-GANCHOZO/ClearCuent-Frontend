import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import { useNavigation } from 'expo-router';

import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';

type AccionNavegacion = { type: string; payload?: unknown; source?: string; target?: string };
type EventoSalida = { data: { action: AccionNavegacion }; preventDefault: () => void };
type NavegacionSalida = {
  addListener: (evento: 'beforeRemove', listener: (evento: EventoSalida) => void) => () => void;
  dispatch: (accion: AccionNavegacion) => void;
};

// RF-03 CA2: salir desde código o contraseña confirma y elimina el estado solo en memoria.
export function useSalidaRecuperacion(): { permitirSiguienteNavegacion: () => void } {
  const navigation = useNavigation() as unknown as NavegacionSalida;
  const flujo = useFlujoRecuperacionContrasena();
  const permitir = useRef(false);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (evento) => {
        if (permitir.current) {
          permitir.current = false;
          return;
        }
        // RF-03 CA2/CA3: tras completar el cambio, la salida al login no debe pedir confirmación.
        if (flujo.finalizado) return;
        evento.preventDefault();
        Alert.alert('¿Salir de la recuperación?', 'Se borrarán los datos de este proceso.', [
          { text: 'Seguir recuperando', style: 'cancel' },
          {
            text: 'Salir',
            style: 'destructive',
            onPress: () => {
              flujo.limpiar();
              permitir.current = true;
              navigation.dispatch(evento.data.action);
            },
          },
        ]);
      }),
    [flujo, navigation],
  );

  const permitirSiguienteNavegacion = useCallback(() => {
    permitir.current = true;
  }, []);
  return useMemo(
    () => ({ permitirSiguienteNavegacion }),
    [permitirSiguienteNavegacion],
  );
}
