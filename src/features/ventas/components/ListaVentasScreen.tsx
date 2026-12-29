import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ESTADOS_VENTA } from '@/features/ventas/estadoVenta';
import { HojaFiltrosVenta } from '@/features/ventas/components/HojaFiltrosVenta';
import { TarjetaBordeRotatorio } from '@/features/ventas/components/TarjetaBordeRotatorio';
import {
  FILTROS_DETALLADOS_INICIALES,
  FILTROS_VENTAS,
  useListaVentasViewModel,
} from '@/features/ventas/hooks/useListaVentasViewModel';
import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import { formatearDinero } from '@/shared/dinero';
import { empujarRutaUnica } from '@/shared/navegacion';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { BotonFlotante } from '@/shared/components/ui/BotonFlotante';
import { EstadoVacio, IndicadorSync, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const ESTADOS = ESTADOS_VENTA;

const fechaVisible = (fecha: string): string => {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

function useEstilosVentas() {
  const { tema } = useTema();
  return useMemo(() => crearEstilos(tema), [tema]);
}

export function ListaVentasScreen() {
  const vm = useListaVentasViewModel();
  const { altura } = useBarraInferior();
  const { tema, sombra } = useTema();
  const insets = useSafeAreaInsets();
  const identidad = useIdentidadPanel();
  const estilos = useEstilosVentas();
  const [mostrarModalNueva, setMostrarModalNueva] = useState(false);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const listaRef = useRef<ScrollViewInstance>(null);
  const iniciales = identidad?.nombre ? inicialesNombre(identidad.nombre) : 'CC';
  const abrirRecordatorios = () => empujarRutaUnica(router, '/recordatorios' as never);

  const cambiarBusqueda = (texto: string) => {
    vm.setBusqueda(texto);
    listaRef.current?.scrollTo({ animated: false, y: 0 });
  };

  const activarBusqueda = () => {
    setBusquedaActiva(true);
    setMostrarModalNueva(false);
    listaRef.current?.scrollTo({ animated: false, y: 0 });
  };

  const irANueva = (ruta: '/ventas/nueva' | '/ventas/nueva-contado') => {
    setMostrarModalNueva(false);
    empujarRutaUnica(router, ruta as never);
  };

  return (
    <SafeAreaView style={estilos.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[estilos.pantalla, { paddingBottom: busquedaActiva ? 8 : 0 }]}
      >
      {!busquedaActiva ? (
      <View style={estilos.cabecera}>
        <View style={estilos.encabezadoFila}>
          <View style={estilos.tituloGrupo}>
            <View style={[estilos.iconoTitulo, { backgroundColor: tema.exitoFondo }]}>
              <IconoLinea color={tema.primario} nombre="venta" size={22} />
            </View>
            <View style={estilos.tituloTexto}>
              <Text accessibilityRole="header" style={estilos.titulo}>
                Ventas
              </Text>
              <Text style={estilos.subtitulo}>Consulta tus ventas a crédito y al contado.</Text>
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
      </View>
      ) : null}

      <View style={estilos.busquedaAccionContenedor}>
        <View style={[estilos.buscadorCaja, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}>
          <IconoLinea color={tema.textoSecundario} nombre="buscar" size={18} />
          <TextInput
            accessibilityLabel="Buscar ventas por cliente"
            onBlur={() => setBusquedaActiva(false)}
            onChangeText={cambiarBusqueda}
            onFocus={activarBusqueda}
            placeholder="Buscar por cliente"
            placeholderTextColor={tema.textoPlaceholder}
            style={[estilos.buscador, { color: tema.textoPrincipal }]}
            value={vm.busqueda}
          />
        </View>
        <Modal
          animationType="slide"
          onRequestClose={() => setMostrarModalNueva(false)}
          statusBarTranslucent
          transparent
          visible={mostrarModalNueva}
        >
          <View style={[estilos.modalFondo, { paddingBottom: Math.max(insets.bottom, espaciado.lg) }]}>
            <Pressable
              accessibilityLabel="Cancelar selección de tipo de venta"
              accessibilityRole="button"
              onPress={() => setMostrarModalNueva(false)}
              style={StyleSheet.absoluteFill}
            />
            <View
              accessibilityViewIsModal
              style={[
                estilos.modalTarjeta,
                { backgroundColor: tema.superficie, borderColor: tema.bordeSuave },
                sombra.alta,
              ]}
            >
              <View style={[estilos.modalAsidero, { backgroundColor: tema.borde }]} />
              <View style={estilos.modalCabecera}>
                <View style={[estilos.opcionIcono, { backgroundColor: tema.exitoFondo }]}>
                  <IconoLinea color={tema.primario} nombre="venta" size={19} />
                </View>
                <View style={estilos.opcionTexto}>
                  <Text accessibilityRole="header" style={[estilos.modalTitulo, { color: tema.textoPrincipal }]}>
                    Nueva venta
                  </Text>
                  <Text style={[estilos.modalDescripcion, { color: tema.textoSecundario }]}>
                    Elige el tipo de venta que deseas registrar.
                  </Text>
                </View>
              </View>

              <View style={estilos.opciones}>
                <TarjetaBordeRotatorio
                  activo={mostrarModalNueva}
                  colorBase={tema.bordeSuave}
                  colorBrillo={tema.menta}
                >
                  <Pressable
                    accessibilityLabel="Registrar venta a crédito"
                    accessibilityRole="button"
                    onPress={() => irANueva('/ventas/nueva')}
                    style={({ pressed }) => [
                      estilos.opcion,
                      { backgroundColor: tema.superficieElevada, borderWidth: 0 },
                      pressed && { backgroundColor: tema.superficieSecundaria },
                    ]}
                  >
                    <View style={[estilos.opcionIcono, { backgroundColor: tema.exitoFondo }]}>
                      <IconoLinea color={tema.primario} nombre="venta" size={18} />
                    </View>
                    <View style={estilos.opcionTexto}>
                      <Text style={[estilos.opcionTitulo, { color: tema.textoPrincipal }]}>A crédito</Text>
                      <Text style={[estilos.opcionDetalle, { color: tema.textoSecundario }]}>
                        Cuotas y pagos parciales
                      </Text>
                    </View>
                    <IconoLinea color={tema.textoApagado} nombre="chevron" size={18} />
                  </Pressable>
                </TarjetaBordeRotatorio>
                <TarjetaBordeRotatorio
                  activo={mostrarModalNueva}
                  colorBase={tema.bordeSuave}
                  colorBrillo={tema.informacion}
                  desfaseInicial={180}
                >
                  <Pressable
                    accessibilityLabel="Registrar venta al contado"
                    accessibilityRole="button"
                    onPress={() => irANueva('/ventas/nueva-contado')}
                    style={({ pressed }) => [
                      estilos.opcion,
                      { backgroundColor: tema.superficieElevada, borderWidth: 0 },
                      pressed && { backgroundColor: tema.superficieSecundaria },
                    ]}
                  >
                    <View style={[estilos.opcionIcono, { backgroundColor: tema.informacionFondo }]}>
                      <IconoLinea color={tema.informacion} nombre="wallet" size={18} />
                    </View>
                    <View style={estilos.opcionTexto}>
                      <Text style={[estilos.opcionTitulo, { color: tema.textoPrincipal }]}>Al contado</Text>
                      <Text style={[estilos.opcionDetalle, { color: tema.textoSecundario }]}>
                        Pago completo en el momento
                      </Text>
                    </View>
                    <IconoLinea color={tema.textoApagado} nombre="chevron" size={18} />
                  </Pressable>
                </TarjetaBordeRotatorio>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => setMostrarModalNueva(false)}
                style={({ pressed }) => [
                  estilos.cancelarVenta,
                  { backgroundColor: tema.superficieSecundaria, borderColor: tema.bordeSuave },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Text style={[estilos.cancelarVentaTexto, { color: tema.textoSecundario }]}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>

      {!busquedaActiva ? (
      <View style={estilos.filtros}>
        <ScrollView
          contentContainerStyle={estilos.filtrosContenido}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {FILTROS_VENTAS.map(({ clave, etiqueta }) => {
            const activo = vm.filtro === clave;
            return (
              <Pressable
                accessibilityLabel={`Filtrar ${etiqueta}`}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                key={clave}
                onPress={() => vm.setFiltro(clave)}
                style={({ pressed }) => [
                  estilos.chip,
                  {
                    backgroundColor: activo ? tema.primario : tema.vidrio,
                    borderColor: activo ? 'transparent' : tema.vidrioBorde,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[estilos.chipTexto, { color: activo ? '#FFFFFF' : tema.textoPrincipal }]}>
                  {etiqueta}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      ) : null}

      {!busquedaActiva ? (
      <View style={estilos.filtrosDetalladosFila}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: mostrarFiltros }}
          onPress={() => setMostrarFiltros(true)}
          style={({ pressed }) => [
            estilos.filtrosBoton,
            { backgroundColor: tema.vidrio, borderColor: tema.vidrioBorde },
            pressed && { opacity: 0.85 },
          ]}
        >
          <IconoLinea color={tema.primario} nombre="buscar" size={16} />
          <Text style={[estilos.filtrosBotonTexto, { color: tema.primario }]}>Filtros</Text>
        </Pressable>
        {vm.filtrosActivos ? (
          <View style={estilos.resumenFila}>
            <View
              style={[
                estilos.resumenPill,
                { backgroundColor: tema.exitoFondo, borderColor: tema.bordeSuave },
              ]}
            >
              <Text numberOfLines={2} style={[estilos.resumenTexto, { color: tema.primario }]}>
                {vm.resumenFiltros}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => vm.limpiarFiltrosDetallados?.()}
              style={({ pressed }) => [
                estilos.quitarFiltrosBoton,
                { backgroundColor: tema.errorFondo, borderColor: tema.bordeSuave },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={[estilos.quitarFiltros, { color: tema.error }]}>Quitar filtros</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      ) : null}

      {!busquedaActiva && (vm.sincronizando || vm.errorSync) ? (
        <View style={estilos.syncFila}>
          <IndicadorSync
            estado={vm.errorSync && !vm.sincronizando ? 'error' : 'sincronizando'}
            onReintentar={() => void vm.sincronizar?.()}
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[
          estilos.contenido,
          { paddingBottom: busquedaActiva ? 16 : Math.max(108, altura + 92) },
        ]}
        keyboardDismissMode="none"
        keyboardShouldPersistTaps="handled"
        ref={listaRef}
        refreshControl={
          <RefreshControl
            onRefresh={() => void (vm.sincronizar ? vm.sincronizar() : vm.cargar())}
            refreshing={vm.cargando || !!vm.sincronizando}
            tintColor={tema.primario}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {vm.error ? (
          <View style={[estilos.bloque, { backgroundColor: tema.errorFondo, borderRadius: radios.lg }]}>
            <Text accessibilityLiveRegion="assertive" style={[estilos.error, { color: tema.error }]}>
              No pudimos cargar las ventas.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={estilos.reintentar}>
              <Text style={[estilos.reintentarTexto, { color: tema.primario }]}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {vm.cargando && vm.ventas.length === 0 ? (
          <ListaTarjetasEsqueleto cantidad={5} />
        ) : null}

        {!vm.error && !vm.cargando && vm.visibles.length === 0 ? (
          <EstadoVacio
            descripcion="Registra una venta al contado o a crédito para verla aquí."
            icono="venta"
            titulo={
              vm.ventas.length === 0
                ? 'Todavía no hay ventas.'
                : vm.busqueda.trim() !== ''
                  ? 'No encontramos ventas con ese cliente.'
                  : vm.filtro === 'contado'
                    ? 'Aún no hay ventas al contado.'
                    : 'No hay ventas con este filtro.'
            }
          />
        ) : null}

        {vm.visibles.map((venta) => {
          const estado = ESTADOS[venta.estado];
          const esCredito = venta.modalidad === 'credito';
          return (
            <Pressable
              accessibilityLabel={`${venta.clienteNombre}, ${esCredito ? 'a crédito' : 'al contado'}, ${estado.texto}, ${fechaVisible(venta.fecha)}, total ${formatearDinero(venta.total)}`}
              accessibilityRole="button"
              key={venta.id}
              onPress={() => empujarRutaUnica(router, `/ventas/${venta.id}` as never)}
              style={({ pressed }) => [
                estilos.tarjeta,
                { backgroundColor: tema.superficieElevada, borderColor: tema.bordeSuave, shadowColor: tema.sombra },
                sombra.suave,
                pressed && { backgroundColor: tema.superficieSecundaria, transform: [{ scale: 0.99 }] },
              ]}
            >
              <View style={estilos.tarjetaContenido}>
                <View style={estilos.filaSuperior}>
                  <View style={estilos.columna}>
                    <Text style={[estilos.nombre, { color: tema.textoPrincipal }]}>{venta.clienteNombre}</Text>
                    <Text style={[estilos.fecha, { color: tema.textoSecundario }]}>{fechaVisible(venta.fecha)}</Text>
                  </View>
                  <View style={[estilos.estadoChip, { backgroundColor: estado.fondo }]}>
                    <Text style={[estilos.estadoTexto, { color: estado.textoColor }]}>
                      {estado.texto}
                    </Text>
                  </View>
                </View>

                <View style={estilos.filaInferior}>
                  <View
                    style={[
                      estilos.modalidadChip,
                      { backgroundColor: esCredito ? tema.exitoFondo : tema.informacionFondo },
                    ]}
                  >
                    <Text
                      style={[
                        estilos.modalidadTexto,
                        { color: esCredito ? tema.primario : tema.informacion },
                      ]}
                    >
                      {esCredito ? 'A crédito' : 'Al contado'}
                    </Text>
                  </View>
                  <View style={estilos.montos}>
                    {esCredito && venta.estado !== 'anulada' ? (
                      <Text style={[estilos.saldo, { color: tema.textoPrincipal }]}>
                        Saldo {formatearDinero(venta.saldo)}
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        estilos.total,
                        { color: tema.textoSecundario },
                        venta.estado === 'anulada' && estilos.totalAnulado,
                      ]}
                    >
                      Total {formatearDinero(venta.total)}
                    </Text>
                  </View>
                </View>

                {venta.estadoSync !== 'sincronizado' ? (
                  <Text style={[estilos.sync, { color: tema.advertencia }]}>
                    {venta.estadoSync === 'pendiente'
                      ? 'Pendiente de sincronizar'
                      : 'No se pudo sincronizar'}
                  </Text>
                ) : null}
              </View>

              <IconoLinea color={tema.textoApagado} nombre="chevron" size={16} />
            </Pressable>
          );
        })}
      </ScrollView>

      {mostrarFiltros ? (
        <HojaFiltrosVenta
          onAplicar={(filtros) => {
            vm.aplicarFiltrosDetallados?.(filtros);
            setMostrarFiltros(false);
          }}
          onCerrar={() => setMostrarFiltros(false)}
          valorInicial={vm.filtrosDetallados ?? FILTROS_DETALLADOS_INICIALES}
        />
      ) : null}
      </KeyboardAvoidingView>
      {!busquedaActiva ? (
        <BotonFlotante
          accessibilityLabel="Nueva venta"
          estilo={{ bottom: altura + 16 }}
          icono="ventaMas"
          onPress={() => setMostrarModalNueva(true)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    pantalla: { flex: 1 },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md },
    encabezadoFila: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'space-between',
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
    tituloGrupo: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: espaciado.md },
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
    busquedaAccionContenedor: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md },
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
    filtros: { marginTop: espaciado.md },
    filtrosDetalladosFila: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: espaciado.sm,
      marginTop: 6,
      paddingHorizontal: espaciado.xl,
    },
    filtrosBoton: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      justifyContent: 'center',
      minHeight: 38,
      paddingHorizontal: 14,
    },
    filtrosBotonTexto: { ...tipografia.cuerpo, fontSize: 12, fontWeight: '700' },
    resumenFila: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: espaciado.sm,
    },
    resumenPill: {
      borderRadius: radios.pill,
      borderWidth: 1,
      flexShrink: 1,
      justifyContent: 'center',
      minHeight: 34,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    resumenTexto: { fontSize: 12, fontWeight: '700' },
    quitarFiltrosBoton: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 34,
      paddingHorizontal: 12,
    },
    quitarFiltros: { fontSize: 12, fontWeight: '700' },
    syncFila: { marginHorizontal: espaciado.xl, marginTop: espaciado.sm },
    filtrosContenido: { gap: espaciado.sm, paddingLeft: espaciado.xl, paddingRight: espaciado.xxl },
    chip: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 38,
      paddingHorizontal: 14,
    },
    chipTexto: { ...tipografia.cuerpo, fontSize: 12, fontWeight: '700' },
    contenido: { padding: espaciado.xl, paddingTop: espaciado.lg },
    bloque: { alignItems: 'center', marginBottom: espaciado.md, padding: espaciado.lg, paddingVertical: espaciado.xxl },
    error: { fontWeight: '600' },
    reintentar: { justifyContent: 'center', marginTop: espaciado.md, minHeight: 44 },
    reintentarTexto: { fontWeight: '700' },
    tarjeta: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      marginBottom: espaciado.sm,
      padding: espaciado.md,
    },
    tarjetaContenido: { flex: 1 },
    filaSuperior: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    columna: { flex: 1 },
    nombre: { ...tipografia.cuerpoGrande, fontWeight: '800' },
    fecha: { ...tipografia.cuerpo, marginTop: 3 },
    estadoChip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    estadoTexto: { fontSize: 12, fontWeight: '700' },
    filaInferior: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', marginTop: espaciado.sm },
    modalidadChip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    modalidadTexto: { fontSize: 12, fontWeight: '700' },
    montos: { alignItems: 'flex-end' },
    saldo: { ...tipografia.cuerpo, fontWeight: '700' },
    total: { ...tipografia.cuerpo, marginTop: 2 },
    totalAnulado: { textDecorationLine: 'line-through' },
    sync: { fontSize: 12, fontWeight: '600', marginTop: 10 },
    modalFondo: {
      backgroundColor: tema.overlay,
      flex: 1,
      justifyContent: 'flex-end',
    },
    modalTarjeta: {
      borderTopLeftRadius: radios.xxl,
      borderTopRightRadius: radios.xxl,
      borderWidth: 1,
      gap: espaciado.lg,
      overflow: 'hidden',
      paddingHorizontal: espaciado.xl,
      paddingTop: espaciado.sm,
      paddingBottom: espaciado.xxl,
      position: 'relative',
    },
    modalAsidero: {
      alignSelf: 'center',
      borderRadius: 999,
      height: 4,
      marginBottom: espaciado.xs,
      width: 44,
    },
    modalCabecera: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
    modalTitulo: { ...tipografia.subtitulo, fontWeight: '800' },
    modalDescripcion: { ...tipografia.apoyo, marginTop: 2 },
    opciones: { gap: espaciado.sm },
    opcion: {
      alignItems: 'center',
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      minHeight: 68,
      paddingHorizontal: espaciado.md,
      paddingVertical: espaciado.sm,
    },
    opcionIcono: {
      alignItems: 'center',
      borderRadius: radios.sm,
      height: 34,
      justifyContent: 'center',
      width: 34,
    },
    opcionTexto: { flex: 1 },
    opcionTitulo: { ...tipografia.cuerpoGrande, fontWeight: '800' },
    opcionDetalle: { ...tipografia.cuerpo, marginTop: 2 },
    cancelarVenta: {
      alignItems: 'center',
      borderRadius: radios.md,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
    },
    cancelarVentaTexto: { ...tipografia.cuerpo, fontWeight: '700' },
    nuevo: {
      alignItems: 'center',
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      flexShrink: 0,
      gap: 6,
      justifyContent: 'center',
      minHeight: 52,
      paddingHorizontal: 10,
    },
    nuevoTexto: { color: tema.heroTexto, fontSize: 12, fontWeight: '700' },
  });
}
