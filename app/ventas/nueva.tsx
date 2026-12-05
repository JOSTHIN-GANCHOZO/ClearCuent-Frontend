import { useLocalSearchParams } from 'expo-router';
import { VentaCreditoScreen } from '@/features/ventas/components/VentaCreditoScreen';

export default function NuevaVentaRoute() {
  const { clienteId } = useLocalSearchParams<{ clienteId?: string }>();
  return <VentaCreditoScreen clienteInicial={clienteId} />;
}
