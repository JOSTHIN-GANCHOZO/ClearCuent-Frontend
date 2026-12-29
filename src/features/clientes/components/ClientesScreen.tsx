import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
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
import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import {
  ETIQUETA_ESTADO_CLIENTE,
  type EstadoCliente,
} from '@/features/clientes/estadoCliente';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { empujarRutaUnica } from '@/shared/navegacion';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { BotonFlotante } from '@/shared/components/ui/BotonFlotante';
import { EstadoVacio, IndicadorSync, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { etiquetaActividad } from '@/shared/actividad';
import { formatearDinero } from '@/shared/dinero';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const FILTROS: { clave: FiltroClientes; etiqueta: string }[] = [
  { clave: 'todos', etiqueta: 'Todos' },
  { clave: 'con_deuda', etiqueta: 'Con deuda' },
  { clave: 'al_dia', etiqueta: 'Al día' },
  { clave: 'en_mora', etiqueta: 'En mora' },
];

function useEstilosClientes() {
  const { tema } = useTema();
  return useMemo(() => crearEstilos(tema), [tema]);
}

function tonoEstado(estado: EstadoCliente, tema: PaletaTema) {
  switch (estado) {
    case 'en_mora':
      return { fondo: tema.errorFondo, texto: tema.error };
    case 'por_vencer':
      return { fondo: tema.advertenciaFondo, texto: tema.advertencia };
    case 'pendiente_configuracion':
      return { fondo: tema.informacionFondo, texto: tema.informacion };
    default:
      return { fondo: tema.exitoFondo, texto: tema.exito };
  }
}

export function ClientesScreen() {
  const { altura } = useBarraInferior();
  const { tema, sombra } = useTema();
  const identidad = useIdentidadPanel();
  const estilos = useEstilosClientes();
  const { busqueda, buscar, cargar, sincronizar, estado, filtro, setFiltro, visibles, resumen } =
    useClientesViewModel();
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const listaRef = useRef<FlatList<ClienteListado>>(null);

  const cambiarBusqueda = (texto: string) => {
    void buscar(texto);
    listaRef.current?.scrollToOffset({ animated: false, offset: 0 });
  };

  const irANuevo = () => empujarRutaUnica(router, '/clientes/nuevo');
  const abrirRecordatorios = () => empujarRutaUnica(router, '/recordatorios' as never);
  const iniciales = identidad?.nombre ? inicialesNombre(identidad.nombre) : 'CC';

  return (
    <SafeAreaView style={estilos.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[estilos.contenido, { paddingBottom: busquedaActiva ? 8 : 0 }]}
      >
        <View style={estilos.superior}>
          {!busquedaActiva ? (
            <View style={estilos.encabezadoFila}>
              <View style={estilos.encabezado}>
                <View style={[estilos.iconoTitulo, { backgroundColor: tema.exitoFondo }]}>
                  <IconoLinea color={tema.primario} nombre="clientes" size={22} />
                </View>
                <View style={estilos.tituloTexto}>
                  <Text accessibilityRole="header" style={estilos.titulo}>
                    Clientes
                  </Text>
                  <Text style={estilos.subtitulo}>Gestiona tus clientes y saldos pendientes</Text>
                </View>
              </View>
              <View style={estilos.accionesSuperiores}>
                <Pressable
                  accessibilityLabel="Abrir recordatorios"
                  accessibilityRole="button"
                  onPress={abrirRecordatorios}
                  style={({ pressed }) => [estilos.botonRedondo, pressed && { opacity: 0.7 }]}
                >
                  <IconoLinea color={tema.primario} nombre="campana" size={19} />
                </Pressable>
                <Pressable
                  accessibilityLabel="Abrir perfil"
                  accessibilityRole="button"
                  onPress={() => empujarRutaUnica(router, '/perfil' as never)}
                  style={({ pressed }) => [estilos.avatarPerfil, pressed && { opacity: 0.75 }]}
                >
                  <Text style={estilos.avatarPerfilTexto}>{iniciales}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={[estilos.buscadorCaja, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}>
            <IconoLinea color={tema.textoSecundario} nombre="buscar" size={18} />
            <TextInput
              accessibilityLabel="Buscar clientes por nombre"
              onBlur={() => setBusquedaActiva(false)}
              onChangeText={cambiarBusqueda}
              onFocus={() => {
                setBusquedaActiva(true);
                listaRef.current?.scrollToOffset({ animated: false, offset: 0 });
              }}
              placeholder="Buscar por nombre o teléfono…"
              placeholderTextColor={tema.textoPlaceholder}
              style={[estilos.buscador, { color: tema.textoPrincipal }]}
              value={busqueda}
            />
          </View>

          {!busquedaActiva && estado.tipo === 'listo' && !estado.online ? (
            <View style={[estilos.aviso, { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion }]}>
              <Text style={[estilos.avisoTitulo, { color: tema.informacion }]}>Sin conexión</Text>
              <Text style={[estilos.avisoTexto, { color: tema.textoPrincipal }]}>
                Puedes buscar y registrar clientes. Para editar uno, conéctate a internet.
              </Text>
            </View>
          ) : null}

          {!busquedaActiva && estado.tipo === 'listo' ? (
            <>
              <View style={estilos.chips}>
                {FILTROS.map(({ clave, etiqueta }) => {
                  const activo = filtro === clave;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: activo }}
                      key={clave}
                      onPress={() => setFiltro(clave)}
                      style={({ pressed }) => [
                        estilos.chip,
                        {
                          backgroundColor: activo ? tema.primario : tema.vidrio,
                          borderColor: activo ? 'transparent' : tema.vidrioBorde,
                        },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        style={[estilos.chipTexto, { color: activo ? '#FFFFFF' : tema.textoPrincipal }]}
                      >
                        {etiqueta}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {estado.sincronizando || estado.errorSync ? (
                <View style={estilos.syncFila}>
                  <IndicadorSync
                    estado={estado.errorSync && !estado.sincronizando ? 'error' : 'sincronizando'}
                    onReintentar={() => void sincronizar()}
                  />
                </View>
              ) : null}

              <TarjetaHero estilo={estilos.resumenTarjeta}>
                <View style={estilos.resumenFila}>
                  <View style={estilos.resumenItem}>
                    <Text style={[estilos.resumenEtiqueta, { color: tema.heroTextoSuave }]}>Total clientes</Text>
                    <Text adjustsFontSizeToFit numberOfLines={1} style={[estilos.resumenValor, { color: tema.heroTexto }]}>
                      {resumen.total}
                    </Text>
                  </View>
                  <View style={[estilos.resumenSeparador, { backgroundColor: tema.heroBorde }]} />
                  <View style={estilos.resumenItem}>
                    <Text style={[estilos.resumenEtiqueta, { color: tema.heroTextoSuave }]}>Con deuda</Text>
                    <Text adjustsFontSizeToFit numberOfLines={1} style={[estilos.resumenValor, { color: tema.heroTexto }]}>
                      {resumen.conDeuda}
                    </Text>
                  </View>
                  <View style={[estilos.resumenSeparador, { backgroundColor: tema.heroBorde }]} />
                  <View style={estilos.resumenItem}>
                    <Text style={[estilos.resumenEtiqueta, { color: tema.heroTextoSuave }]}>Por cobrar</Text>
                    <Text adjustsFontSizeToFit numberOfLines={1} style={[estilos.resumenValor, { color: tema.heroTexto }]}>
                      {formatearDinero(resumen.porCobrar)}
                    </Text>
                  </View>
                </View>
              </TarjetaHero>
            </>
          ) : null}
        </View>

        {estado.tipo === 'cargando' ? (
          <ListaTarjetasEsqueleto cantidad={5} conMargenHorizontal mostrarHero />
        ) : null}
        {estado.tipo === 'error' ? (
          <View style={estilos.centro}>
            <Text style={[estilos.estadoTitulo, { color: tema.textoPrincipal }]}>No pudimos mostrar tus clientes</Text>
            <Pressable
              onPress={() => void cargar()}
              style={({ pressed }) => [
                estilos.boton,
                { backgroundColor: tema.primario, borderColor: tema.menta },
                sombra.media,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={estilos.botonTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}
        {estado.tipo === 'listo' ? (
          <FlatList
            ref={listaRef}
            contentContainerStyle={
              estado.clientes.length === 0
                ? estilos.listaVacia
                : [
                    estilos.lista,
                    { paddingBottom: busquedaActiva ? 16 : Math.max(96, altura + 84) },
                    busquedaActiva && estilos.listaBusqueda,
                  ]
            }
            data={visibles}
            keyboardDismissMode="none"
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl
                onRefresh={() => void sincronizar()}
                refreshing={estado.sincronizando}
                tintColor={tema.primario}
              />
            }
            ListEmptyComponent={
              <EstadoVacio
                descripcion={
                  busqueda
                    ? 'Prueba con otro nombre o teléfono.'
                    : filtro !== 'todos'
                      ? 'Cambia el filtro para ver todos.'
                      : 'Registra tu primer cliente para tener sus datos a mano.'
                }
                icono="clientes"
                onAccion={!busqueda && filtro === 'todos' ? irANuevo : undefined}
                textoAccion="Registrar cliente"
                titulo={
                  busqueda
                    ? 'No encontramos clientes'
                    : filtro !== 'todos'
                      ? 'No hay clientes en este filtro'
                      : 'Aún no tienes clientes'
                }
              />
            }
            renderItem={({ item }) => {
              const conDeuda = item.saldoPendiente > 0;
              // RF-13: el ViewModel entrega la clasificación; el respaldo mantiene
              // la fila usable si un consumidor antiguo no la proporciona.
              const estadoCliente: EstadoCliente =
                item.clasificacion?.estado ?? (conDeuda ? 'pendiente_configuracion' : 'al_dia');
              const etiquetaEstado = ETIQUETA_ESTADO_CLIENTE[estadoCliente];
              const tono = tonoEstado(estadoCliente, tema);
              return (
                <Pressable
                  accessibilityLabel={`Cliente, ${item.nombre}, teléfono ${item.telefono}, ${etiquetaEstado.toLowerCase()}${conDeuda ? `, debe ${formatearDinero(item.saldoPendiente)}` : ', sin deuda'}`}
                  accessibilityRole="button"
                  onPress={() => empujarRutaUnica(router, `/clientes/${item.id}`)}
                  style={({ pressed }) => [
                    estilos.tarjeta,
                    { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
                    pressed && {
                      backgroundColor: tema.superficieSecundaria,
                      transform: [{ scale: 0.99 }],
                    },
                  ]}
                >
                  <View style={[estilos.avatar, { backgroundColor: tema.exitoFondo }]}>
                    <Text style={[estilos.avatarTexto, { color: tema.primario }]}>{inicialesNombre(item.nombre)}</Text>
                  </View>
                  <View style={estilos.datos}>
                    <Text numberOfLines={2} style={[estilos.nombre, { color: tema.textoPrincipal }]}>{item.nombre}</Text>
                    <View style={estilos.telefonoFila}>
                      <IconoLinea color={tema.textoSecundario} nombre="telefono" size={13} />
                      <Text numberOfLines={1} style={[estilos.telefono, { color: tema.textoSecundario }]}>{item.telefono}</Text>
                    </View>
                    <View style={estilos.etiquetasFila}>
                      <View style={[estilos.badge, { backgroundColor: tono.fondo }]}>
                        <Text style={[estilos.badgeTexto, { color: tono.texto }]}>{etiquetaEstado}</Text>
                      </View>
                      {item.estadoSync !== 'sincronizado' ? (
                        <Text
                          style={[
                            estilos.sync,
                            { color: item.estadoSync === 'error' ? tema.error : tema.advertencia },
                          ]}
                        >
                          {item.estadoSync === 'error' ? 'Error de sincronización' : 'Pendiente'}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={estilos.derecha}>
                    <Text
                      numberOfLines={1}
                      style={[
                        estilos.monto,
                        { color: conDeuda ? tema.primarioFuerte : tema.textoSecundario },
                      ]}
                    >
                      {formatearDinero(item.saldoPendiente)}
                    </Text>
                    <Text style={[estilos.actividad, { color: tema.textoSecundario }]}>{etiquetaActividad(item.ultimaActividad)}</Text>
                  </View>
                  <IconoLinea color={tema.textoApagado} nombre="chevron" size={16} />
                </Pressable>
              );
            }}
            style={estilos.listaContenedor}
          />
        ) : null}
      </KeyboardAvoidingView>
      {!busquedaActiva ? (
        <BotonFlotante
          accessibilityLabel="Registrar nuevo cliente"
          estilo={{ bottom: altura + 16 }}
          icono="clientesMas"
          onPress={irANuevo}
        />
      ) : null}
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { flex: 1 },
    superior: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md },
    encabezadoFila: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
    },
    accionesSuperiores: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
    },
    botonRedondo: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.vidrioBorde,
      borderRadius: radios.md,
      borderWidth: 1,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    avatarPerfil: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.pill,
      borderWidth: 2,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    avatarPerfilTexto: { color: tema.primario, fontSize: 12, fontWeight: '800' },
    encabezado: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: espaciado.md },
    iconoTitulo: {
      alignItems: 'center',
      borderRadius: radios.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    tituloTexto: { flex: 1 },
    titulo: { color: tema.textoPrincipal, ...tipografia.tituloGrande, fontWeight: '800', letterSpacing: -0.6 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    buscadorCaja: {
      alignItems: 'center',
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      minHeight: 52,
      paddingHorizontal: 14,
    },
    buscador: { flex: 1, ...tipografia.cuerpoGrande, paddingVertical: 12 },
    chips: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'nowrap',
      gap: espaciado.sm,
      marginTop: 14,
      width: '100%',
    },
    chip: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 38,
      minWidth: 0,
      paddingHorizontal: 4,
    },
    chipTexto: { ...tipografia.cuerpo, fontSize: 12, fontWeight: '700' },
    resumenFila: { alignItems: 'stretch', flexDirection: 'row', gap: 9 },
    resumenTarjeta: {
      marginBottom: 4,
      marginTop: 14,
      padding: espaciado.lg,
    },
    resumenItem: { flex: 1, justifyContent: 'center', minWidth: 0 },
    resumenSeparador: { alignSelf: 'stretch', marginVertical: 2, width: 1 },
    resumenEtiqueta: { fontSize: 10, fontWeight: '600' },
    resumenValor: { fontSize: 16, fontWeight: '800', marginTop: 4 },
    aviso: { borderRadius: radios.md, borderLeftWidth: 4, marginTop: 14, padding: 12 },
    avisoTitulo: { ...tipografia.cuerpo, fontWeight: '700' },
    avisoTexto: { ...tipografia.apoyo, marginTop: 3 },
    syncFila: { marginTop: espaciado.md },
    centro: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: espaciado.xxl },
    estadoTitulo: { ...tipografia.subtitulo, fontWeight: '700', marginTop: 10, textAlign: 'center' },
    boton: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      marginTop: 18,
      minHeight: 52,
      paddingHorizontal: espaciado.xxl,
    },
    botonTexto: { color: '#FFFFFF', ...tipografia.cuerpo, fontWeight: '700' },
    lista: {
      gap: espaciado.sm,
      paddingBottom: 96,
      paddingHorizontal: espaciado.xl,
      paddingTop: 14,
    },
    listaVacia: { flexGrow: 1 },
    listaBusqueda: { paddingBottom: 16, paddingTop: 10 },
    listaContenedor: { flex: 1 },
    tarjeta: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      padding: 12,
    },
    avatar: {
      alignItems: 'center',
      borderRadius: 999,
      height: 42,
      justifyContent: 'center',
      width: 42,
    },
    avatarTexto: { fontSize: 14, fontWeight: '800' },
    datos: { flex: 1 },
    nombre: { ...tipografia.cuerpoGrande, fontWeight: '800' },
    telefonoFila: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 2 },
    telefono: { flex: 1, ...tipografia.cuerpo },
    etiquetasFila: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
    badge: { borderRadius: radios.pill, paddingHorizontal: 8, paddingVertical: 1.5 },
    badgeTexto: { fontSize: 11, fontWeight: '700' },
    sync: { fontSize: 11, fontWeight: '600' },
    derecha: { alignItems: 'flex-end', flexShrink: 0, maxWidth: 124 },
    monto: { ...tipografia.cuerpo, fontWeight: '800' },
    actividad: { fontSize: 11, marginTop: 3, textAlign: 'right' },
  });
}
