import { useRouter } from 'expo-router';

import { RegistroScreen } from '@/features/cuenta/components/RegistroScreen';
import { useRegistroAutenticacionViewModel } from '@/features/cuenta/hooks/useRegistroAutenticacionViewModel';

export default function RegistroRoute() {
  const router = useRouter();
  const { confirmarCodigo, registrar, solicitarCodigo } = useRegistroAutenticacionViewModel();

  const volver = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/login');
  };

  return (
    <RegistroScreen
      // RF-01 CA1: se sustituye el formulario para que la contraseña no quede en el historial.
      onExito={() => router.replace('/cuenta-creada')}
      onIrLogin={() => router.replace('/login')}
      onVolver={volver}
      onConfirmarCodigo={confirmarCodigo}
      onRegistrar={registrar}
      onSolicitarCodigo={solicitarCodigo}
    />
  );
}
