import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  useClientesViewModel,
  type ClienteListado,
  type FiltroClientes,
} from '@/features/clientes/hooks/useClientesViewModel';
import {
  ETIQUETA_ESTADO_CLIENTE,
  type EstadoCliente,
} from '@/features/clientes/estadoCliente';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { etiquetaActividad } from '@/shared/actividad';
import { formatearDinero } from '@/shared/dinero';
import { inicialesNombre } from '@/shared/iniciales';
import { colores } from '@/shared/theme/colores';

const FILTROS: { clave: FiltroClientes; etiqueta: string }[] = [
  { clave: 'todos', etiqueta: 'Todos' },
  { clave: 'con_deuda', etiqueta: 'Con deuda' },
  { clave: 'al_dia', etiqueta: 'Al día' },
  { clave: 'en_mora', etiqueta: 'En mora' },
];

export function ClientesScreen() {
  const { altura } = useBarraInferior();
  const { busqueda, buscar, cargar, sincronizar, estado, filtro, setFiltro, visibles, resumen } =
    useClientesViewModel();
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const listaRef = useRef<FlatList<ClienteListado>>(null);

  const cambiarBusqueda = (texto: string) => {
    void buscar(texto);
    listaRef.current?.scrollToOffset({ animated: false, offset: 0 });
  };

  const irANuevo = () => router.push('/clientes/nuevo');

  return (
    <SafeAreaView style={styles.segura}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.contenido, { paddingBottom: busquedaActiva ? 8 : 0 }]}
      >
        <View style={styles.superior}>
          {!busquedaActiva ? (
            <View style={styles.encabezado}>
              <View style={styles.riel} />
              <View style={styles.tituloTexto}>
                <Text accessibilityRole="header" style={styles.titulo}>Clientes</Text>
                <Text style={styles.subtitulo}>Gestiona tus clientes y saldos pendientes</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={irANuevo} style={styles.nuevo}>
                <IconoLinea color={colores.superficie} nombre="mas" size={16} />
                <Text style={styles.nuevoTexto}>Nuevo cliente</Text>
              </Pressable>
            </View>
          ) : null}

          {!busquedaActiva && estado.tipo === 'listo' && estado.online && !estado.sincronizando && !estado.errorSync && estado.actualizacionIncompleta ? (
            <View
              accessibilityLabel="Cambios enviados. No pudimos actualizar otros cambios del servidor."
              style={styles.cambiosFila}
            >
              <View style={styles.punto} />
              <Text style={styles.cambiosTexto}>Cambios enviados</Text>
              <Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.cambiosBoton}>
                <Text style={styles.cambiosBotonTexto}>Actualizar ahora</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.buscadorCaja}>
            <IconoLinea color={colores.textoSecundario} nombre="buscar" size={18} />
            <TextInput
              accessibilityLabel="Buscar clientes por nombre"
              onBlur={() => setBusquedaActiva(false)}
              onChangeText={cambiarBusqueda}
              onFocus={() => {
                setBusquedaActiva(true);
                listaRef.current?.scrollToOffset({ animated: false, offset: 0 });
              }}
              placeholder="Buscar por nombre o teléfono…"
              placeholderTextColor={colores.textoApagado}
              style={styles.buscador}
              value={busqueda}
            />
          </View>

          {!busquedaActiva && estado.tipo === 'listo' && estado.online && !estado.sincronizando && estado.errorSync && !estado.actualizacionIncompleta ? (
            <View style={styles.avisoError}>
              <Text style={styles.avisoErrorTitulo}>No pudimos sincronizar</Text>
              <Text style={styles.avisoTexto}>Tus cambios siguen guardados en este teléfono. Revisa tu conexión e inténtalo de nuevo.</Text>
              <Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.reintentar}>
                <Text style={styles.reintentarTexto}>Reintentar sincronización</Text>
              </Pressable>
            </View>
          ) : null}

          {!busquedaActiva && estado.tipo === 'listo' && estado.online && (estado.sincronizando || (!estado.errorSync && !estado.actualizacionIncompleta)) ? (
            <View style={styles.syncFila}>
              {estado.sincronizando ? <ActivityIndicator color={colores.primario} size="small" /> : null}
              <Text style={styles.syncEstado}>{estado.sincronizando ? 'Sincronizando cambios…' : 'Cambios sincronizados'}</Text>
              {!estado.sincronizando ? (
                <Pressable accessibilityRole="button" onPress={() => void sincronizar()} style={styles.syncBoton}>
                  <Text style={styles.syncBotonTexto}>Sincronizar ahora</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {!busquedaActiva && estado.tipo === 'listo' && !estado.online ? (
            <View style={styles.aviso}>
              <Text style={styles.avisoTitulo}>Sin conexión</Text>
              <Text style={styles.avisoTexto}>Puedes buscar y registrar clientes. Para editar uno, conéctate a internet.</Text>
            </View>
          ) : null}

          {!busquedaActiva && estado.tipo === 'listo' ? (
            <>
              <View style={styles.chips}>
                {FILTROS.map(({ clave, etiqueta }) => {
                  const activo = filtro === clave;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: activo }}
                      key={clave}
                      onPress={() => setFiltro(clave)}
                      style={[styles.chip, activo && styles.chipActivo]}
                    >
                      <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>{etiqueta}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.resumenFila}>
                <View style={styles.resumenTarjeta}>
                  <Text style={styles.resumenEtiqueta}>Total clientes</Text>
                  <Text adjustsFontSizeToFit numberOfLines={1} style={styles.resumenValor}>{resumen.total}</Text>
                </View>
                <View style={styles.resumenTarjeta}>
                  <Text style={styles.resumenEtiqueta}>Con deuda</Text>
                  <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.resumenValor, styles.resumenDeuda]}>{resumen.conDeuda}</Text>
                </View>
                <View style={styles.resumenTarjeta}>
                  <Text style={styles.resumenEtiqueta}>Por cobrar</Text>
                  <Text adjustsFontSizeToFit numberOfLines={1} style={styles.resumenValor}>
                    {formatearDinero(resumen.porCobrar)}
                  </Text>
                </View>
              </View>
            </>
          ) : null}
        </View>

        {estado.tipo === 'cargando' ? (
          <View style={styles.centro}>
            <ActivityIndicator color={colores.primario} />
            <Text style={styles.estadoTitulo}>Cargando clientes</Text>
          </View>
        ) : null}
        {estado.tipo === 'error' ? (
          <View style={styles.centro}>
            <Text style={styles.estadoTitulo}>No pudimos mostrar tus clientes</Text>
            <Pressable onPress={() => void cargar()} style={styles.boton}>
              <Text style={styles.botonTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}
        {estado.tipo === 'listo' ? (
          <FlatList
            ref={listaRef}
            contentContainerStyle={
              estado.clientes.length === 0
                ? styles.listaVacia
                : [
                    styles.lista,
                    { paddingBottom: busquedaActiva ? 16 : altura + 24 },
                    busquedaActiva && styles.listaBusqueda,
                  ]
            }
            data={visibles}
            keyboardDismissMode="none"
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              <View style={styles.centro}>
                <Text style={styles.estadoTitulo}>
                  {busqueda ? 'No encontramos clientes' : filtro !== 'todos' ? 'No hay clientes en este filtro' : 'Aún no tienes clientes'}
                </Text>
                <Text style={styles.estadoTexto}>
                  {busqueda ? 'Prueba con otro nombre o teléfono.' : filtro !== 'todos' ? 'Cambia el filtro para ver todos.' : 'Registra tu primer cliente para tener sus datos a mano.'}
                </Text>
                {!busqueda && filtro === 'todos' ? (
                  <Pressable onPress={irANuevo} style={styles.boton}>
                    <Text style={styles.botonTexto}>Registrar cliente</Text>
                  </Pressable>
                ) : null}
              </View>
            }
            renderItem={({ item }) => {
              const conDeuda = item.saldoPendiente > 0;
              // RF-13: el ViewModel entrega la clasificación; el respaldo mantiene
              // la fila usable si un consumidor antiguo no la proporciona.
              const estadoCliente: EstadoCliente =
                item.clasificacion?.estado ?? (conDeuda ? 'pendiente_configuracion' : 'al_dia');
              const etiquetaEstado = ETIQUETA_ESTADO_CLIENTE[estadoCliente];
              const estiloEstado = estilosEstado(estadoCliente);
              return (
                <Pressable
                  accessibilityLabel={`Cliente, ${item.nombre}, teléfono ${item.telefono}, ${etiquetaEstado.toLowerCase()}${conDeuda ? `, debe ${formatearDinero(item.saldoPendiente)}` : ', sin deuda'}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/clientes/${item.id}`)}
                  style={({ pressed }) => [styles.tarjeta, pressed && styles.tarjetaPresionada]}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarTexto}>{inicialesNombre(item.nombre)}</Text>
                  </View>
                  <View style={styles.datos}>
                    <Text numberOfLines={1} style={styles.nombre}>{item.nombre}</Text>
                    <View style={styles.telefonoFila}>
                      <IconoLinea color={colores.textoSecundario} nombre="telefono" size={13} />
                      <Text numberOfLines={1} style={styles.telefono}>{item.telefono}</Text>
                    </View>
                    <View style={styles.etiquetasFila}>
                      <View style={[styles.badge, estiloEstado.caja]}>
                        <Text style={[styles.badgeTexto, estiloEstado.texto]}>{etiquetaEstado}</Text>
                      </View>
                      {item.estadoSync !== 'sincronizado' ? (
                        <Text style={[styles.sync, item.estadoSync === 'error' ? styles.syncError : styles.syncPendiente]}>
                          {item.estadoSync === 'error' ? 'Error de sincronización' : 'Pendiente'}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.derecha}>
                    <Text numberOfLines={1} style={[styles.monto, conDeuda && styles.montoDeuda]}>
                      {formatearDinero(item.saldoPendiente)}
                    </Text>
                    <Text style={styles.actividad}>{etiquetaActividad(item.ultimaActividad)}</Text>
                  </View>
                  <IconoLinea color={colores.textoApagado} nombre="chevron" size={16} />
                </Pressable>
              );
            }}
            style={styles.listaContenedor}
          />
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// RF-13 CA1: colores semánticos por estado; «Por confirmar» usa el informativo,
// distinto de éxito/advertencia/error.
function estilosEstado(estado: EstadoCliente): { caja: object; texto: object } {
  switch (estado) {
    case 'en_mora':
      return { caja: styles.badgeMora, texto: styles.badgeTextoMora };
    case 'por_vencer':
      return { caja: styles.badgePorVencer, texto: styles.badgeTextoPorVencer };
    case 'pendiente_configuracion':
      return { caja: styles.badgeInformativo, texto: styles.badgeTextoInformativo };
    default:
      return { caja: styles.badgeAlDia, texto: styles.badgeTextoAlDia };
  }
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { flex: 1 },
  superior: { paddingHorizontal: 22, paddingTop: 12 },
  encabezado: { alignItems: 'center', flexDirection: 'row', marginBottom: 12 },
  riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 44, marginRight: 10, width: 5 },
  tituloTexto: { flex: 1 },
  titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  nuevo: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginLeft: 8,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  nuevoTexto: { color: colores.superficie, fontSize: 13, fontWeight: '700' },
  buscadorCaja: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  buscador: { color: colores.textoPrincipal, flex: 1, fontSize: 16, paddingVertical: 12 },
  chips: { flexDirection: 'row', gap: 8, marginTop: 14 },
  chip: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
  },
  chipActivo: { backgroundColor: colores.primario },
  chipTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  chipTextoActivo: { color: colores.superficie },
  resumenFila: { flexDirection: 'row', gap: 8, marginBottom: 4, marginTop: 14 },
  resumenTarjeta: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 14,
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  resumenEtiqueta: { color: colores.textoSecundario, fontSize: 11, fontWeight: '600' },
  resumenValor: { color: colores.verdeProfundo, fontSize: 19, fontWeight: '800', marginTop: 4 },
  resumenDeuda: { color: colores.error },
  cambiosFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 12, paddingVertical: 2 },
  punto: { backgroundColor: colores.advertencia, borderRadius: 999, height: 8, width: 8 },
  cambiosTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 13, fontWeight: '600' },
  cambiosBoton: { justifyContent: 'center', minHeight: 32, paddingHorizontal: 4 },
  cambiosBotonTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  aviso: { backgroundColor: colores.informacionFondo, borderLeftColor: colores.informacion, borderLeftWidth: 4, borderRadius: 12, marginTop: 14, padding: 12 },
  avisoTitulo: { color: colores.informacion, fontWeight: '700' },
  avisoTexto: { color: colores.textoPrincipal, marginTop: 3 },
  avisoError: { backgroundColor: colores.errorFondo, borderLeftColor: colores.error, borderLeftWidth: 4, borderRadius: 12, marginTop: 14, padding: 12 },
  avisoErrorTitulo: { color: colores.error, fontWeight: '700' },
  reintentar: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 8, minHeight: 44 },
  reintentarTexto: { color: colores.error, fontWeight: '700' },
  syncFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 12 },
  syncEstado: { color: colores.textoSecundario, flex: 1, fontSize: 13 },
  syncBoton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
  syncBotonTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  centro: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  estadoTitulo: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginTop: 10, textAlign: 'center' },
  estadoTexto: { color: colores.textoSecundario, fontSize: 15, marginTop: 8, textAlign: 'center' },
  boton: { backgroundColor: colores.primario, borderRadius: 14, justifyContent: 'center', marginTop: 18, minHeight: 52, paddingHorizontal: 24 },
  botonTexto: { color: colores.superficie, fontWeight: '700' },
  lista: { gap: 8, paddingBottom: 8, paddingHorizontal: 22, paddingTop: 14 },
  listaVacia: { flexGrow: 1 },
  listaBusqueda: { paddingBottom: 16, paddingTop: 10 },
  listaContenedor: { flex: 1 },
  tarjeta: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderLeftColor: colores.esmeralda,
    borderLeftWidth: 4,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  tarjetaPresionada: { backgroundColor: colores.superficieSecundaria },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  avatarTexto: { color: colores.primario, fontSize: 15, fontWeight: '800' },
  datos: { flex: 1 },
  nombre: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '800' },
  telefonoFila: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 2 },
  telefono: { color: colores.textoSecundario, flex: 1, fontSize: 13 },
  etiquetasFila: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeAlDia: { backgroundColor: colores.exitoFondo },
  badgeMora: { backgroundColor: colores.errorFondo },
  badgePorVencer: { backgroundColor: colores.advertenciaFondo },
  badgeInformativo: { backgroundColor: colores.informacionFondo },
  badgeTexto: { fontSize: 11, fontWeight: '700' },
  badgeTextoAlDia: { color: colores.exito },
  badgeTextoMora: { color: colores.error },
  badgeTextoPorVencer: { color: colores.advertencia },
  badgeTextoInformativo: { color: colores.informacion },
  sync: { fontSize: 11, fontWeight: '600' },
  syncPendiente: { color: colores.advertencia },
  syncExito: { color: colores.exito },
  syncError: { color: colores.error },
  derecha: { alignItems: 'flex-end', maxWidth: 96 },
  monto: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '800' },
  montoDeuda: { color: colores.verdeProfundo },
  actividad: { color: colores.textoSecundario, fontSize: 11, marginTop: 3, textAlign: 'right' },
});
