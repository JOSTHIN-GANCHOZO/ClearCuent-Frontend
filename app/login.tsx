import { type Href, useRouter } from 'expo-router';

import { LoginScreen } from '@/features/cuenta/components/LoginScreen';
import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import { useAutenticacionViewModel } from '@/features/cuenta/hooks/useAutenticacionViewModel';

export default function LoginRoute() {
  const router = useRouter();
  const flujo = useFlujoRecuperacionContrasena();
  // RF-03 CA2/CA3: el correo permanece solo en memoria para precargar Login; no viaja en la ruta.
  const correoRecuperado = flujo.finalizado ? (flujo.correo ?? undefined) : undefined;

  const { iniciarSesion, iniciarSesionGoogle } = useAutenticacionViewModel({
    // RF-02 CA1: un login válido reemplaza el formulario por el panel aprobado.
    onAutenticado: () => {
      flujo.limpiar();
      router.replace('/panel');
    },
    onRequiereCambioDispositivo: () => router.push('/cambio-dispositivo'),
    // RF-07 CA5: el código sesion_revocada del contrato dirige a la pantalla ya existente.
    onSesionRevocada: () => router.replace('/sesion-revocada'),
  });

  return (
    <LoginScreen
      // RF-01 CA1: habilita «Crear cuenta» con navegación real hacia el registro.
      onCrearCuenta={() => {
        flujo.limpiar();
        router.push('/registro');
      }}
      onIniciarSesion={iniciarSesion}
      onIniciarSesionGoogle={iniciarSesionGoogle}
      onRecuperarContrasena={() => {
        flujo.limpiar();
        router.push('/recuperar-contrasena' as Href);
      }}
      contrasenaActualizada={correoRecuperado !== undefined}
      correoInicial={correoRecuperado}
    />
  );
}
