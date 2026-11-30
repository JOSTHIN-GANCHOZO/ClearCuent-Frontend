import { useRouter } from 'expo-router';

import { RegistroScreen } from '@/features/cuenta/components/RegistroScreen';
import { useRegistroAutenticacionViewModel } from '@/features/cuenta/hooks/useRegistroAutenticacionViewModel';

export default function RegistroRoute() {
  const router = useRouter();
  const { registrar } = useRegistroAutenticacionViewModel();

  return (
    <RegistroScreen
      // RF-01 CA1: se sustituye el formulario para que la contraseña no quede en el historial.
      onExito={() => router.replace('/cuenta-creada')}
      onIrLogin={() => router.replace('/login')}
      onRegistrar={registrar}
    />
  );
}
