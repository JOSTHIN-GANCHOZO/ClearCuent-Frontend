import { useRouter } from 'expo-router';

import { CorreoRecuperacionScreen } from '@/features/cuenta/components/RecuperacionContrasenaScreen';
import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';

export default function RecuperarContrasenaRoute() {
  const router = useRouter();
  const flujo = useFlujoRecuperacionContrasena();
  return (
    <CorreoRecuperacionScreen
      onCodigo={() => router.push('/confirmar-codigo')}
      onLogin={() => {
        // RF-03 CA2: volver al login descarta cualquier correo o comprobante en memoria.
        flujo.limpiar();
        router.replace('/login');
      }}
    />
  );
}
