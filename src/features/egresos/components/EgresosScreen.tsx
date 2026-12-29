import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  useEgresosViewModel,
  type FiltroTipoEgreso,
  type PeriodoEgresos,
} from '@/features/egresos/hooks/useEgresosViewModel';
import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { BotonFlotante } from '@/shared/components/ui/BotonFlotante';
import { EstadoVacio, IndicadorSync, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero } from '@/shared/dinero';
import { empujarRutaUnica } from '@/shared/navegacion';
import { formatearFechaVisible } from '@/shared/fechas';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const OPCIONES_TIPO: { clave: FiltroTipoEgreso; etiqueta: string }[] = [
  { clave: 'todos', etiqueta: 'Todos' },
  { clave: 'gasto', etiqueta: 'Gastos' },
  { clave: 'inversion', etiqueta: 'Inversiones' },
];

const OPCIONES_PERIODO: { clave: PeriodoEgresos; etiqueta: string }[] = [
  { clave: 'todo', etiqueta: 'Todo' },
  { clave: 'hoy', etiqueta: 'Hoy' },
  { clave: 'semana', etiqueta: 'Semana' },
  { clave: 'mes', etiqueta: 'Mes' },
  { clave: 'personalizado', etiqueta: 'Rango' },
];

// RF-29 CA1-CA3: consulta cronológica de egresos con filtros y total del periodo.
export function EgresosScreen() {
  const vm = useEgresosViewModel();
  const identidad = useIdentidadPanel();
  const { altura } = useBarraInferior();
  const { tema, sombra } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);

  const iniciales = identidad?.nombre ? inicialesNombre(identidad.nombre) : 'CC';
  const abrirRecordatorios = () => empujarRutaUnica(router, '/recordatorios' as never);

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <View style={s.cabecera}>
        <View style={s.encabezadoFila}>
          <View style={s.encabezado}>
            <View style={[s.iconoTitulo, { backgroundColor: tema.exitoFondo }]}>
              <IconoLinea color={tema.primario} nombre="egreso" size={22} />
            </View>
            <View style={s.tituloTexto}>
              <Text accessibilityRole="header" style={s.titulo}>
                Egresos
              </Text>
              <Text style={s.subtitulo}>Registra y controla gastos e inversiones.</Text>
            </View>
          </View>
          <View style={s.accionesSuperiores}>
            <Pressable
              accessibilityLabel="Abrir recordatorios"
              accessibilityRole="button"
              onPress={abrirRecordatorios}
              style={({ pressed }) => [s.botonRedondo, pressed && { opacity: 0.7 }]}
            >
              <IconoLinea color={tema.primario} nombre="campana" size={19} />
            </Pressable>
            <Pressable
              accessibilityLabel="Abrir perfil"
              accessibilityRole="button"
              onPress={() => empujarRutaUnica(router, '/perfil' as never)}
              style={({ pressed }) => [s.avatarPerfil, pressed && { opacity: 0.75 }]}
            >
              <Text style={s.avatarPerfilTexto}>{iniciales}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[s.contenido, { paddingBottom: Math.max(96, altura + 84) }]}
        refreshControl={
          <RefreshControl
            onRefresh={() => void vm.sincronizar()}
            refreshing={vm.sincronizando}
            tintColor={tema.primario}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {vm.sincronizando || vm.errorSync ? (
          <View style={s.syncFila}>
            <IndicadorSync
              estado={vm.errorSync && !vm.sincronizando ? 'error' : 'sincronizando'}
              onReintentar={() => void vm.sincronizar()}
            />
          </View>
        ) : null}

        <TarjetaHero estilo={s.hero}>
          <Text style={s.heroEtiqueta}>Total del periodo filtrado</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={s.heroMonto}>
            {formatearDinero(vm.totalPeriodo)}
          </Text>
          <Text style={s.heroMeta}>
            {vm.egresos.filter((e) => e.estado === 'vigente').length} egresos vigentes · excluye anulados
          </Text>
        </TarjetaHero>

        <View style={s.filtrosBloque}>
          <View style={s.chipsFila}>
            {OPCIONES_TIPO.map(({ clave, etiqueta }) => {
              const activo = vm.tipo === clave;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: activo }}
                  key={clave}
                  onPress={() => vm.setTipo(clave)}
                  style={({ pressed }) => [
                    s.filtroChip,
                    s.filtroChipFlex,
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
                    style={[s.filtroChipTexto, { color: activo ? '#FFFFFF' : tema.textoPrincipal }]}
                  >
                    {etiqueta}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView
            contentContainerStyle={s.chipsScroll}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {OPCIONES_PERIODO.map(({ clave, etiqueta }) => {
              const activo = vm.periodo === clave;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: activo }}
                  key={clave}
                  onPress={() => vm.setPeriodo(clave)}
                  style={({ pressed }) => [
                    s.filtroChip,
                    s.filtroChipScroll,
                    {
                      backgroundColor: activo ? tema.primario : tema.vidrio,
                      borderColor: activo ? 'transparent' : tema.vidrioBorde,
                    },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={[s.filtroChipTexto, { color: activo ? '#FFFFFF' : tema.textoPrincipal }]}>
                    {etiqueta}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {vm.periodo === 'personalizado' ? (
          <View style={s.rangoFila}>
            <Pressable
              accessibilityLabel="Elegir fecha inicial"
              accessibilityRole="button"
              onPress={() => setMostrarDesde(true)}
              style={s.rangoBoton}
            >
              <Text style={s.rangoEtiqueta}>Desde</Text>
              <Text style={s.rangoValor}>{formatearFechaVisible(vm.personalizado.desde)}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Elegir fecha final"
              accessibilityRole="button"
              onPress={() => setMostrarHasta(true)}
              style={s.rangoBoton}
            >
              <Text style={s.rangoEtiqueta}>Hasta</Text>
              <Text style={s.rangoValor}>{formatearFechaVisible(vm.personalizado.hasta)}</Text>
            </Pressable>
          </View>
        ) : null}

        {mostrarDesde ? (
          <DateTimePicker
            mode="date"
            onChange={(_, fecha) => {
              setMostrarDesde(Platform.OS === 'ios');
              if (fecha) {
                vm.setPersonalizado({
                  ...vm.personalizado,
                  desde: format(fecha, 'yyyy-MM-dd'),
                });
              }
            }}
            value={parseISO(vm.personalizado.desde)}
          />
        ) : null}

        {mostrarHasta ? (
          <DateTimePicker
            minimumDate={parseISO(vm.personalizado.desde)}
            mode="date"
            onChange={(_, fecha) => {
              setMostrarHasta(Platform.OS === 'ios');
              if (fecha) {
                vm.setPersonalizado({
                  ...vm.personalizado,
                  hasta: format(fecha, 'yyyy-MM-dd'),
                });
              }
            }}
            value={parseISO(vm.personalizado.hasta)}
          />
        ) : null}

        {vm.errorRango ? (
          <View style={[s.aviso, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
            <Text style={[s.avisoTexto, { color: tema.error }]}>
              La fecha inicial no puede ser posterior a la final.
            </Text>
          </View>
        ) : null}

        {vm.error ? (
          <View style={[s.aviso, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
            <Text style={[s.avisoTexto, { color: tema.error }]}>
              No pudimos cargar tus egresos.
            </Text>
          </View>
        ) : null}

        {vm.cargando && vm.egresos.length === 0 ? (
          <ListaTarjetasEsqueleto cantidad={4} />
        ) : null}

        {!vm.cargando && !vm.error && !vm.errorRango && vm.egresos.length === 0 ? (
          <EstadoVacio
            descripcion="Toca + para registrar un gasto o una inversión."
            icono="egreso"
            titulo="Sin egresos en este filtro"
          />
        ) : null}

        {vm.egresos.map((item) => {
          const anulado = item.estado === 'anulado';
          const chipFondo = anulado
            ? tema.errorFondo
            : item.tipo === 'gasto'
              ? tema.advertenciaFondo
              : tema.informacionFondo;
          const chipColor = anulado
            ? tema.error
            : item.tipo === 'gasto'
              ? tema.advertencia
              : tema.informacion;
          const etiquetaTipo = item.tipo === 'gasto' ? 'Gasto' : 'Inversión';
          const etiquetaSync =
            item.estadoSync === 'error'
              ? 'Error sync'
              : item.estadoSync === 'pendiente'
                ? 'Pendiente sync'
                : 'Sincronizado';

          return (
            <Pressable
              accessibilityLabel={`${item.concepto}, ${etiquetaTipo}, ${formatearDinero(item.monto)}, ${anulado ? 'Anulado' : 'Vigente'}`}
              accessibilityRole="button"
              key={item.id}
              onPress={() => empujarRutaUnica(router, `/egresos/${item.id}` as never)}
              style={({ pressed }) => [
                s.tarjeta,
                {
                  backgroundColor: tema.superficieElevada,
                  borderColor: tema.bordeSuave,
                  shadowColor: tema.sombra,
                },
                sombra.suave,
                pressed && { backgroundColor: tema.superficieSecundaria, transform: [{ scale: 0.99 }] },
              ]}
            >
              <View style={s.tarjetaFila}>
                <View style={s.tarjetaDatos}>
                  <Text
                    numberOfLines={1}
                    style={[s.concepto, anulado && { color: tema.textoSecundario }]}
                  >
                    {item.concepto}
                  </Text>
                  <Text style={s.meta}>
                    {formatearFechaVisible(item.fecha)} · {etiquetaSync}
                  </Text>
                </View>
                <View style={s.tarjetaDerecha}>
                  <Text style={[s.monto, anulado && s.montoAnulado]}>
                    {formatearDinero(item.monto)}
                  </Text>
                  <View style={[s.chip, { backgroundColor: chipFondo }]}>
                    <Text style={[s.chipTexto, { color: chipColor }]}>
                      {anulado ? 'Anulado' : etiquetaTipo}
                    </Text>
                  </View>
                </View>
                <IconoLinea color={tema.textoApagado} nombre="chevron" size={16} />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <BotonFlotante
        accessibilityLabel="Registrar nuevo egreso"
        estilo={{ bottom: altura + 16 }}
        icono="mas"
        onPress={() => empujarRutaUnica(router, '/egresos/nuevo' as never)}
      />
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md, paddingBottom: espaciado.sm },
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
    contenido: { padding: espaciado.xl, paddingTop: espaciado.sm },
    syncFila: { marginBottom: espaciado.md },
    hero: { marginBottom: espaciado.lg, padding: espaciado.lg },
    heroEtiqueta: { color: tema.heroTextoSuave, ...tipografia.etiqueta, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, ...tipografia.display, fontWeight: '800', marginTop: 4 },
    heroMeta: { color: tema.heroTextoSuave, ...tipografia.cuerpo, marginTop: 6 },
    filtrosBloque: { gap: espaciado.xs, marginBottom: espaciado.md },
    chipsFila: { flexDirection: 'row', gap: espaciado.sm },
    chipsScroll: { gap: espaciado.sm, paddingRight: espaciado.xxl },
    filtroChip: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 38,
    },
    filtroChipFlex: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
    filtroChipScroll: { paddingHorizontal: 14 },
    filtroChipTexto: { ...tipografia.cuerpo, fontSize: 12, fontWeight: '700' },
    rangoFila: { flexDirection: 'row', gap: espaciado.sm, marginBottom: espaciado.lg },
    rangoBoton: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      padding: espaciado.md,
    },
    rangoEtiqueta: { color: tema.textoSecundario, ...tipografia.etiqueta },
    rangoValor: { color: tema.textoPrincipal, fontWeight: '700', marginTop: 4 },
    aviso: {
      borderLeftWidth: 4,
      borderRadius: radios.md,
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    avisoTexto: { fontWeight: '600' },
    tarjeta: {
      borderRadius: radios.lg,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: espaciado.lg,
    },
    tarjetaFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
    tarjetaDatos: { flex: 1 },
    concepto: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    meta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 4 },
    tarjetaDerecha: { alignItems: 'flex-end', gap: 4 },
    monto: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    montoAnulado: { color: tema.textoSecundario, textDecorationLine: 'line-through' },
    chip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    chipTexto: { fontSize: 11, fontWeight: '800' },
  });
}
