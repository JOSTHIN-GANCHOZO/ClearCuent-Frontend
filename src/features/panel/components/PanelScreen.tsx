import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  findNodeHandle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuotaAtencion } from '@/db/panel.repository';
import { usePanelViewModel } from '@/features/panel/hooks/usePanelViewModel';
import { HojaRecordatorioCuota } from '@/features/recordatorios/components/HojaRecordatorioCuota';
import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import {
  formatearRangoVisible,
  PERIODOS_PANEL,
  type PeriodoPanel,
} from '@/features/panel/periodos';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { empujarRutaUnica } from '@/shared/navegacion';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { ModalOperacionesPendientes } from '@/shared/components/ModalOperacionesPendientes';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { EstadoVacio, Esqueleto, IndicadorSync } from '@/shared/components/ui/Estado';
import { obtenerResumenPendientes } from '@/sync/operacionesPendientes.service';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { useAparicion } from '@/shared/hooks/useAnimaciones';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const fechaCorta = (fecha: string): string => {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

type GrupoCuotasPanel = 'hoy' | 'proximas' | 'vencidas';
type NombreIconoIndicador = 'venta' | 'abono' | 'egreso' | 'wallet';

function useEstilosPanel() {
  const { tema } = useTema();
  return useMemo(() => crearEstilos(tema), [tema]);
}

function primerNombre(nombre?: string): string | null {
  if (!nombre) return null;
  const [primero] = nombre.trim().split(/\s+/);
  return primero ? primero : null;
}

function TarjetaIndicador({
  titulo,
  valor,
  detalle,
  icono,
  noDisponible,
}: {
  titulo: string;
  valor: number;
  detalle?: string;
  icono: NombreIconoIndicador;
  noDisponible?: boolean;
}) {
  const { tema } = useTema();
  const estilos = useEstilosPanel();
  return (
    <View
      accessibilityLabel={`${titulo}: ${noDisponible ? 'no disponible' : formatearDinero(valor)}${detalle ? `, ${detalle}` : ''}`}
      accessible
      style={estilos.tarjetaIndicador}
    >
      <View style={[estilos.tarjetaIcono, noDisponible && estilos.tarjetaIconoApagado]}>
        <IconoLinea
          color={noDisponible ? tema.textoApagado : tema.primario}
          nombre={icono}
          size={15}
        />
      </View>
      <View style={estilos.tarjetaCuerpo}>
        <Text numberOfLines={1} style={estilos.tarjetaTitulo}>
          {titulo}
        </Text>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[estilos.tarjetaValor, noDisponible && estilos.tarjetaNoDisponible]}
        >
          {noDisponible ? 'No disponible' : formatearDinero(valor)}
        </Text>
        {detalle ? (
          <Text numberOfLines={2} style={estilos.tarjetaDetalle}>
            {detalle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function FilaCuota({
  cuota,
  tono,
  estilos,
  onRecordar,
}: {
  cuota: CuotaAtencion;
  tono: GrupoCuotasPanel;
  estilos: ReturnType<typeof crearEstilos>;
  onRecordar: (cuota: CuotaAtencion) => void;
}) {
  const { tema } = useTema();
  const etiqueta = tono === 'vencidas' ? 'Vencida' : tono === 'hoy' ? 'Vence hoy' : 'Próxima';
  const color =
    tono === 'vencidas' ? tema.error : tono === 'hoy' ? tema.advertencia : tema.informacion;
  const fondo =
    tono === 'vencidas'
      ? tema.errorFondo
      : tono === 'hoy'
        ? tema.advertenciaFondo
        : tema.informacionFondo;

  return (
    <Pressable
      accessibilityHint="Abre el registro de abono para esta cuota"
      accessibilityLabel={`Cuota ${cuota.numero} de ${cuota.clienteNombre}, vence ${formatearFechaVisible(cuota.fechaVencimiento)}, saldo ${formatearDinero(cuota.saldo)}`}
      accessibilityRole="button"
      onPress={() => empujarRutaUnica(router, `/abonos/${cuota.ventaId}/registrar` as never)}
      style={({ pressed }) => [estilos.cuota, pressed && estilos.cuotaPresionada]}
    >
      <View style={[estilos.cuotaAvatar, { backgroundColor: tema.exitoFondo }]}>
        <Text style={[estilos.cuotaAvatarTexto, { color: tema.primario }]}>
          {inicialesNombre(cuota.clienteNombre)}
        </Text>
      </View>
      <View style={estilos.cuotaTexto}>
        <Text numberOfLines={1} style={estilos.cuotaCliente}>
          {cuota.clienteNombre}
        </Text>
        <Text numberOfLines={1} style={estilos.cuotaMeta}>
          Cuota {cuota.numero} · {formatearFechaVisible(cuota.fechaVencimiento)}
        </Text>
      </View>
      <View style={estilos.cuotaMontos}>
        <Text style={estilos.cuotaSaldo}>{formatearDinero(cuota.saldo)}</Text>
        <View style={[estilos.cuotaEstado, { backgroundColor: fondo }]}>
          <Text style={[estilos.cuotaEstadoTexto, { color }]}>{etiqueta}</Text>
        </View>
      </View>
      <Pressable
        accessibilityLabel={`Recordar cuota ${cuota.numero} a ${cuota.clienteNombre} por WhatsApp`}
        accessibilityRole="button"
        onPress={() => onRecordar(cuota)}
        style={[estilos.botonRecordar, { backgroundColor: tema.exitoFondo }]}
      >
        <IconoLinea color={tema.primario} nombre="reloj" size={16} />
      </Pressable>
      <IconoLinea color={tema.textoApagado} nombre="chevron" size={16} />
    </Pressable>
  );
}

const VACIOS_CUOTAS: Record<GrupoCuotasPanel, string> = {
  hoy: 'No hay cuotas que vencen hoy.',
  proximas: 'No hay cuotas en los próximos días.',
  vencidas: 'No hay cuotas vencidas.',
};

// RF-32/RF-33/RF-34: panel del comerciante con indicadores, desglose por método
// y cuotas pendientes. Solo lectura local, sin gráficos (AM-16) ni egresos (RF-28).
export function PanelScreen() {
  const { tema } = useTema();
  const estilos = useEstilosPanel();
  const vm = usePanelViewModel();
  const identidad = useIdentidadPanel();
  const [modalPendientes, setModalPendientes] = useState(false);
  const [conteoPendientes, setConteoPendientes] = useState({ pendientes: 0, requierenRevision: 0, total: 0 });

  const actualizarConteoPendientes = useCallback(async () => {
    try {
      const r = await obtenerResumenPendientes();
      setConteoPendientes({
        pendientes: r.pendientes,
        requierenRevision: r.requierenRevision,
        total: r.total,
      });
    } catch {
      // No bloquear el panel si la consulta de cola aún no está lista.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => {
        void actualizarConteoPendientes();
      }, 0);
      return () => clearTimeout(t);
    }, [actualizarConteoPendientes]),
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void actualizarConteoPendientes();
    }, 0);
    return () => clearTimeout(t);
  }, [actualizarConteoPendientes, vm.sincronizando]);
  const { altura, setOculta } = useBarraInferior();
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);
  const [cuotaRecordatorio, setCuotaRecordatorio] = useState<CuotaAtencion | null>(null);
  const [grupoCuotas, setGrupoCuotas] = useState<GrupoCuotasPanel>('hoy');
  const [grupoTocado, setGrupoTocado] = useState(false);
  const tituloRef = useRef<number | null | undefined>(null);
  const entrada = useAparicion({ desdeY: -24 });
  const [heroEscala] = useState(() => new Animated.Value(0.88));
  const [heroDesplazamiento] = useState(() => new Animated.Value(-28));
  const [heroOpacidad] = useState(() => new Animated.Value(0));
  const [saludoProgreso] = useState(() => new Animated.Value(1));
  const saludoVisibleRef = useRef(true);
  const ultimoScrollYRef = useRef(0);
  const saludoAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const bloqueoScrollHastaRef = useRef(0);

  const animarSaludo = useCallback(
    (visible: boolean) => {
      if (saludoVisibleRef.current === visible) return;
      saludoVisibleRef.current = visible;
      bloqueoScrollHastaRef.current = Date.now() + 260;
      saludoAnimRef.current?.stop();
      const anim = Animated.timing(saludoProgreso, {
        toValue: visible ? 1 : 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      });
      saludoAnimRef.current = anim;
      anim.start();
    },
    [saludoProgreso],
  );

  const manejarScrollPanel = useCallback(
    (evento: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = evento.nativeEvent;
      const y = contentOffset.y;
      const delta = y - ultimoScrollYRef.current;
      ultimoScrollYRef.current = y;
      if (Date.now() < bloqueoScrollHastaRef.current) return;
      const maxScroll = contentSize.height - layoutMeasurement.height;
      if (y <= 8 || delta < -14) {
        animarSaludo(true);
      } else if (maxScroll > 110 && y > 36 && delta > 8) {
        animarSaludo(false);
      }
    },
    [animarSaludo],
  );

  const verificarTopeScroll = useCallback(
    (evento: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (evento.nativeEvent.contentOffset.y <= 8) {
        animarSaludo(true);
      }
    },
    [animarSaludo],
  );

  useFocusEffect(
    useCallback(() => {
      const frame = requestAnimationFrame(() => {
        if (tituloRef.current) AccessibilityInfo.setAccessibilityFocus(tituloRef.current);
      });
      return () => cancelAnimationFrame(frame);
    }, []),
  );

  const totalCuotas =
    vm.cuotas.hoy.length + vm.cuotas.proximas.length + vm.cuotas.vencidas.length;
  const grupoActivo: GrupoCuotasPanel = grupoTocado
    ? grupoCuotas
    : ((['vencidas', 'hoy', 'proximas'] as const).find((clave) => vm.cuotas[clave].length > 0) ??
      grupoCuotas);
  const sinDatos =
    vm.indicadores.ventas === 0 &&
    vm.indicadores.cobrado === 0 &&
    vm.indicadores.deuda === 0 &&
    totalCuotas === 0;
  const preparandoPanel = vm.cargando && sinDatos;

  useEffect(() => {
    setOculta(preparandoPanel);
    return () => setOculta(false);
  }, [preparandoPanel, setOculta]);

  useEffect(() => {
    if (preparandoPanel) return;
    const anim = Animated.parallel([
      Animated.timing(heroOpacidad, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(heroEscala, {
        toValue: 1,
        duration: 340,
        easing: Easing.out(Easing.back(1.15)),
        useNativeDriver: true,
      }),
      Animated.timing(heroDesplazamiento, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [heroDesplazamiento, heroEscala, heroOpacidad, preparandoPanel]);

  const abrirHistorial = () => empujarRutaUnica(router, '/panel/historial' as never);
  const abrirRecordatorios = () => empujarRutaUnica(router, '/recordatorios' as never);
  const nombre = primerNombre(identidad?.nombre);
  const iniciales = identidad?.nombre ? inicialesNombre(identidad.nombre) : 'CC';

  if (preparandoPanel) {
    return <CargaPantalla titulo="Preparando el panel" detalle="Cargando los datos de tu negocio." />;
  }

  return (
    <SafeAreaView edges={['top']} style={estilos.segura}>
      <Halos />
      <View style={estilos.cabeceraFija}>
        <View style={estilos.barraSuperior}>
          <Text
            accessibilityRole="header"
            ref={(elemento) => {
              tituloRef.current = findNodeHandle(elemento);
            }}
            style={estilos.eyebrow}
          >
            Panel
          </Text>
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
              style={({ pressed }) => [estilos.avatarBoton, pressed && { opacity: 0.75 }]}
            >
              <Text style={estilos.avatarTexto}>{iniciales}</Text>
            </Pressable>
          </View>
        </View>

        <Animated.View
          style={{
            maxHeight: saludoProgreso.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 76],
            }),
            opacity: saludoProgreso,
            overflow: 'hidden',
          }}
        >
          <Text style={estilos.saludo} numberOfLines={1}>
            {nombre ? `¡Hola, ${nombre}! 👋` : '¡Hola! 👋'}
          </Text>
          {identidad?.negocio ? (
            <View style={estilos.negocioFila}>
              <IconoLinea color={tema.textoSecundario} nombre="ubicacion" size={13} />
              <Text numberOfLines={1} style={estilos.negocioTexto}>
                {identidad.negocio}
              </Text>
            </View>
          ) : null}
        </Animated.View>

        <ScrollView
          contentContainerStyle={estilos.periodos}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {PERIODOS_PANEL.map(({ clave, etiqueta }) => {
            const activo = vm.periodo === clave;
            return (
              <Pressable
                accessibilityLabel={`Periodo ${etiqueta}`}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                key={clave}
                onPress={() => vm.cambiarPeriodo(clave as PeriodoPanel)}
                style={({ pressed }) => [
                  estilos.chip,
                  {
                    backgroundColor: activo ? tema.heroInicio : tema.vidrio,
                    borderColor: activo ? 'transparent' : tema.vidrioBorde,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    estilos.chipTexto,
                    { color: activo ? tema.heroTexto : tema.textoPrincipal },
                  ]}
                >
                  {etiqueta}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingBottom: Math.max(32, altura + 28) }]}
        onMomentumScrollEnd={verificarTopeScroll}
        onScroll={manejarScrollPanel}
        onScrollEndDrag={verificarTopeScroll}
        refreshControl={
          <RefreshControl
            onRefresh={() => void vm.sincronizar()}
            refreshing={vm.sincronizando}
            tintColor={tema.primario}
          />
        }
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        {vm.periodo !== 'hoy' && !vm.errorRango ? (
          <Text style={estilos.rangoResumen}>{formatearRangoVisible(vm.rango)}</Text>
        ) : null}

        {vm.periodo === 'personalizado' ? (
          <View style={estilos.rangoPersonalizado}>
            <Pressable
              accessibilityLabel="Elegir fecha inicial"
              accessibilityRole="button"
              onPress={() => setMostrarDesde(true)}
              style={estilos.rangoBoton}
            >
              <Text style={estilos.rangoEtiqueta}>Desde</Text>
              <Text style={estilos.rangoValor}>{fechaCorta(vm.personalizado.desde)}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Elegir fecha final"
              accessibilityRole="button"
              onPress={() => setMostrarHasta(true)}
              style={estilos.rangoBoton}
            >
              <Text style={estilos.rangoEtiqueta}>Hasta</Text>
              <Text style={estilos.rangoValor}>{fechaCorta(vm.personalizado.hasta)}</Text>
            </Pressable>
          </View>
        ) : null}

        {mostrarDesde ? (
          <DateTimePicker
            mode="date"
            onChange={(_, fecha) => {
              setMostrarDesde(Platform.OS === 'ios');
              if (fecha) {
                vm.cambiarPersonalizado({ ...vm.personalizado, desde: format(fecha, 'yyyy-MM-dd') });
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
                vm.cambiarPersonalizado({ ...vm.personalizado, hasta: format(fecha, 'yyyy-MM-dd') });
              }
            }}
            value={parseISO(vm.personalizado.hasta)}
          />
        ) : null}

        {vm.errorRango ? (
          <View style={estilos.avisoRango}>
            <Text style={estilos.avisoRangoTexto}>
              La fecha inicial no puede ser posterior a la final.
            </Text>
          </View>
        ) : null}

        {vm.estadoOffline && vm.estadoOffline.nivel !== 'normal' ? (
          <View
            style={[
              estilos.avisoRango,
              {
                backgroundColor:
                  vm.estadoOffline.nivel === 'bloqueado' ? tema.errorFondo : tema.advertenciaFondo,
                borderLeftColor:
                  vm.estadoOffline.nivel === 'bloqueado' ? tema.error : tema.advertencia,
                borderLeftWidth: 4,
              },
            ]}
          >
            <Text
              style={[
                estilos.avisoRangoTexto,
                {
                  color: vm.estadoOffline.nivel === 'bloqueado' ? tema.error : tema.advertencia,
                },
              ]}
            >
              {vm.estadoOffline.nivel === 'bloqueado'
                ? `Llevas ${vm.estadoOffline.diasSinSincronizar} días sin sincronizar. Sincroniza para registrar nuevas operaciones.`
                : `Llevas ${vm.estadoOffline.diasSinSincronizar} días sin sincronizar. Conéctate pronto para evitar el bloqueo al día 7.`}
            </Text>
          </View>
        ) : null}

        {vm.sincronizando || vm.errorSync || conteoPendientes.total > 0 ? (
          <View style={estilos.syncFila}>
            {(vm.sincronizando || vm.errorSync) && (
              <IndicadorSync
                estado={vm.errorSync && !vm.sincronizando ? 'error' : 'sincronizando'}
                onReintentar={() => void vm.sincronizar()}
              />
            )}
            {conteoPendientes.total > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setModalPendientes(true)}
                style={{
                  alignSelf: 'flex-start',
                  marginTop: vm.sincronizando || vm.errorSync ? 6 : 0,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor:
                    conteoPendientes.requierenRevision > 0
                      ? tema.errorFondo
                      : tema.advertenciaFondo,
                }}
              >
                <Text
                  style={{
                    color:
                      conteoPendientes.requierenRevision > 0
                        ? tema.error
                        : tema.advertencia,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {conteoPendientes.requierenRevision > 0
                    ? `Revisar pendientes (${conteoPendientes.total})`
                    : `Ver pendientes (${conteoPendientes.total})`}
                </Text>
              </Pressable>
            )}
          </View>
        ) : null}

        {vm.error ? (
          <View style={estilos.bloqueError}>
            <Text accessibilityLiveRegion="assertive" style={estilos.error}>
              No pudimos cargar el panel.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void vm.cargar()}
              style={estilos.reintentar}
            >
              <Text style={estilos.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {vm.cargando && sinDatos ? (
          <View style={estilos.estadoCarga}>
            <Text accessibilityLiveRegion="polite" style={estilos.cargandoTexto}>
              Cargando panel…
            </Text>
            <Esqueleto alto={182} radio={radios.xxl} />
            <View style={estilos.esqueletosFila}>
              <Esqueleto alto={66} radio={radios.lg} />
              <Esqueleto alto={66} radio={radios.lg} />
            </View>
          </View>
        ) : (
          <Animated.View style={entrada.estilo}>
            {/* RF-32 CA4/CA6: dinero cobrado con desglose por método en la misma tarjeta. */}
            <Animated.View
              style={{
                opacity: heroOpacidad,
                transform: [{ translateY: heroDesplazamiento }, { scale: heroEscala }],
              }}
            >
              <TarjetaHero estilo={estilos.tarjetaCobrado}>
              <View style={estilos.cobradoCabecera}>
                <View style={estilos.cobradoTituloFila}>
                  <View style={estilos.cobradoIcono}>
                    <IconoLinea color={tema.heroTexto} nombre="wallet" size={16} />
                  </View>
                  <Text style={estilos.cobradoTitulo}>Dinero cobrado</Text>
                </View>
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={estilos.cobradoPuntos}
                >
                  ⋯
                </Text>
              </View>
              <Text adjustsFontSizeToFit numberOfLines={1} style={estilos.cobradoValor}>
                {formatearDinero(vm.indicadores.cobrado)}
              </Text>
              <View style={estilos.cobradoDivisor} />
              <View style={estilos.cobradoMetodos}>
                <View style={estilos.cobradoMetodo}>
                  <Text style={estilos.cobradoEtiqueta}>Efectivo</Text>
                  <Text style={estilos.cobradoMonto}>
                    {formatearDinero(vm.indicadores.efectivo)}
                  </Text>
                </View>
                <View style={estilos.cobradoSeparador} />
                <View style={estilos.cobradoMetodo}>
                  <Text style={estilos.cobradoEtiqueta}>Transferencia</Text>
                  <Text style={estilos.cobradoMonto}>
                    {formatearDinero(vm.indicadores.transferencia)}
                  </Text>
                </View>
              </View>
            </TarjetaHero>
            </Animated.View>

            <Text style={[estilos.seccion, estilos.seccionSuelta]}>Resumen de tu negocio</Text>
            <View style={estilos.tarjetas}>
              <TarjetaIndicador
                detalle={vm.periodo === 'hoy' ? 'Hoy' : 'En el periodo'}
                icono="venta"
                titulo="Ventas"
                valor={vm.indicadores.ventas}
              />
              <TarjetaIndicador
                detalle="Deuda pendiente total"
                icono="abono"
                titulo="Por cobrar"
                valor={vm.indicadores.deuda}
              />
              <TarjetaIndicador
                detalle={vm.periodo === 'hoy' ? 'Hoy' : 'En el periodo'}
                icono="egreso"
                titulo="Gastos"
                valor={vm.indicadores.gastos ?? 0}
              />
              <TarjetaIndicador
                detalle={vm.periodo === 'hoy' ? 'Hoy' : 'En el periodo'}
                icono="wallet"
                titulo="Inversiones"
                valor={vm.indicadores.inversiones ?? 0}
              />
            </View>

            <View style={estilos.seccionFila}>
              <Text style={estilos.seccion}>Cuotas pendientes</Text>
              <Pressable
                accessibilityLabel="Ver todo el historial de movimientos"
                accessibilityRole="button"
                onPress={abrirHistorial}
                style={({ pressed }) => [estilos.verTodo, pressed && { opacity: 0.75 }]}
              >
                <Text style={estilos.verTodoTexto}>Ver todo el historial</Text>
              </Pressable>
            </View>
            <View style={estilos.resumenCuotas}>
              {[
                { clave: 'hoy' as const, etiqueta: 'Hoy', cantidad: vm.cuotas.hoy.length },
                {
                  clave: 'proximas' as const,
                  etiqueta: 'Próximas',
                  cantidad: vm.cuotas.proximas.length,
                },
                {
                  clave: 'vencidas' as const,
                  etiqueta: 'Vencidas',
                  cantidad: vm.cuotas.vencidas.length,
                },
              ].map(({ clave, etiqueta, cantidad }) => {
                const activo = grupoActivo === clave;
                return (
                  <Pressable
                    accessibilityLabel={`${etiqueta}: ${cantidad} cuota${cantidad === 1 ? '' : 's'}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activo }}
                    key={clave}
                    onPress={() => {
                      setGrupoTocado(true);
                      setGrupoCuotas(clave);
                    }}
                    style={({ pressed }) => [
                      estilos.resumenCuota,
                      {
                        backgroundColor: activo ? tema.heroInicio : tema.superficieElevada,
                        borderColor: activo ? tema.heroInicio : tema.borde,
                      },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text
                      style={[
                        estilos.resumenNumero,
                        { color: activo ? tema.heroTexto : tema.textoPrincipal },
                      ]}
                    >
                      {cantidad}
                    </Text>
                    <Text
                      style={[
                        estilos.resumenEtiqueta,
                        { color: activo ? tema.heroTextoSuave : tema.textoSecundario },
                      ]}
                    >
                      {etiqueta}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {totalCuotas === 0 ? null : (
              <View style={estilos.grupo}>
                {vm.cuotas[grupoActivo].map((cuota) => (
                  <FilaCuota
                    cuota={cuota}
                    estilos={estilos}
                    key={cuota.id}
                    onRecordar={setCuotaRecordatorio}
                    tono={grupoActivo}
                  />
                ))}
              </View>
            )}
            {totalCuotas === 0 ? (
              <EstadoVacio
                descripcion="Cuando tengas cuotas por vencer aparecerán aquí."
                icono="calendario"
                titulo={VACIOS_CUOTAS[grupoActivo]}
              />
            ) : null}
          </Animated.View>
        )}
      </ScrollView>
      <HojaRecordatorioCuota
        clienteNombre={cuotaRecordatorio?.clienteNombre ?? 'Cliente'}
        cuotaId={cuotaRecordatorio?.id ?? null}
        onCerrar={() => setCuotaRecordatorio(null)}
        visible={cuotaRecordatorio !== null}
      />
      <ModalOperacionesPendientes
        visible={modalPendientes}
        onCerrar={() => setModalPendientes(false)}
        onActualizado={async () => {
          await actualizarConteoPendientes();
          await vm.cargar();
        }}
      />
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cabeceraFija: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md },
    contenido: { paddingHorizontal: espaciado.xl },
    barraSuperior: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.sm,
    },
    eyebrow: {
      color: tema.textoSecundario,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
    },
    accionesSuperiores: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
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
    avatarBoton: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: 999,
      borderWidth: 2,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    avatarTexto: { color: tema.primario, fontSize: 12, fontWeight: '800' },
    saludo: {
      color: tema.textoPrincipal,
      fontSize: 28,
      fontWeight: '800',
      letterSpacing: -0.8,
      lineHeight: 34,
    },
    negocioFila: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
    negocioTexto: { color: tema.textoSecundario, ...tipografia.apoyo },
    periodos: { gap: espaciado.sm, marginTop: espaciado.lg, paddingRight: espaciado.xl, paddingVertical: 2 },
    chip: {
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: espaciado.lg,
    },
    chipTexto: { ...tipografia.cuerpo, fontWeight: '700' },
    rangoResumen: { color: tema.textoSecundario, ...tipografia.etiqueta, marginTop: espaciado.sm },
    rangoPersonalizado: { flexDirection: 'row', gap: 10, marginTop: espaciado.md },
    rangoBoton: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flex: 1,
      padding: 10,
    },
    rangoEtiqueta: { color: tema.textoSecundario, ...tipografia.micro, fontWeight: '700' },
    rangoValor: { color: tema.textoPrincipal, ...tipografia.cuerpo, fontWeight: '700', marginTop: 2 },
    avisoRango: {
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.md,
      marginTop: espaciado.md,
      padding: 12,
    },
    avisoRangoTexto: { color: tema.advertencia, ...tipografia.apoyo, fontWeight: '600' },
    syncFila: { marginTop: espaciado.md },
    bloqueError: {
      backgroundColor: tema.errorFondo,
      borderRadius: radios.lg,
      marginTop: espaciado.md,
      padding: espaciado.lg,
    },
    error: { color: tema.error, ...tipografia.cuerpo, fontWeight: '700' },
    reintentar: {
      alignSelf: 'flex-start',
      backgroundColor: tema.superficie,
      borderRadius: radios.md,
      marginTop: espaciado.sm,
      paddingHorizontal: espaciado.md,
      paddingVertical: espaciado.sm,
    },
    reintentarTexto: { color: tema.error, ...tipografia.etiqueta, fontWeight: '800' },
    estadoCarga: { gap: espaciado.md, marginTop: espaciado.lg },
    cargandoTexto: { color: tema.textoSecundario, ...tipografia.apoyo },
    esqueletosFila: { flexDirection: 'row', gap: espaciado.md },
    tarjetaCobrado: { marginTop: espaciado.lg, padding: espaciado.xl },
    cobradoCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    cobradoTituloFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
    cobradoIcono: {
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: radios.sm,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    cobradoTitulo: { color: tema.heroTextoSuave, ...tipografia.cuerpo, fontWeight: '700' },
    cobradoPuntos: {
      color: tema.heroTextoSuave,
      fontSize: 20,
      fontWeight: '800',
      letterSpacing: 1,
    },
    cobradoValor: {
      color: tema.heroTexto,
      fontSize: 40,
      lineHeight: 46,
      fontWeight: '800',
      letterSpacing: -1.4,
      marginTop: espaciado.md,
    },
    cobradoDivisor: {
      backgroundColor: 'rgba(255,255,255,0.22)',
      height: 1,
      marginVertical: espaciado.lg,
    },
    cobradoMetodos: { flexDirection: 'row' },
    cobradoMetodo: { flex: 1 },
    cobradoSeparador: { backgroundColor: 'rgba(255,255,255,0.22)', marginHorizontal: 12, width: 1 },
    cobradoEtiqueta: { color: tema.heroTextoSuave, ...tipografia.etiqueta, fontWeight: '600' },
    cobradoMonto: {
      color: tema.heroTexto,
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      marginTop: 2,
    },
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    seccionSuelta: { marginTop: espaciado.xxl },
    tarjetas: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: espaciado.sm,
      marginTop: espaciado.md,
    },
    tarjetaIndicador: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexBasis: '47%',
      flexDirection: 'row',
      flexGrow: 1,
      gap: espaciado.sm,
      padding: espaciado.md,
    },
    tarjetaCuerpo: { flex: 1 },
    tarjetaIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    tarjetaIconoApagado: { backgroundColor: tema.superficieSecundaria },
    tarjetaTitulo: { color: tema.textoSecundario, ...tipografia.micro, fontWeight: '700' },
    tarjetaValor: {
      color: tema.textoPrincipal,
      fontSize: 17,
      fontWeight: '800',
      letterSpacing: -0.3,
      marginTop: 1,
    },
    tarjetaNoDisponible: { color: tema.textoApagado, fontSize: 13 },
    tarjetaDetalle: { color: tema.textoApagado, fontSize: 9.5, marginTop: 1 },
    seccionFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: espaciado.xxl,
    },
    verTodo: {
      borderColor: tema.primario,
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 32,
      paddingHorizontal: espaciado.md,
    },
    verTodoTexto: { color: tema.primario, ...tipografia.etiqueta, fontWeight: '700' },
    resumenCuotas: { flexDirection: 'row', gap: espaciado.sm, marginTop: espaciado.md },
    resumenCuota: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      paddingVertical: espaciado.md,
    },
    resumenNumero: { fontSize: 20, fontWeight: '800' },
    resumenEtiqueta: { ...tipografia.micro, marginTop: 2 },
    grupo: { gap: espaciado.sm, marginTop: espaciado.md },
    cuota: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      padding: espaciado.md,
    },
    cuotaPresionada: { backgroundColor: tema.superficieSecundaria },
    cuotaAvatar: {
      alignItems: 'center',
      borderRadius: 999,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    cuotaAvatarTexto: { fontSize: 13, fontWeight: '800' },
    cuotaTexto: { flex: 1 },
    cuotaCliente: { color: tema.textoPrincipal, ...tipografia.cuerpo, fontWeight: '700' },
    cuotaMeta: { color: tema.textoSecundario, ...tipografia.micro, marginTop: 2 },
    cuotaMontos: { alignItems: 'flex-end', gap: 4 },
    cuotaSaldo: { color: tema.textoPrincipal, ...tipografia.cuerpo, fontWeight: '800' },
    cuotaEstado: { borderRadius: radios.pill, paddingHorizontal: 8, paddingVertical: 2 },
    cuotaEstadoTexto: { fontSize: 9.5, fontWeight: '700' },
    botonRecordar: {
      alignItems: 'center',
      borderRadius: radios.md,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
  });
}
