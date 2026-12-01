import { RecuperacionPerfilScreen } from '@/features/cuenta/components/RecuperacionPerfilScreen';
import { useSalidaDeterminista } from '@/shared/hooks/useSalidaDeterminista';

export default function RecuperarPerfilRoute() {
  const volverAlPerfil = useSalidaDeterminista('/perfil');
  return (
    <RecuperacionPerfilScreen
      onExito={volverAlPerfil}
      onPerfilValido={volverAlPerfil}
      onVolver={volverAlPerfil}
    />
  );
}
