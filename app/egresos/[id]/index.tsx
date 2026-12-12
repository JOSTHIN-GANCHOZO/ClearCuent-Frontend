import { useLocalSearchParams } from 'expo-router';

import { EgresoDetalleScreen } from '@/features/egresos/components/EgresoDetalleScreen';

export default function EgresoDetalleRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EgresoDetalleScreen id={id} />;
}
