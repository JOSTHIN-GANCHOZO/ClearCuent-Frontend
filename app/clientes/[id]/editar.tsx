import { useLocalSearchParams } from 'expo-router';

import { ClienteFormularioScreen } from '@/features/clientes/components/ClienteFormularioScreen';

export default function EditarClienteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ClienteFormularioScreen clienteId={id} modo="editar" />;
}
