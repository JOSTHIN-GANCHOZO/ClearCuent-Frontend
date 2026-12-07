import { useLocalSearchParams } from 'expo-router';

import { ComprobanteVentaScreen } from '@/features/ventas/components/ComprobanteVentaScreen';

export default function ComprobanteVentaRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ComprobanteVentaScreen ventaId={id} />;
}
