import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuotaAtencion } from '@/db/panel.repository';
import { HojaRecordatorioCuota } from '@/features/recordatorios/components/HojaRecordatorioCuota';
import { useRecordatoriosCentroViewModel } from '@/features/recordatorios/hooks/useRecordatoriosCentroViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { EstadoVacio, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

type PestanaCentro = 'pendientes' | 'historial';

const PESTAÑAS: { clave: PestanaCentro; etiqueta: string }[] = [
  { clave: 'pendientes', etiqueta: 'Por cobrar' },
  { clave: 'historial', etiqueta: 'Historial enviado' },
];

const ETIQUETA_ESTADO_REC = {
  pendiente: 'Pendiente',
  enviado: 'Enviado',
  iniciado: 'Iniciado',
  cancelado: 'Cancelado',
} as const;

// RF-34 / RF-42 / RF-43: centro de recordatorios accesible desde la campanita.
export function RecordatoriosCentroScreen() {
  const vm = useRecordatoriosCentroViewModel();
  const { tema, sombra, movimientoReducido } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [pestana, setPestana] = useState<PestanaCentro>('pendientes');
  const [cuotaSeleccionada, setCuotaSeleccionada] = useState<CuotaAtencion | null>(null);
  const [refrescoManual, setRefrescoManual] = useState(false);
  const [opacidadResultado] = useState(() => new Animated.Value(1));
  const cargaPreviaRef = useRef(vm.cargando);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  const totalPendientes =
    vm.cuotas.vencidas.length + vm.cuotas.hoy.length + vm.cuotas.proximas.length;
  const sinDatosPrevios = totalPendientes === 0 && vm.historial.length === 0;
  const cargaInicial = vm.cargando && sinDatosPrevios;

  useEffect(() => {
    const terminoCarga = cargaPreviaRef.current && !vm.cargando;
    cargaPreviaRef.current = vm.cargando;
    if (!terminoCarga && !vm.cargando) return;
    if (vm.cargando) return;
    animRef.current?.stop();
    if (movimientoReducido) {
      opacidadResultado.setValue(1);
      return;
    }
    opacidadResultado.setValue(0);
    const anim = Animated.timing(opacidadResultado, {
      toValue: 1,
      duration: 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animRef.current = anim;
    anim.start();
    return () => anim.stop();
  }, [movimientoReducido, opacidadResultado, pestana, vm.cargando]);

  const grupos: {
    titulo: string;
    items: CuotaAtencion[];
    color: string;
    fondo: string;
    etiqueta: string;
  }[] = [
    {
      titulo: 'Vencidas',
      items: vm.cuotas.vencidas,
      color: tema.error,
      fondo: tema.errorFondo,
      etiqueta: 'Vencida',
    },
    {
      titulo: 'Vencen hoy',
      items: vm.cuotas.hoy,
      color: tema.advertencia,
      fondo: tema.advertenciaFondo,
      etiqueta: 'Hoy',
    },
    {
      titulo: `Próximas (${vm.diasAntes} ${vm.diasAntes === 1 ? 'día' : 'días'})`,
      items: vm.cuotas.proximas,
      color: tema.informacion,
      fondo: tema.informacionFondo,
      etiqueta: 'Próxima',
    },
  ];

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <View style={s.cabecera}>
        <View style={s.filaCabecera}>
          <Pressable
            accessibilityLabel="Volver"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [s.volver, pressed && s.volverPresionado]}
          >
            <View style={s.volverIcono}>
              <IconoLinea color={tema.primario} nombre="chevron" size={17} />
            </View>
            <Text style={s.volverTexto}>Volver</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Configurar recordatorios"
            accessibilityRole="button"
            onPress={() => empujarRutaUnica(router, '/cuenta/recordatorios' as never)}
            style={({ pressed }) => [s.ajustesBoton, pressed && { opacity: 0.75 }]}
          >
            <IconoLinea color={tema.primario} nombre="reloj" size={17} />
            <Text style={s.ajustesTexto}>Configurar</Text>
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={s.titulo}>
          Recordatorios
        </Text>
        <Text style={s.subtitulo}>Cuotas por cobrar y avisos enviados a tus clientes.</Text>
      </View>

      <ScrollView
        contentContainerStyle={s.contenido}
        refreshControl={
          <RefreshControl
            onRefresh={() => {
              setRefrescoManual(true);
              void vm.sincronizar().finally(() => setRefrescoManual(false));
            }}
            refreshing={refrescoManual && vm.sincronizando}
            tintColor={tema.primario}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <TarjetaHero estilo={s.hero}>
          <Text style={s.heroEtiqueta}>Cuotas que requieren atención</Text>
          {cargaInicial ? (
            <View style={s.heroCargando}>
              <ActivityIndicator color={tema.heroTexto} size="small" />
              <Text style={s.heroMeta}>Consultando cuotas pendientes…</Text>
            </View>
          ) : vm.error && sinDatosPrevios ? (
            <Text style={s.heroMeta}>No pudimos verificar tus cuotas en este momento.</Text>
          ) : (
            <Animated.View style={{ opacity: opacidadResultado }}>
              <Text style={s.heroNumero}>{totalPendientes}</Text>
              <Text style={s.heroMeta}>
                {vm.cuotas.vencidas.length} vencidas · {vm.cuotas.hoy.length} hoy ·{' '}
                {vm.cuotas.proximas.length} próximas
              </Text>
            </Animated.View>
          )}
        </TarjetaHero>

        <View style={s.filaPestanas}>
          {PESTAÑAS.map(({ clave, etiqueta }) => {
            const activo = pestana === clave;
            return (
              <Pressable
                accessibilityLabel={etiqueta}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                key={clave}
                onPress={() => setPestana(clave)}
                style={({ pressed }) => [
                  s.pestanaChip,
                  {
                    backgroundColor: activo ? tema.heroInicio : tema.vidrio,
                    borderColor: activo ? 'transparent' : tema.vidrioBorde,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    s.pestanaChipTexto,
                    { color: activo ? tema.heroTexto : tema.textoPrincipal },
                  ]}
                >
                  {etiqueta}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {cargaInicial ? (
          <ListaTarjetasEsqueleto cantidad={4} />
        ) : vm.error && sinDatosPrevios ? (
          <View style={[s.avisoError, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
            <Text style={[s.avisoErrorTexto, { color: tema.error }]}>
              No pudimos cargar los recordatorios.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void vm.cargar()}
              style={s.reintentarBoton}
            >
              <Text style={[s.reintentarTexto, { color: tema.error }]}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <Animated.View style={{ opacity: opacidadResultado }}>
            {pestana === 'pendientes' ? (
              totalPendientes === 0 ? (
                <EstadoVacio
                  descripcion="No tienes cuotas vencidas ni por vencer en los próximos días."
                  icono="campana"
                  titulo="Todo al día"
                />
              ) : (
            grupos
              .filter((g) => g.items.length > 0)
              .map((grupo) => (
                <View key={grupo.titulo} style={s.grupo}>
                  <Text style={s.seccion}>{grupo.titulo}</Text>
                  {grupo.items.map((cuota) => (
                    <View
                      key={cuota.id}
                      style={[
                        s.tarjeta,
                        {
                          backgroundColor: tema.superficieElevada,
                          borderColor: tema.borde,
                          shadowColor: tema.sombra,
                        },
                        sombra.suave,
                      ]}
                    >
                      <View style={s.tarjetaTop}>
                        <View style={s.tarjetaTexto}>
                          <Text numberOfLines={1} style={s.cliente}>
                            {cuota.clienteNombre}
                          </Text>
                          <Text style={s.meta}>
                            Cuota #{cuota.numero} · Vence {formatearFechaVisible(cuota.fechaVencimiento)}
                          </Text>
                        </View>
                        <View style={s.tarjetaDerecha}>
                          <Text style={s.saldo}>{formatearDinero(cuota.saldo)}</Text>
                          <View style={[s.chip, { backgroundColor: grupo.fondo }]}>
                            <Text style={[s.chipTexto, { color: grupo.color }]}>{grupo.etiqueta}</Text>
                          </View>
                        </View>
                      </View>
                      <View style={s.acciones}>
                        <Boton
                          compacto
                          estilo={s.flex}
                          onPress={() => setCuotaSeleccionada(cuota)}
                          titulo="Recordar"
                          variante="secundario"
                        />
                        <Boton
                          compacto
                          estilo={s.flex}
                          onPress={() => empujarRutaUnica(router, `/abonos/${cuota.ventaId}/registrar` as never)}
                          titulo="Registrar abono"
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ))
          )
        ) : vm.historial.length === 0 ? (
          <EstadoVacio
            descripcion="Aquí aparecerán los recordatorios enviados por push o iniciados por WhatsApp."
            icono="reloj"
            titulo="Sin recordatorios registrados"
          />
        ) : (
          <View style={s.grupo}>
            {vm.historial.map((rec) => {
              const esWhatsapp = rec.canal === 'whatsapp';
              return (
                <Pressable
                  accessibilityRole="button"
                  key={rec.id}
                  onPress={() => empujarRutaUnica(router, `/abonos/${rec.ventaId}` as never)}
                  style={({ pressed }) => [
                    s.tarjeta,
                    {
                      backgroundColor: tema.superficieElevada,
                      borderColor: tema.borde,
                      shadowColor: tema.sombra,
                    },
                    sombra.suave,
                    pressed && { backgroundColor: tema.superficieSecundaria },
                  ]}
                >
                  <View style={s.tarjetaTop}>
                    <View style={s.tarjetaTexto}>
                      <Text numberOfLines={1} style={s.cliente}>
                        {rec.clienteNombre}
                      </Text>
                      <Text style={s.meta}>
                        Cuota #{rec.numeroCuota} · {formatearFechaVisible(rec.fechaEnvio.slice(0, 10))}
                      </Text>
                    </View>
                    <View style={s.tarjetaDerecha}>
                      <View
                        style={[
                          s.chip,
                          {
                            backgroundColor: esWhatsapp ? tema.exitoFondo : tema.informacionFondo,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.chipTexto,
                            { color: esWhatsapp ? tema.primario : tema.informacion },
                          ]}
                        >
                          {esWhatsapp ? 'WhatsApp' : 'Push'} · {ETIQUETA_ESTADO_REC[rec.estado]}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
          </Animated.View>
        )}
      </ScrollView>

      <HojaRecordatorioCuota
        clienteNombre={cuotaSeleccionada?.clienteNombre ?? 'Cliente'}
        cuotaId={cuotaSeleccionada?.id ?? null}
        onCerrar={() => {
          setCuotaSeleccionada(null);
          void vm.cargar();
        }}
        visible={cuotaSeleccionada !== null}
      />
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm, paddingBottom: espaciado.sm },
    filaCabecera: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.sm,
    },
    volver: {
      alignItems: 'center',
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
    ajustesBoton: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.pill,
      flexDirection: 'row',
      gap: 6,
      minHeight: 40,
      paddingHorizontal: 12,
    },
    ajustesTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    titulo: { color: tema.textoPrincipal, ...tipografia.tituloGrande, fontWeight: '800', letterSpacing: -0.6 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    contenido: { padding: espaciado.xl, paddingTop: espaciado.sm, paddingBottom: espaciado.xxhuge },
    hero: { marginBottom: espaciado.lg, padding: espaciado.lg },
    heroCargando: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm, marginTop: espaciado.md, minHeight: 54 },
    heroEtiqueta: { color: tema.heroTextoSuave, ...tipografia.etiqueta, fontWeight: '700' },
    heroNumero: { color: tema.heroTexto, ...tipografia.display, fontWeight: '800', marginTop: 4 },
    heroMeta: { color: tema.heroTextoSuave, ...tipografia.cuerpo, marginTop: 4 },
    avisoError: { borderLeftWidth: 4, borderRadius: radios.md, padding: espaciado.md },
    avisoErrorTexto: { fontWeight: '700' },
    reintentarBoton: { alignSelf: 'flex-start', justifyContent: 'center', marginTop: 6, minHeight: 44 },
    reintentarTexto: { fontWeight: '700' },
    filaPestanas: {
      flexDirection: 'row',
      gap: espaciado.sm,
      marginBottom: espaciado.lg,
    },
    pestanaChip: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: espaciado.lg,
    },
    pestanaChipTexto: { ...tipografia.cuerpo, fontWeight: '700' },
    grupo: { gap: espaciado.sm, marginBottom: espaciado.lg },
    seccion: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800', marginBottom: 4 },
    tarjeta: { borderRadius: radios.lg, borderWidth: 1, gap: espaciado.md, padding: espaciado.lg },
    tarjetaTop: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
    tarjetaTexto: { flex: 1 },
    cliente: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    meta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 3 },
    tarjetaDerecha: { alignItems: 'flex-end', gap: 4 },
    saldo: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    chip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 3 },
    chipTexto: { fontSize: 11, fontWeight: '700' },
    acciones: { flexDirection: 'row', gap: espaciado.sm },
    flex: { flex: 1 },
  });
}
