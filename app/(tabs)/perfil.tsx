import { type Href, useRouter } from 'expo-router';

import { PerfilScreen } from '@/features/cuenta/components/PerfilScreen';

export default function PerfilRoute() {
  const router = useRouter();
  return <PerfilScreen onRecuperar={() => router.push('/recuperar-perfil' as Href)} />;
}
