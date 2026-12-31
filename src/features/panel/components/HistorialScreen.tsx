import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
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
import { EstadoVacio, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, sombras, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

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

function coloresEstadoMovimiento(
  movimiento: MovimientoHistorial,
  tema: PaletaTema,
): { fondo: string; texto: string } {
  if (movimiento.esAnulado) {
    return { fondo: tema.superficieSecundaria, texto: tema.textoSecundario };
  }
  if (movimiento.tipo === 'abono') {
    return { fondo: tema.exitoFondo, texto: tema.primario };
  }
  if (movimiento.estado === 'pendiente') {
    return { fondo: tema.advertenciaFondo, texto: tema.advertencia };
  }
  if (movimiento.estado === 'vencida') {
    return { fondo: tema.errorFondo, texto: tema.error };
  }
  if (movimiento.estado === 'abonada') {
    return { fondo: tema.informacionFondo, texto: tema.informacion };
  }
  if (movimiento.estado === 'pagada') {
    return { fondo: tema.exitoFondo, texto: tema.exito };
  }
  return { fondo: tema.exitoFondo, texto: tema.primario };
}

function FilaMovimiento({
  movimiento,
  estilos,
}: {
  movimiento: MovimientoHistorial;
  estilos: ReturnType<typeof crearEstilos>;
}) {
  const { tema } = useTema();
  const esVenta = movimiento.tipo === 'venta';
  const coloresEstado = coloresEstadoMovimiento(movimiento, tema);
  const abrir = () => {
    empujarRutaUnica(router, 
      esVenta ? (`/ventas/${movimiento.ventaId}` as never) : (`/abonos/${movimiento.ventaId}` as never),
    );
  };
  return (
    <View style={[estilos.movimiento, { backgroundColor: tema.superficieElevada, borderColor: tema.bordeSuave }]}>
      <Pressable
        accessibilityLabel={`${esVenta ? 'Venta' : 'Abono'} de ${movimiento.clienteNombre}, ${formatearFechaVisible(movimiento.fecha)}, ${formatearDinero(movimiento.importe)}, ${estadoMovimiento(movimiento)}`}
        accessibilityRole="button"
        onPress={abrir}
        style={({ pressed }) => [
          estilos.movPrincipal,
          pressed && { backgroundColor: tema.superficieSecundaria, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View
          style={[
            estilos.iconoBurbuja,
            { backgroundColor: esVenta ? tema.exitoFondo : tema.informacionFondo },
          ]}
        >
          <IconoLinea
            color={esVenta ? tema.primario : tema.informacion}
            nombre={esVenta ? 'venta' : 'abono'}
            size={18}
          />
        </View>
        <View style={estilos.movTexto}>
          <Text numberOfLines={1} style={[estilos.movCliente, { color: tema.textoPrincipal }]}>
            {movimiento.clienteNombre}
          </Text>
          <Text style={[estilos.movMeta, { color: tema.textoSecundario }]}>
            {esVenta ? 'Venta' : 'Abono'} · {formatearFechaVisible(movimiento.fecha)}
          </Text>
          <View style={estilos.movEstadoFila}>
            <View
              style={[
                estilos.estadoChip,
                { backgroundColor: coloresEstado.fondo },
              ]}
            >
              <Text
                style={[
                  estilos.estadoChipTexto,
                  { color: coloresEstado.texto },
                ]}
              >
                {estadoMovimiento(movimiento)}
              </Text>
            </View>
            {movimiento.codigoComprobante || movimiento.codigoProvisional ? (
              <Text style={[estilos.codigoTexto, { color: tema.textoSecundario }]}>
                {movimiento.codigoComprobante ?? movimiento.codigoProvisional}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          style={[
            estilos.movImporte,
            {
              color: movimiento.esAnulado
                ? tema.textoApagado
                : esVenta
                  ? tema.textoPrincipal
                  : tema.informacion,
            },
            movimiento.esAnulado && estilos.movImporteAnulado,
          ]}
        >
          {formatearDinero(movimiento.importe)}
        </Text>
      </Pressable>

      {esVenta ? (
        <Pressable
          accessibilityLabel={`Ver comprobante de la venta de ${movimiento.clienteNombre}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: movimiento.esAnulado }}
          disabled={movimiento.esAnulado}
          onPress={() => empujarRutaUnica(router, `/ventas/${movimiento.ventaId}/comprobante` as never)}
          style={({ pressed }) => [
            estilos.comprobante,
            { borderTopColor: tema.bordeSuave },
            movimiento.esAnulado && { opacity: 0.55 },
            pressed && !movimiento.esAnulado && { backgroundColor: tema.superficieSecundaria },
          ]}
        >
          <IconoLinea
            color={movimiento.esAnulado ? tema.textoApagado : tema.primario}
            nombre="nota"
            size={16}
          />
          <Text
            style={[
              estilos.comprobanteTexto,
              { color: movimiento.esAnulado ? tema.textoApagado : tema.primario },
            ]}
          >
            {movimiento.esAnulado ? 'Comprobante no disponible (venta anulada)' : 'Ver comprobante'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// RF-35: historial consolidado con filtro por tipo y rango de fechas.
export function HistorialScreen() {
  const vm = useHistorialViewModel();
  const { tema } = useTema();
  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);

  return (
    <SafeAreaView style={estilos.segura}>
      <Halos />
      <View style={estilos.cabecera}>
        <Pressable
          accessibilityLabel="Volver al panel"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [estilos.volver, pressed && estilos.volverPresionado]}
        >
          <View style={estilos.volverIcono}>
            <IconoLinea color={tema.primario} nombre="chevron" size={17} />
          </View>
          <Text style={estilos.volverTexto}>Panel</Text>
        </Pressable>
        <View style={estilos.tituloGrupo}>
          <IconoLinea color={tema.primario} nombre="reloj" size={23} />
          <View style={estilos.tituloTexto}>
            <Text accessibilityRole="header" style={estilos.titulo}>
              Historial
            </Text>
            <Text style={estilos.subtitulo}>Ventas y abonos de tu negocio</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={estilos.contenido}
        showsVerticalScrollIndicator={false}
      >
        <ScrollView
          contentContainerStyle={estilos.filtros}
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

        <View style={estilos.rango}>
          <Pressable
            accessibilityLabel="Elegir fecha desde"
            accessibilityRole="button"
            onPress={() => setMostrarDesde(true)}
            style={({ pressed }) => [
              estilos.rangoBoton,
              { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={[estilos.rangoEtiqueta, { color: tema.textoSecundario }]}>Desde</Text>
            <Text style={[estilos.rangoValor, { color: tema.textoPrincipal }]}>{fechaCorta(vm.rango.desde)}</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Elegir fecha hasta"
            accessibilityRole="button"
            onPress={() => setMostrarHasta(true)}
            style={({ pressed }) => [
              estilos.rangoBoton,
              { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={[estilos.rangoEtiqueta, { color: tema.textoSecundario }]}>Hasta</Text>
            <Text style={[estilos.rangoValor, { color: tema.textoPrincipal }]}>{fechaCorta(vm.rango.hasta)}</Text>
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
          <View
            accessibilityLiveRegion="polite"
            style={[estilos.avisoRango, { backgroundColor: tema.advertenciaFondo, borderLeftColor: tema.advertencia }]}
          >
            <Text style={[estilos.avisoRangoTexto, { color: tema.advertencia }]}>
              La fecha inicial no puede ser posterior a la final.
            </Text>
          </View>
        ) : null}

        {vm.cargando && vm.movimientos.length === 0 ? (
          <ListaTarjetasEsqueleto cantidad={5} />
        ) : vm.cargando ? (
          <Text accessibilityLiveRegion="polite" style={[estilos.cargando, { color: tema.textoSecundario }]}>
            Cargando historial…
          </Text>
        ) : null}

        {vm.error ? (
          <View style={[estilos.bloqueError, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
            <Text accessibilityLiveRegion="assertive" style={[estilos.error, { color: tema.error }]}>
              No pudimos cargar el historial.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void vm.cargar()}
              style={estilos.reintentar}
            >
              <Text style={[estilos.reintentarTexto, { color: tema.error }]}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {!vm.error && !vm.cargando && vm.movimientos.length === 0 ? (
          <EstadoVacio
            descripcion="Prueba con otro rango de fechas o tipo de movimiento."
            icono="reloj"
            titulo="No hay movimientos en este rango."
          />
        ) : null}

        {vm.movimientos.map((movimiento) => (
          <FilaMovimiento
            estilos={estilos}
            key={`${movimiento.tipo}-${movimiento.id}`}
            movimiento={movimiento}
          />
        ))}

      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  const sombra = sombras(tema);
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 4,
      minHeight: 44,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.72 },
    volverIcono: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, marginTop: espaciado.sm },
    tituloTexto: { flex: 1 },
    titulo: { color: tema.textoPrincipal, ...tipografia.tituloGrande, fontWeight: '800', letterSpacing: -0.6 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    contenido: { paddingBottom: espaciado.xxhuge, paddingHorizontal: espaciado.xl, paddingTop: espaciado.lg },
    filtros: { gap: espaciado.sm, paddingRight: espaciado.xl },
    chip: {
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: espaciado.lg,
    },
    chipTexto: { ...tipografia.cuerpo, fontWeight: '600' },
    rango: { flexDirection: 'row', gap: 10, marginTop: espaciado.md },
    rangoBoton: {
      borderRadius: radios.md,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 56,
      paddingHorizontal: 14,
    },
    rangoEtiqueta: { fontSize: 12, fontWeight: '600' },
    rangoValor: { ...tipografia.cuerpoGrande, fontWeight: '700', marginTop: 2 },
    avisoRango: {
      borderRadius: radios.md,
      borderLeftWidth: 4,
      marginTop: espaciado.md,
      padding: espaciado.md,
    },
    avisoRangoTexto: { ...tipografia.cuerpo, fontWeight: '600' },
    cargando: { fontSize: 12, marginTop: espaciado.md },
    indicador: { marginTop: espaciado.xl },
    bloqueError: {
      borderRadius: radios.lg,
      borderLeftWidth: 4,
      marginTop: 14,
      padding: 14,
    },
    error: { fontWeight: '700' },
    reintentar: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 6, minHeight: 44 },
    reintentarTexto: { fontWeight: '700' },
    movimiento: {
      borderRadius: radios.lg,
      borderWidth: 1,
      marginTop: espaciado.md,
      overflow: 'hidden',
      ...sombra.suave,
    },
    movPrincipal: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.md,
      padding: 14,
    },
    iconoBurbuja: {
      alignItems: 'center',
      borderRadius: radios.sm,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    movTexto: { flex: 1 },
    movCliente: { ...tipografia.cuerpoGrande, fontWeight: '800' },
    movMeta: { fontSize: 12, marginTop: 2 },
    movEstadoFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm, marginTop: 6 },
    estadoChip: {
      borderRadius: radios.pill,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    estadoChipTexto: { fontSize: 11, fontWeight: '700' },
    codigoTexto: { fontSize: 11, fontWeight: '600' },
    movImporte: { ...tipografia.cuerpo, fontWeight: '800' },
    movImporteAnulado: { textDecorationLine: 'line-through' },
    comprobante: {
      alignItems: 'center',
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    comprobanteTexto: { ...tipografia.cuerpo, fontWeight: '700' },
  });
}
