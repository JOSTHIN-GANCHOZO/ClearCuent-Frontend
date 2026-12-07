import { ClienteFormularioScreen } from '@/features/clientes/components/ClienteFormularioScreen';
import { useLocalSearchParams } from 'expo-router';

export default function NuevoClienteRoute() {
  const { volverAVenta, ventaModalidad } = useLocalSearchParams<{
    volverAVenta?: string;
    ventaModalidad?: string;
  }>();
  return (
    <ClienteFormularioScreen
      modo="crear"
      ventaModalidad={ventaModalidad === 'contado' ? 'contado' : 'credito'}
      volverAVenta={volverAVenta === '1'}
    />
  );
}
