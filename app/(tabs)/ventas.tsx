import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colores } from '@/shared/theme/colores';

export default function VentasRoute() {
  return <SafeAreaView style={styles.segura}><View style={styles.contenido}><Text accessibilityRole="header" style={styles.titulo}>Ventas</Text><Text style={styles.texto}>Registra una venta a crédito incluso sin conexión.</Text><Pressable accessibilityRole="button" onPress={() => router.push('/ventas/nueva' as never)} style={styles.boton}><Text style={styles.botonTexto}>Nueva venta a crédito</Text></Pressable></View></SafeAreaView>;
}
const styles = StyleSheet.create({ segura: { backgroundColor: colores.fondo, flex: 1 }, contenido: { padding: 22 }, titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' }, texto: { color: colores.textoSecundario, marginTop: 8 }, boton: { backgroundColor: colores.primario, borderRadius: 14, marginTop: 22, minHeight: 52, justifyContent: 'center', paddingHorizontal: 18 }, botonTexto: { color: colores.superficie, fontWeight: '700', textAlign: 'center' } });
