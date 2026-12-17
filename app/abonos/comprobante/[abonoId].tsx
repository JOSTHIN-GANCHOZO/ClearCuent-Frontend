import { useLocalSearchParams } from 'expo-router';

import { ComprobanteAbonoScreen } from '@/features/abonos/components/ComprobanteAbonoScreen';

export default function ComprobanteAbonoRuta() {
  const { abonoId } = useLocalSearchParams<{ abonoId: string }>();
  return <ComprobanteAbonoScreen abonoId={String(abonoId ?? '')} />;
}
