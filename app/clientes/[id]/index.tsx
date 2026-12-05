import { useLocalSearchParams } from 'expo-router';

import { ClienteDetalleScreen } from '@/features/clientes/components/ClienteDetalleScreen';

export default function ClienteDetalleRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ClienteDetalleScreen id={id} />;
}
