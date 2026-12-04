import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';

import { NuevaContrasenaScreen } from '@/features/cuenta/components/RecuperacionContrasenaScreen';
import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import { useSalidaRecuperacion } from '@/features/cuenta/hooks/useSalidaRecuperacion';

export default function NuevaContrasenaRoute() {
  const router = useRouter();
  const flujo = useFlujoRecuperacionContrasena();
  const salida = useSalidaRecuperacion();
  // RF-03 CA2: evita que la limpieza del flujo redirija esta ruta mientras navega al login.
  const finalizadoRef = useRef(false);
  const comprobanteValido = Boolean(flujo.correo && flujo.comprobante);

  useEffect(() => {
    // RF-03 CA2: tras el éxito la ruta ya navega al login; el guard no debe volver al correo.
    if (!comprobanteValido && !finalizadoRef.current && !flujo.finalizado) {
      flujo.limpiar();
      salida.permitirSiguienteNavegacion();
      router.replace('/recuperar-contrasena');
    }
  }, [comprobanteValido, flujo, router, salida]);
  if (!comprobanteValido && !flujo.finalizado) return null;

  return (
    <NuevaContrasenaScreen
      onExito={() => {
        finalizadoRef.current = true;
        flujo.finalizar();
        salida.permitirSiguienteNavegacion();
        // RF-03 CA2/CA3: el login consume el correo solo desde memoria, sin parámetros ni autologin.
        router.dismissTo('/login');
      }}
    />
  );
}
