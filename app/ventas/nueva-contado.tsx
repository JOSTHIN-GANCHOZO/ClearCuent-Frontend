import { useLocalSearchParams } from 'expo-router';

import { VentaContadoScreen } from '@/features/ventas/components/VentaContadoScreen';

export default function NuevaVentaContadoRoute() {
  // H-1: cliente preseleccionado al volver desde la creación de cliente.
  const { clienteId } = useLocalSearchParams<{ clienteId?: string }>();
  return <VentaContadoScreen clienteInicial={clienteId} />;
}
