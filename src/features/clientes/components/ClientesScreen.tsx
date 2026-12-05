import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useClientesViewModel } from '@/features/clientes/hooks/useClientesViewModel';
import type { ClienteLocal } from '@/db/clientes.repository';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { colores } from '@/shared/theme/colores';

export function ClientesScreen() {
  const { altura } = useBarraInferior();
  const { busqueda, buscar, cargar, sincronizar, estado } = useClientesViewModel();
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const listaRef = useRef<FlatList<ClienteLocal>>(null);

  const cambiarBusqueda = (texto: string) => {
    void buscar(texto);
    listaRef.current?.scrollToOffset({ animated: false, offset: 0 });
  };

  return (
    <SafeAreaView style={styles.segura}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.contenido, { paddingBottom: busquedaActiva ? 8 : altura + 20 }]}>
        {!busquedaActiva ? <View style={styles.encabezado}>
          <View style={styles.tituloGrupo}><View style={styles.riel} /><View style={styles.tituloTexto}><Text accessibilityRole="header" style={styles.titulo}>Clientes</Text><Text style={styles.subtitulo}>Tus contactos de negocio</Text></View></View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/clientes/nuevo')} style={styles.nuevo}><IconoLinea color={colores.primario} nombre="mas" size={18} /><Text style={styles.nuevoTexto}>Nuevo cliente</Text></Pressable>
        </View> : null}
        <TextInput accessibilityLabel="Buscar clientes por nombre" onBlur={() => setBusquedaActiva(false)} onChangeText={cambiarBusqueda} onFocus={() => { setBusquedaActiva(true); listaRef.current?.scrollToOffset({ animated: false, offset: 0 }); }} placeholder="Buscar por nombre" placeholderTextColor={colores.textoApagado} style={styles.buscador} value={busqueda} />
        {!busquedaActiva && estado.tipo === 'listo' && estado.online && !estado.sincronizando && estado.errorSync && !estado.actualizacionIncompleta ? <View style={styles.avisoError}><Text style={styles.avisoErrorTitulo}>No pudimos sincronizar</Text><Text style={styles.avisoTexto}>Tus cambios siguen guardados en este teléfono. Revisa tu conexión e inténtalo de nuevo.</Text><Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.reintentar}><Text style={styles.reintentarTexto}>Reintentar sincronización</Text></Pressable></View> : null}
        {!busquedaActiva && estado.tipo === 'listo' && estado.online && !estado.sincronizando && !estado.errorSync && estado.actualizacionIncompleta ? <View style={styles.aviso}><Text style={styles.avisoTitulo}>Cambios enviados</Text><Text style={styles.avisoTexto}>El cliente se sincronizó, pero no pudimos actualizar otros cambios del servidor. Puedes volver a intentarlo.</Text><Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.reintentar}><Text style={styles.reintentarTexto}>Actualizar ahora</Text></Pressable></View> : null}
        {!busquedaActiva && estado.tipo === 'listo' && estado.online && (estado.sincronizando || (!estado.errorSync && !estado.actualizacionIncompleta)) ? <View style={styles.syncFila}>{estado.sincronizando ? <ActivityIndicator color={colores.primario} size="small" /> : null}<Text style={styles.syncEstado}>{estado.sincronizando ? 'Sincronizando cambios…' : 'Cambios sincronizados'}</Text>{!estado.sincronizando ? <Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.syncBoton}><Text style={styles.syncBotonTexto}>Sincronizar ahora</Text></Pressable> : null}</View> : null}
        {!busquedaActiva && estado.tipo === 'listo' && !estado.online ? <View style={styles.aviso}><Text style={styles.avisoTitulo}>Sin conexión</Text><Text style={styles.avisoTexto}>Puedes buscar y registrar clientes. Para editar uno, conéctate a internet.</Text></View> : null}
        {estado.tipo === 'cargando' ? <View style={styles.centro}><ActivityIndicator color={colores.primario} /><Text style={styles.estadoTitulo}>Cargando clientes</Text></View> : null}
        {estado.tipo === 'error' ? <View style={styles.centro}><Text style={styles.estadoTitulo}>No pudimos mostrar tus clientes</Text><Pressable onPress={() => void cargar()} style={styles.boton}><Text style={styles.botonTexto}>Reintentar</Text></Pressable></View> : null}
        {estado.tipo === 'listo' ? (
          <FlatList
            ref={listaRef}
            contentContainerStyle={estado.clientes.length === 0 ? styles.listaVacia : [styles.lista, busquedaActiva && styles.listaBusqueda]}
            data={estado.clientes}
            keyboardDismissMode="none"
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.id}
            ListEmptyComponent={<View style={styles.centro}><Text style={styles.estadoTitulo}>{busqueda ? 'No encontramos clientes' : 'Aún no tienes clientes'}</Text><Text style={styles.estadoTexto}>{busqueda ? 'Prueba con otro nombre.' : 'Registra tu primer cliente para tener sus datos a mano.'}</Text>{!busqueda ? <Pressable onPress={() => router.push('/clientes/nuevo')} style={styles.boton}><Text style={styles.botonTexto}>Registrar cliente</Text></Pressable> : null}</View>}
            renderItem={({ item }) => <Pressable accessibilityLabel={`Cliente, ${item.nombre}, teléfono ${item.telefono}`} accessibilityRole="button" onPress={() => router.push(`/clientes/${item.id}`)} style={styles.fila}><View style={styles.rielFila} /><View style={styles.datos}><Text style={styles.nombre}>{item.nombre}</Text><Text style={styles.telefono}>{item.telefono}</Text><Text style={[styles.sync, item.estadoSync === 'error' ? styles.syncError : item.estadoSync === 'pendiente' ? styles.syncPendiente : styles.syncExito]}>{item.estadoSync === 'error' ? 'Error de sincronización' : item.estadoSync === 'pendiente' ? 'Pendiente' : 'Sincronizado'}</Text></View><IconoLinea color={colores.textoSecundario} nombre="chevron" /></Pressable>}
            style={styles.listaContenedor}
          />
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 }, contenido: { flex: 1, paddingHorizontal: 22, paddingTop: 18 }, encabezado: { alignItems: 'stretch', marginBottom: 20 }, tituloGrupo: { alignItems: 'center', flexDirection: 'row' }, tituloTexto: { flex: 1 }, riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 44, marginRight: 12, width: 5 }, titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' }, subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 }, nuevo: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colores.fondoSuave, borderRadius: 14, flexDirection: 'row', gap: 7, marginTop: 14, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 }, nuevoTexto: { color: colores.primario, fontSize: 14, fontWeight: '700' }, buscador: { backgroundColor: colores.superficie, borderColor: colores.borde, borderRadius: 14, borderWidth: 1, color: colores.textoPrincipal, fontSize: 16, minHeight: 52, paddingHorizontal: 16 }, aviso: { backgroundColor: colores.informacionFondo, borderLeftColor: colores.informacion, borderLeftWidth: 4, borderRadius: 12, marginTop: 14, padding: 12 }, avisoTitulo: { color: colores.informacion, fontWeight: '700' }, avisoTexto: { color: colores.textoPrincipal, marginTop: 3 }, centro: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 }, estadoTitulo: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginTop: 10, textAlign: 'center' }, estadoTexto: { color: colores.textoSecundario, fontSize: 15, marginTop: 8, textAlign: 'center' }, boton: { backgroundColor: colores.primario, borderRadius: 14, marginTop: 18, minHeight: 52, justifyContent: 'center', paddingHorizontal: 24 }, botonTexto: { color: colores.superficie, fontWeight: '700' }, lista: { backgroundColor: colores.superficie, borderColor: colores.borde, borderRadius: 18, borderWidth: 1, marginTop: 16, overflow: 'hidden' }, listaVacia: { flexGrow: 1 }, fila: { alignItems: 'center', borderBottomColor: colores.borde, borderBottomWidth: 1, flexDirection: 'row', minHeight: 82, paddingRight: 14 }, rielFila: { alignSelf: 'stretch', backgroundColor: colores.esmeralda, width: 4 }, datos: { flex: 1, padding: 14 }, nombre: { color: colores.textoPrincipal, fontSize: 17, fontWeight: '700' }, telefono: { color: colores.textoSecundario, fontSize: 15, marginTop: 3 }, sync: { fontSize: 13, fontWeight: '600', marginTop: 5 }, syncPendiente: { color: colores.advertencia }, syncError: { color: colores.error }, syncExito: { color: colores.exito },
  syncFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 12 }, syncEstado: { color: colores.textoSecundario, flex: 1, fontSize: 13 }, syncBoton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 }, syncBotonTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  listaContenedor: { flex: 1 }, listaBusqueda: { paddingBottom: 16 },
  avisoError: { backgroundColor: colores.errorFondo, borderLeftColor: colores.error, borderLeftWidth: 4, borderRadius: 12, marginTop: 14, padding: 12 }, avisoErrorTitulo: { color: colores.error, fontWeight: '700' }, reintentar: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 8, minHeight: 44 }, reintentarTexto: { color: colores.error, fontWeight: '700' },
});
