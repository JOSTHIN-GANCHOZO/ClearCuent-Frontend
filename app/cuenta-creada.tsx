import { useRouter } from 'expo-router';

import { CuentaCreadaScreen } from '@/features/cuenta/components/CuentaCreadaScreen';

export default function CuentaCreadaRoute() {
  const router = useRouter();

  return <CuentaCreadaScreen onIrPanel={() => router.replace('/panel')} />;
}
