import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ESTADOS_VENTA } from '@/features/ventas/estadoVenta';
import { HojaFiltrosVenta } from '@/features/ventas/components/HojaFiltrosVenta';
import {
  FILTROS_DETALLADOS_INICIALES,
  FILTROS_VENTAS,
  useListaVentasViewModel,
} from '@/features/ventas/hooks/useListaVentasViewModel';
import { formatearDinero } from '@/shared/dinero';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { colores } from '@/shared/theme/colores';

const ESTADOS = ESTADOS_VENTA;

const fechaVisible = (fecha: string): string => {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

export function ListaVentasScreen() {
  const vm = useListaVentasViewModel();
  const { altura } = useBarraInferior();
  const [mostrarOpciones, setMostrarOpciones] = useState(false);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  // La barra inferior es absoluta: el botón se ancla por encima de su altura real.
  const baseInferior = (altura || 92) + 16;

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.cabecera}>
        <View style={styles.tituloGrupo}>
          <View style={styles.riel} />
          <View style={styles.tituloTexto}>
            <Text accessibilityRole="header" style={styles.titulo}>
              Ventas
            </Text>
            <Text style={styles.subtitulo}>Consulta tus ventas a crédito y al contado.</Text>
          </View>
        </View>
      </View>

      <View style={styles.buscadorContenedor}>
        <TextInput
          accessibilityLabel="Buscar ventas por cliente"
          onChangeText={vm.setBusqueda}
          placeholder="Buscar por cliente"
          placeholderTextColor={colores.textoApagado}
          style={styles.buscador}
          value={vm.busqueda}
        />
      </View>

      <View style={styles.filtros}>
        <ScrollView
          contentContainerStyle={styles.filtrosContenido}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {FILTROS_VENTAS.map(({ clave, etiqueta }) => (
            <Pressable
              accessibilityLabel={`Filtrar ${etiqueta}`}
              accessibilityRole="button"
              accessibilityState={{ selected: vm.filtro === clave }}
              key={clave}
              onPress={() => vm.setFiltro(clave)}
              style={({ pressed }) => [
                styles.chip,
                vm.filtro === clave && styles.chipActivo,
                pressed && styles.chipPresionado,
              ]}
            >
              <Text style={[styles.chipTexto, vm.filtro === clave && styles.chipTextoActivo]}>
                {etiqueta}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.filtrosDetalladosFila}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: mostrarFiltros }}
          onPress={() => setMostrarFiltros(true)}
          style={styles.filtrosBoton}
        >
          <IconoLinea color={colores.primario} nombre="buscar" size={16} />
          <Text style={styles.filtrosBotonTexto}>Filtros</Text>
        </Pressable>
        {vm.filtrosActivos ? (
          <View style={styles.resumenFila}>
            <Text numberOfLines={2} style={styles.resumenTexto}>
              {vm.resumenFiltros}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => vm.limpiarFiltrosDetallados?.()}>
              <Text style={styles.quitarFiltros}>Quitar filtros</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {vm.sincronizando ? (
        <Text accessibilityLiveRegion="polite" style={styles.syncFila}>
          Sincronizando ventas…
        </Text>
      ) : vm.errorSync ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void vm.sincronizar?.()}
          style={styles.syncErrorFila}
        >
          <Text style={styles.syncError}>No pudimos sincronizar · Reintentar</Text>
        </Pressable>
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: altura + 110 }]}
        refreshControl={
          <RefreshControl
            refreshing={vm.cargando || !!vm.sincronizando}
            onRefresh={() => void (vm.sincronizar ? vm.sincronizar() : vm.cargar())}
          />
        }
      >
        {vm.error ? (
          <View style={styles.bloque}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>
              No pudimos cargar las ventas.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={styles.reintentar}>
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {!vm.error && !vm.cargando && vm.visibles.length === 0 ? (
          <View style={styles.bloque}>
            <Text style={styles.vacio}>
              {vm.ventas.length === 0
                ? 'Todavía no hay ventas.'
                : vm.busqueda.trim() !== ''
                  ? 'No encontramos ventas con ese cliente.'
                  : vm.filtro === 'contado'
                    ? 'Aún no hay ventas al contado.'
                    : 'No hay ventas con este filtro.'}
            </Text>
          </View>
        ) : null}

        {vm.visibles.map((venta) => {
          const estado = ESTADOS[venta.estado];
          const esCredito = venta.modalidad === 'credito';
          return (
            <Pressable
              accessibilityLabel={`${venta.clienteNombre}, ${esCredito ? 'a crédito' : 'al contado'}, ${estado.texto}, ${fechaVisible(venta.fecha)}, total ${formatearDinero(venta.total)}`}
              accessibilityRole="button"
              key={venta.id}
              onPress={() => router.push(`/ventas/${venta.id}` as never)}
              style={({ pressed }) => [styles.tarjeta, pressed && styles.tarjetaPresionada]}
            >
              <View style={styles.tarjetaContenido}>
                <View style={styles.filaSuperior}>
                  <View style={styles.columna}>
                    <Text style={styles.nombre}>{venta.clienteNombre}</Text>
                    <Text style={styles.fecha}>{fechaVisible(venta.fecha)}</Text>
                  </View>
                  <View style={[styles.estadoChip, { backgroundColor: estado.fondo }]}>
                    <Text style={[styles.estadoTexto, { color: estado.textoColor }]}>
                      {estado.texto}
                    </Text>
                  </View>
                </View>

                <View style={styles.filaInferior}>
                  <View style={styles.modalidadChip}>
                    <Text style={styles.modalidadTexto}>
                      {esCredito ? 'A crédito' : 'Al contado'}
                    </Text>
                  </View>
                  <View style={styles.montos}>
                    {esCredito && venta.estado !== 'anulada' ? (
                      <Text style={styles.saldo}>Saldo {formatearDinero(venta.saldo)}</Text>
                    ) : null}
                    <Text style={styles.total}>Total {formatearDinero(venta.total)}</Text>
                  </View>
                </View>

                {venta.estadoSync !== 'sincronizado' ? (
                  <Text style={styles.sync}>
                    {venta.estadoSync === 'pendiente'
                      ? 'Pendiente de sincronizar'
                      : 'No se pudo sincronizar'}
                  </Text>
                ) : null}
              </View>

              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {mostrarOpciones ? (
        <View style={[styles.opciones, { bottom: baseInferior + 60 }]}>
          <Pressable
            accessibilityLabel="Registrar venta a crédito"
            accessibilityRole="button"
            onPress={() => {
              setMostrarOpciones(false);
              router.push('/ventas/nueva' as never);
            }}
            style={({ pressed }) => [styles.opcion, pressed && styles.opcionPresionada]}
          >
            <View style={styles.opcionTexto}>
              <Text style={styles.opcionTitulo}>A crédito</Text>
              <Text style={styles.opcionDetalle}>Cuotas y pagos parciales</Text>
            </View>
            <Text style={styles.opcionChevron}>›</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Registrar venta al contado"
            accessibilityRole="button"
            onPress={() => {
              setMostrarOpciones(false);
              router.push('/ventas/nueva-contado' as never);
            }}
            style={({ pressed }) => [
              styles.opcion,
              styles.opcionDivisor,
              pressed && styles.opcionPresionada,
            ]}
          >
            <View style={styles.opcionTexto}>
              <Text style={styles.opcionTitulo}>Al contado</Text>
              <Text style={styles.opcionDetalle}>Pago completo en el momento</Text>
            </View>
            <Text style={styles.opcionChevron}>›</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable
        accessibilityLabel="Nueva venta"
        accessibilityRole="button"
        accessibilityState={{ expanded: mostrarOpciones }}
        onPress={() => setMostrarOpciones((valor) => !valor)}
        style={({ pressed }) => [
          styles.nuevo,
          { bottom: baseInferior },
          pressed && styles.nuevoPresionado,
        ]}
      >
        <Text style={styles.nuevoTexto}>Nueva venta</Text>
      </Pressable>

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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  cabecera: { paddingHorizontal: 22, paddingTop: 12 },
  tituloGrupo: { alignItems: 'center', flexDirection: 'row' },
  tituloTexto: { flex: 1 },
  riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 44, marginRight: 12, width: 5 },
  titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  buscadorContenedor: { paddingHorizontal: 22, paddingTop: 16 },
  buscador: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    color: colores.textoPrincipal,
    fontSize: 16,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  filtros: { marginTop: 12 },
  filtrosDetalladosFila: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 22,
  },
  filtrosBoton: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
  },
  filtrosBotonTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  resumenFila: { flex: 1 },
  resumenTexto: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600' },
  quitarFiltros: { color: colores.error, fontSize: 12, fontWeight: '700', marginTop: 2 },
  syncFila: { color: colores.textoSecundario, fontSize: 12, marginHorizontal: 22, marginTop: 8 },
  syncErrorFila: { marginHorizontal: 22, marginTop: 8, minHeight: 24, justifyContent: 'center' },
  syncError: { color: colores.error, fontSize: 12, fontWeight: '700' },
  filtrosContenido: { gap: 8, paddingHorizontal: 22 },
  chip: {
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
  },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  chipPresionado: { backgroundColor: colores.superficieSecundaria },
  chipTexto: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '600' },
  chipTextoActivo: { color: colores.superficie },
  contenido: { padding: 22, paddingTop: 16 },
  bloque: { alignItems: 'center', paddingVertical: 32 },
  error: { color: colores.error, fontWeight: '600' },
  reintentar: { marginTop: 12, minHeight: 44, justifyContent: 'center' },
  reintentarTexto: { color: colores.primario, fontWeight: '700' },
  vacio: { color: colores.textoSecundario, textAlign: 'center' },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderLeftColor: colores.esmeralda,
    borderLeftWidth: 4,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 2,
    marginBottom: 12,
    shadowColor: colores.verdeProfundo,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  tarjetaPresionada: { backgroundColor: colores.superficieSecundaria },
  tarjetaContenido: { flex: 1, padding: 16, paddingRight: 26 },
  filaSuperior: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  columna: { flex: 1 },
  nombre: { color: colores.verdeProfundo, fontSize: 17, fontWeight: '800' },
  fecha: { color: colores.textoSecundario, fontSize: 13, marginTop: 3 },
  estadoChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  estadoTexto: { fontSize: 12, fontWeight: '700' },
  filaInferior: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  modalidadChip: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalidadTexto: { color: colores.primario, fontSize: 12, fontWeight: '700' },
  montos: { alignItems: 'flex-end' },
  saldo: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '700' },
  total: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  sync: { color: colores.advertencia, fontSize: 12, fontWeight: '600', marginTop: 10 },
  chevron: { color: colores.textoApagado, fontSize: 22, position: 'absolute', right: 12, top: '45%' },
  opciones: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 4,
    left: 22,
    position: 'absolute',
    right: 22,
    shadowColor: colores.verdeProfundo,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    zIndex: 3,
  },
  opcion: { alignItems: 'center', flexDirection: 'row', minHeight: 56, paddingHorizontal: 16, paddingVertical: 10 },
  opcionDivisor: { borderTopColor: colores.borde, borderTopWidth: 1 },
  opcionPresionada: { backgroundColor: colores.superficieSecundaria },
  opcionTexto: { flex: 1 },
  opcionTitulo: { color: colores.verdeProfundo, fontSize: 16, fontWeight: '800' },
  opcionDetalle: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  opcionChevron: { color: colores.textoApagado, fontSize: 22 },
  nuevo: {
    backgroundColor: colores.primario,
    borderRadius: 14,
    elevation: 4,
    left: 22,
    minHeight: 52,
    justifyContent: 'center',
    position: 'absolute',
    right: 22,
    shadowColor: colores.verdeProfundo,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    zIndex: 2,
  },
  nuevoPresionado: { backgroundColor: colores.verdeProfundo },
  nuevoTexto: { color: colores.superficie, fontWeight: '700', textAlign: 'center' },
});
