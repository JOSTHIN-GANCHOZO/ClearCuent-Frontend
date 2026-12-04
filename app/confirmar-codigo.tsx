import { useCallback } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';

import { CodigoRecuperacionScreen } from '@/features/cuenta/components/RecuperacionContrasenaScreen';
import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import { useSalidaRecuperacion } from '@/features/cuenta/hooks/useSalidaRecuperacion';

export default function ConfirmarCodigoRoute() {
  const router = useRouter();
  const flujo = useFlujoRecuperacionContrasena();
  const salida = useSalidaRecuperacion();

  // RF-03 CA2: el guard solo actúa con esta pantalla enfocada; montada bajo el login no debe
  // reemplazar la navegación cuando el flujo se limpia tras cambiar la contraseña.
  useFocusEffect(
    useCallback(() => {
      if (!flujo.correo && !flujo.finalizado) {
        salida.permitirSiguienteNavegacion();
        router.replace('/recuperar-contrasena');
      }
    }, [flujo.correo, flujo.finalizado, router, salida]),
  );
  if (!flujo.correo && !flujo.finalizado) return null;

  return (
    <CodigoRecuperacionScreen
      onCambiarCorreo={() => {
        flujo.limpiar();
        salida.permitirSiguienteNavegacion();
        router.replace('/recuperar-contrasena');
      }}
      onNuevaContrasena={() => {
        salida.permitirSiguienteNavegacion();
        router.push('/nueva-contrasena');
      }}
    />
  );
}
