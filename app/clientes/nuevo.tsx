import { ClienteFormularioScreen } from '@/features/clientes/components/ClienteFormularioScreen';
import { useLocalSearchParams } from 'expo-router';

export default function NuevoClienteRoute() {
  const { volverAVenta } = useLocalSearchParams<{ volverAVenta?: string }>();
  return <ClienteFormularioScreen modo="crear" volverAVenta={volverAVenta === '1'} />;
}
