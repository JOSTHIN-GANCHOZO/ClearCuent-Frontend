import { useLocalSearchParams } from 'expo-router';
import { RegistrarAbonoScreen } from '@/features/abonos/components/RegistrarAbonoScreen';
export default function RegistrarAbonoRoute(){const {ventaId}=useLocalSearchParams<{ventaId:string}>();return <RegistrarAbonoScreen ventaId={ventaId}/>;}
