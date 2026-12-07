import { useLocalSearchParams } from 'expo-router';

import { VentaDetalleScreen } from '@/features/ventas/components/VentaDetalleScreen';

export default function VentaDetalleRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <VentaDetalleScreen ventaId={id} />;
}
