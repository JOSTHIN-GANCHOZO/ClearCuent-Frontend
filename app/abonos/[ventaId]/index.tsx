import { useLocalSearchParams } from 'expo-router';
import { AbonoScreen } from '@/features/abonos/components/AbonoScreen';
export default function AbonoRoute(){const {ventaId}=useLocalSearchParams<{ventaId:string}>();return <AbonoScreen ventaId={ventaId}/>;}
