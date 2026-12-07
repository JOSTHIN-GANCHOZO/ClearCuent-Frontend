import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type {
  FiltroTipoMovimiento,
  MovimientoHistorial,
} from '@/db/panel.repository';
import { ESTADOS_VENTA } from '@/features/ventas/estadoVenta';
import { useHistorialViewModel } from '@/features/panel/hooks/useHistorialViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { colores } from '@/shared/theme/colores';

const FILTROS: { clave: FiltroTipoMovimiento; etiqueta: string }[] = [
  { clave: 'todos', etiqueta: 'Todos' },
  { clave: 'ventas', etiqueta: 'Ventas' },
  { clave: 'abonos', etiqueta: 'Abonos' },
];

const fechaCorta = (fecha: string): string => {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

function estadoMovimiento(movimiento: MovimientoHistorial): string {
  if (movimiento.esAnulado) {
    return movimiento.tipo === 'venta' ? 'Anulada' : 'Anulado';
  }
  if (movimiento.tipo === 'abono') return 'Vigente';
  return ESTADOS_VENTA[movimiento.estado as keyof typeof ESTADOS_VENTA]?.texto ?? movimiento.estado;
}

function FilaMovimiento({ movimiento }: { movimiento: MovimientoHistorial }) {
  const esVenta = movimiento.tipo === 'venta';
  const abrir = () => {
    router.push(
      esVenta ? (`/ventas/${movimiento.ventaId}` as never) : (`/abonos/${movimiento.ventaId}` as never),
    );
  };
  return (
    <View style={styles.movimiento}>
      <Pressable
        accessibilityLabel={`${esVenta ? 'Venta' : 'Abono'} de ${movimiento.clienteNombre}, ${formatearFechaVisible(movimiento.fecha)}, ${formatearDinero(movimiento.importe)}, ${estadoMovimiento(movimiento)}`}
        accessibilityRole="button"
        onPress={abrir}
        style={({ pressed }) => [styles.movPrincipal, pressed && styles.movPresionado]}
      >
        <View style={[styles.iconoBurbuja, !esVenta && styles.iconoBurbujaAbono]}>
          <IconoLinea
            color={esVenta ? colores.primario : colores.informacion}
            nombre={esVenta ? 'venta' : 'abono'}
            size={18}
          />
        </View>
        <View style={styles.movTexto}>
          <Text numberOfLines={1} style={styles.movCliente}>
            {movimiento.clienteNombre}
          </Text>
          <Text style={styles.movMeta}>
            {esVenta ? 'Venta' : 'Abono'} · {formatearFechaVisible(movimiento.fecha)}
          </Text>
          <View style={styles.movEstadoFila}>
            <View
              style={[styles.estadoChip, movimiento.esAnulado && styles.estadoChipAnulado]}
            >
              <Text
                style={[
                  styles.estadoChipTexto,
                  movimiento.esAnulado && styles.estadoChipTextoAnulado,
                ]}
              >
                {estadoMovimiento(movimiento)}
              </Text>
            </View>
            {movimiento.codigoComprobante || movimiento.codigoProvisional ? (
              <Text style={styles.codigoTexto}>
                {movimiento.codigoComprobante ?? movimiento.codigoProvisional}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          style={[
            styles.movImporte,
            !esVenta && styles.movImporteAbono,
            movimiento.esAnulado && styles.movImporteAnulado,
          ]}
        >
          {formatearDinero(movimiento.importe)}
        </Text>
      </Pressable>

      {esVenta ? (
        <Pressable
          accessibilityLabel={`Ver comprobante de la venta de ${movimiento.clienteNombre}`}
          accessibilityRole="button"
          onPress={() => router.push(`/ventas/${movimiento.ventaId}/comprobante` as never)}
          style={({ pressed }) => [styles.comprobante, pressed && styles.comprobantePresionado]}
        >
          <IconoLinea color={colores.primario} nombre="nota" size={16} />
          <Text style={styles.comprobanteTexto}>Ver comprobante</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// RF-35: historial consolidado con filtro por tipo y rango de fechas.
export function HistorialScreen() {
  const vm = useHistorialViewModel();
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.cabecera}>
        <Pressable
          accessibilityLabel="Volver al panel"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Panel</Text>
        </Pressable>
        <View style={styles.tituloGrupo}>
          <View style={styles.riel} />
          <View style={styles.tituloTexto}>
            <Text accessibilityRole="header" style={styles.titulo}>
              Historial
            </Text>
            <Text style={styles.subtitulo}>Ventas y abonos de tu negocio</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.contenido}
        showsVerticalScrollIndicator={false}
      >
        <ScrollView
          contentContainerStyle={styles.filtros}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {FILTROS.map(({ clave, etiqueta }) => {
            const activo = vm.tipo === clave;
            return (
              <Pressable
                accessibilityLabel={`Filtrar ${etiqueta}`}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                key={clave}
                onPress={() => vm.cambiarTipo(clave)}
                style={({ pressed }) => [
                  styles.chip,
                  activo && styles.chipActivo,
                  pressed && styles.chipPresionado,
                ]}
              >
                <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>
                  {etiqueta}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.rango}>
          <Pressable
            accessibilityLabel="Elegir fecha desde"
            accessibilityRole="button"
            onPress={() => setMostrarDesde(true)}
            style={styles.rangoBoton}
          >
            <Text style={styles.rangoEtiqueta}>Desde</Text>
            <Text style={styles.rangoValor}>{fechaCorta(vm.rango.desde)}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Elegir fecha hasta"
            accessibilityRole="button"
            onPress={() => setMostrarHasta(true)}
            style={styles.rangoBoton}
          >
            <Text style={styles.rangoEtiqueta}>Hasta</Text>
            <Text style={styles.rangoValor}>{fechaCorta(vm.rango.hasta)}</Text>
          </Pressable>
        </View>

        {mostrarDesde ? (
          <DateTimePicker
            maximumDate={parseISO(vm.rango.hasta)}
            mode="date"
            onChange={(_, fecha) => {
              setMostrarDesde(Platform.OS === 'ios');
              if (fecha) vm.cambiarDesde(format(fecha, 'yyyy-MM-dd'));
            }}
            value={parseISO(vm.rango.desde)}
          />
        ) : null}
        {mostrarHasta ? (
          <DateTimePicker
            minimumDate={parseISO(vm.rango.desde)}
            mode="date"
            onChange={(_, fecha) => {
              setMostrarHasta(Platform.OS === 'ios');
              if (fecha) vm.cambiarHasta(format(fecha, 'yyyy-MM-dd'));
            }}
            value={parseISO(vm.rango.hasta)}
          />
        ) : null}

        {vm.errorRango ? (
          <View accessibilityLiveRegion="polite" style={styles.avisoRango}>
            <Text style={styles.avisoRangoTexto}>
              La fecha inicial no puede ser posterior a la final.
            </Text>
          </View>
        ) : null}

        {vm.cargando ? (
          <Text accessibilityLiveRegion="polite" style={styles.cargando}>
            Cargando historial…
          </Text>
        ) : null}

        {vm.error ? (
          <View style={styles.bloqueError}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>
              No pudimos cargar el historial.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void vm.cargar()}
              style={styles.reintentar}
            >
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {!vm.error && !vm.cargando && vm.movimientos.length === 0 ? (
          <View style={styles.vacio}>
            <Text style={styles.vacioTexto}>No hay movimientos en este rango.</Text>
          </View>
        ) : null}

        {vm.movimientos.map((movimiento) => (
          <FilaMovimiento key={`${movimiento.tipo}-${movimiento.id}`} movimiento={movimiento} />
        ))}

        {vm.cargando && vm.movimientos.length === 0 ? (
          <ActivityIndicator color={colores.primario} style={styles.indicador} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  cabecera: { paddingHorizontal: 22, paddingTop: 8 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontWeight: '700' },
  tituloGrupo: { alignItems: 'center', flexDirection: 'row', marginTop: 2 },
  riel: {
    backgroundColor: colores.esmeralda,
    borderRadius: 3,
    height: 44,
    marginRight: 12,
    width: 5,
  },
  tituloTexto: { flex: 1 },
  titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  contenido: { paddingBottom: 32, paddingHorizontal: 22, paddingTop: 16 },
  filtros: { gap: 8, paddingRight: 8 },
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
  rango: { flexDirection: 'row', gap: 10, marginTop: 12 },
  rangoBoton: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: 14,
  },
  rangoEtiqueta: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600' },
  rangoValor: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '700', marginTop: 2 },
  avisoRango: {
    backgroundColor: colores.advertenciaFondo,
    borderLeftColor: colores.advertencia,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginTop: 12,
    padding: 12,
  },
  avisoRangoTexto: { color: colores.advertencia, fontSize: 13, fontWeight: '600' },
  cargando: { color: colores.textoSecundario, fontSize: 12, marginTop: 12 },
  indicador: { marginTop: 20 },
  bloqueError: {
    backgroundColor: colores.errorFondo,
    borderLeftColor: colores.error,
    borderLeftWidth: 4,
    borderRadius: 14,
    marginTop: 14,
    padding: 14,
  },
  error: { color: colores.error, fontWeight: '700' },
  reintentar: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 6, minHeight: 44 },
  reintentarTexto: { color: colores.error, fontWeight: '700' },
  vacio: { alignItems: 'center', paddingVertical: 40 },
  vacioTexto: { color: colores.textoSecundario, textAlign: 'center' },
  movimiento: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 2,
    marginTop: 12,
    overflow: 'hidden',
    shadowColor: colores.verdeProfundo,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  movPrincipal: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  movPresionado: { backgroundColor: colores.superficieSecundaria },
  iconoBurbuja: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  iconoBurbujaAbono: { backgroundColor: colores.informacionFondo },
  movTexto: { flex: 1 },
  movCliente: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  movMeta: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  movEstadoFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 6 },
  estadoChip: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  estadoChipAnulado: { backgroundColor: colores.superficieSecundaria },
  estadoChipTexto: { color: colores.primario, fontSize: 11, fontWeight: '700' },
  estadoChipTextoAnulado: { color: colores.textoSecundario },
  codigoTexto: { color: colores.textoApagado, fontSize: 11, fontWeight: '600' },
  movImporte: {
    color: colores.verdeProfundo,
    fontSize: 15,
    fontWeight: '800',
  },
  movImporteAbono: { color: colores.informacion },
  movImporteAnulado: {
    color: colores.textoApagado,
    textDecorationLine: 'line-through',
  },
  comprobante: {
    alignItems: 'center',
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  comprobantePresionado: { backgroundColor: colores.superficieSecundaria },
  comprobanteTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
});
