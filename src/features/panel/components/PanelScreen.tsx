import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  findNodeHandle,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuotaAtencion } from '@/db/panel.repository';
import { usePanelViewModel } from '@/features/panel/hooks/usePanelViewModel';
import {
  formatearRangoVisible,
  PERIODOS_PANEL,
  type PeriodoPanel,
} from '@/features/panel/periodos';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { colores } from '@/shared/theme/colores';

const fechaCorta = (fecha: string): string => {
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

type NombreIconoIndicador = 'venta' | 'abono' | 'egreso' | 'wallet';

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
  return (
    <View
      accessibilityLabel={`${titulo}: ${noDisponible ? 'no disponible' : formatearDinero(valor)}${detalle ? `, ${detalle}` : ''}`}
      accessible
      style={styles.tarjetaIndicador}
    >
      <View style={[styles.tarjetaIcono, noDisponible && styles.tarjetaIconoApagado]}>
        <IconoLinea
          color={noDisponible ? colores.textoApagado : colores.primario}
          nombre={icono}
          size={16}
        />
      </View>
      <Text style={styles.tarjetaTitulo}>{titulo}</Text>
      <Text style={[styles.tarjetaValor, noDisponible && styles.tarjetaNoDisponible]}>
        {noDisponible ? 'No disponible' : formatearDinero(valor)}
      </Text>
      {detalle ? <Text style={styles.tarjetaDetalle}>{detalle}</Text> : null}
    </View>
  );
}

type GrupoCuotasPanel = 'hoy' | 'proximas' | 'vencidas';

// RF-34 CA1: la lista muestra solo el grupo elegido en el resumen, para no repetir
// la misma información dos veces en pantalla.
function ListaCuotas({
  cuotas,
  tono,
  vacio,
}: {
  cuotas: CuotaAtencion[];
  tono: GrupoCuotasPanel;
  vacio: string;
}) {
  if (cuotas.length === 0) return <Text style={styles.grupoVacio}>{vacio}</Text>;
  return (
    <View style={styles.grupo}>
      {cuotas.map((cuota) => (
        <Pressable
          accessibilityHint="Abre el registro de abono para esta cuota"
          accessibilityLabel={`Cuota ${cuota.numero} de ${cuota.clienteNombre}, vence ${formatearFechaVisible(cuota.fechaVencimiento)}, saldo ${formatearDinero(cuota.saldo)}`}
          accessibilityRole="button"
          key={cuota.id}
          onPress={() => router.push(`/abonos/${cuota.ventaId}/registrar` as never)}
          style={({ pressed }) => [styles.cuota, pressed && styles.cuotaPresionada]}
        >
          <View style={styles.cuotaTexto}>
            <Text numberOfLines={1} style={styles.cuotaCliente}>
              {cuota.clienteNombre}
            </Text>
            <Text style={styles.cuotaMeta}>
              Cuota {cuota.numero} · {formatearFechaVisible(cuota.fechaVencimiento)}
            </Text>
          </View>
          <View style={styles.cuotaMontos}>
            <Text style={[styles.cuotaSaldo, tono === 'vencidas' && styles.cuotaSaldoVencida]}>
              {formatearDinero(cuota.saldo)}
            </Text>
            <Text style={styles.cuotaAccion}>Registrar abono</Text>
          </View>
          <IconoLinea color={colores.textoApagado} nombre="chevron" size={18} />
        </Pressable>
      ))}
    </View>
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
  const vm = usePanelViewModel();
  const { altura } = useBarraInferior();
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);
  const [grupoCuotas, setGrupoCuotas] = useState<GrupoCuotasPanel>('hoy');
  const [grupoTocado, setGrupoTocado] = useState(false);
  const tituloRef = useRef<number | null | undefined>(null);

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
  // Antes de que la persona elija, se abre el grupo más urgente con cuotas.
  const grupoActivo: GrupoCuotasPanel = grupoTocado
    ? grupoCuotas
    : ((['vencidas', 'hoy', 'proximas'] as const).find(
        (clave) => vm.cuotas[clave].length > 0,
      ) ?? grupoCuotas);
  const sinDatos =
    vm.indicadores.ventas === 0 &&
    vm.indicadores.cobrado === 0 &&
    vm.indicadores.deuda === 0 &&
    totalCuotas === 0;

  return (
    <SafeAreaView edges={['top']} style={styles.segura}>
      <ScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: Math.max(28, altura + 20) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cabecera}>
          <View style={styles.tituloGrupo}>
            <View style={styles.riel} />
            <View style={styles.tituloTexto}>
              <Text
                accessibilityRole="header"
                ref={(elemento) => {
                  tituloRef.current = findNodeHandle(elemento);
                }}
                style={styles.titulo}
              >
                Panel
              </Text>
              <Text style={styles.subtitulo}>Resumen de tu negocio</Text>
            </View>
            <Pressable
              accessibilityLabel="Ver historial de movimientos"
              accessibilityRole="button"
              onPress={() => router.push('/panel/historial' as never)}
              style={({ pressed }) => [styles.botonHistorial, pressed && styles.botonPresionado]}
            >
              <IconoLinea color={colores.primario} nombre="reloj" size={16} />
              <Text style={styles.botonHistorialTexto}>Historial</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.periodos}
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

        {vm.periodo !== 'hoy' && !vm.errorRango ? (
          <Text style={styles.rangoResumen}>{formatearRangoVisible(vm.rango)}</Text>
        ) : null}

        {vm.periodo === 'personalizado' ? (
          <View style={styles.rangoPersonalizado}>
            <Pressable
              accessibilityLabel="Elegir fecha inicial"
              accessibilityRole="button"
              onPress={() => setMostrarDesde(true)}
              style={styles.rangoBoton}
            >
              <Text style={styles.rangoEtiqueta}>Desde</Text>
              <Text style={styles.rangoValor}>{fechaCorta(vm.personalizado.desde)}</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Elegir fecha final"
              accessibilityRole="button"
              onPress={() => setMostrarHasta(true)}
              style={styles.rangoBoton}
            >
              <Text style={styles.rangoEtiqueta}>Hasta</Text>
              <Text style={styles.rangoValor}>{fechaCorta(vm.personalizado.hasta)}</Text>
            </Pressable>
          </View>
        ) : null}

        {mostrarDesde ? (
          <DateTimePicker
            mode="date"
            onChange={(_, fecha) => {
              setMostrarDesde(Platform.OS === 'ios');
              if (fecha) {
                vm.cambiarPersonalizado({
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
                vm.cambiarPersonalizado({
                  ...vm.personalizado,
                  hasta: format(fecha, 'yyyy-MM-dd'),
                });
              }
            }}
            value={parseISO(vm.personalizado.hasta)}
          />
        ) : null}

        {vm.errorRango ? (
          <View accessibilityLiveRegion="polite" style={styles.avisoRango}>
            <Text style={styles.avisoRangoTexto}>
              La fecha inicial no puede ser posterior a la final.
            </Text>
          </View>
        ) : null}

        {vm.sincronizando ? (
          <Text accessibilityLiveRegion="polite" style={styles.syncFila}>
            Sincronizando datos…
          </Text>
        ) : vm.errorSync ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void vm.sincronizar()}
            style={styles.syncErrorFila}
          >
            <Text style={styles.syncError}>No pudimos sincronizar · Reintentar</Text>
          </Pressable>
        ) : null}

        {vm.error ? (
          <View style={styles.bloqueError}>
            <Text accessibilityLiveRegion="assertive" style={styles.error}>
              No pudimos cargar el panel.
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

        {vm.cargando && sinDatos ? (
          <View style={styles.estadoCarga}>
            <ActivityIndicator color={colores.primario} />
            <Text accessibilityLiveRegion="polite" style={styles.cargandoTexto}>
              Cargando panel…
            </Text>
          </View>
        ) : (
          <>
            {/* RF-32 CA4/CA6: tarjeta principal de dinero cobrado con el desglose
                por método dentro, para que efectivo + transferencia se lean juntos. */}
            <View style={styles.tarjetaCobrado}>
              <Text style={styles.cobradoTitulo}>Dinero cobrado</Text>
              <Text style={styles.cobradoValor}>{formatearDinero(vm.indicadores.cobrado)}</Text>
              <View style={styles.cobradoDivisor} />
              <View style={styles.cobradoMetodos}>
                <View style={styles.cobradoMetodo}>
                  <Text style={styles.cobradoEtiqueta}>Efectivo</Text>
                  <Text style={styles.cobradoMonto}>
                    {formatearDinero(vm.indicadores.efectivo)}
                  </Text>
                </View>
                <View style={styles.cobradoMetodo}>
                  <Text style={styles.cobradoEtiqueta}>Transferencia</Text>
                  <Text style={styles.cobradoMonto}>
                    {formatearDinero(vm.indicadores.transferencia)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.tarjetas}>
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
            </View>

            {/* RF-32: gastos e inversiones llegan con RF-28; se reserva el espacio
                con un aviso honesto, sin valores simulados. */}
            <View style={styles.tarjetas}>
              <TarjetaIndicador icono="egreso" noDisponible titulo="Gastos" valor={0} />
              <TarjetaIndicador icono="wallet" noDisponible titulo="Inversiones" valor={0} />
            </View>

            <View style={styles.seccionFila}>
              <IconoLinea color={colores.verdeProfundo} nombre="calendario" size={18} />
              <Text style={styles.seccion}>Cuotas pendientes</Text>
            </View>
            <View style={styles.resumenCuotas}>
              {(
                [
                  {
                    clave: 'hoy' as const,
                    etiqueta: 'Hoy',
                    cantidad: vm.cuotas.hoy.length,
                    numero: styles.resumenNumeroHoy,
                  },
                  {
                    clave: 'proximas' as const,
                    etiqueta: 'Próximas',
                    cantidad: vm.cuotas.proximas.length,
                    numero: styles.resumenNumeroProximas,
                  },
                  {
                    clave: 'vencidas' as const,
                    etiqueta: 'Vencidas',
                    cantidad: vm.cuotas.vencidas.length,
                    numero: styles.resumenNumeroVencidas,
                  },
                ]
              ).map(({ clave, etiqueta, cantidad, numero }) => {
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
                      styles.resumenCuota,
                      activo && styles.resumenCuotaActiva,
                      pressed && styles.resumenCuotaPresionada,
                    ]}
                  >
                    <Text style={[styles.resumenNumero, numero]}>{cantidad}</Text>
                    <Text style={[styles.resumenEtiqueta, activo && styles.resumenEtiquetaActiva]}>
                      {etiqueta}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ListaCuotas
              cuotas={vm.cuotas[grupoActivo]}
              tono={grupoActivo}
              vacio={VACIOS_CUOTAS[grupoActivo]}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { paddingHorizontal: 22, paddingTop: 12 },
  cabecera: { marginBottom: 16 },
  tituloGrupo: { alignItems: 'center', flexDirection: 'row' },
  tituloTexto: { flex: 1 },
  riel: {
    backgroundColor: colores.esmeralda,
    borderRadius: 3,
    height: 44,
    marginRight: 12,
    width: 5,
  },
  titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  botonHistorial: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
  },
  botonPresionado: { backgroundColor: colores.superficieSecundaria },
  botonHistorialTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  periodos: { gap: 8, paddingRight: 8 },
  rangoResumen: { color: colores.textoSecundario, fontSize: 12, marginTop: 8 },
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
  rangoPersonalizado: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  rangoBoton: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    minHeight: 56,
    paddingHorizontal: 14,
    justifyContent: 'center',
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
  syncFila: { color: colores.textoSecundario, fontSize: 12, marginTop: 12 },
  syncErrorFila: { justifyContent: 'center', marginTop: 12, minHeight: 44 },
  syncError: { color: colores.error, fontSize: 12, fontWeight: '700' },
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
  estadoCarga: { alignItems: 'center', gap: 10, paddingVertical: 48 },
  cargandoTexto: { color: colores.textoSecundario },
  tarjetas: { flexDirection: 'row', gap: 12, marginTop: 12 },
  tarjetaCobrado: {
    backgroundColor: colores.verdeProfundo,
    borderRadius: 20,
    marginTop: 18,
    padding: 18,
  },
  cobradoTitulo: { color: colores.mentaClaro, fontSize: 13, fontWeight: '700' },
  cobradoValor: {
    color: colores.superficie,
    fontSize: 30,
    fontWeight: '800',
    marginTop: 4,
  },
  cobradoDivisor: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    height: 1,
    marginTop: 14,
  },
  cobradoMetodos: { flexDirection: 'row', gap: 12, marginTop: 12 },
  cobradoMetodo: { flex: 1 },
  cobradoEtiqueta: { color: colores.mentaClaro, fontSize: 12, fontWeight: '600' },
  cobradoMonto: { color: colores.superficie, fontSize: 17, fontWeight: '800', marginTop: 2 },
  tarjetaIndicador: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    padding: 16,
  },
  tarjetaIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 10,
    height: 30,
    justifyContent: 'center',
    marginBottom: 8,
    width: 30,
  },
  tarjetaIconoApagado: { backgroundColor: colores.superficieSecundaria },
  tarjetaTitulo: { color: colores.textoSecundario, fontSize: 13, fontWeight: '700' },
  tarjetaValor: {
    color: colores.verdeProfundo,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 4,
  },
  tarjetaNoDisponible: { color: colores.textoSecundario, fontSize: 15, fontWeight: '700' },
  tarjetaDetalle: { color: colores.textoSecundario, fontSize: 11, marginTop: 4 },
  seccionFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 24 },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 18,
    fontWeight: '800',
  },
  resumenCuotas: { flexDirection: 'row', gap: 12, marginTop: 4 },
  resumenCuota: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 14,
  },
  resumenCuotaActiva: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.primario,
  },
  resumenCuotaPresionada: { backgroundColor: colores.superficieSecundaria },
  resumenNumero: { fontSize: 22, fontWeight: '800' },
  resumenNumeroHoy: { color: colores.primario },
  resumenNumeroProximas: { color: colores.advertencia },
  resumenNumeroVencidas: { color: colores.error },
  resumenEtiqueta: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600', marginTop: 4 },
  resumenEtiquetaActiva: { color: colores.verdeProfundo, fontWeight: '800' },
  grupo: { marginTop: 12 },
  grupoVacio: { color: colores.textoApagado, fontSize: 13, marginTop: 8 },
  cuota: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cuotaPresionada: { backgroundColor: colores.superficieSecundaria },
  cuotaTexto: { flex: 1 },
  cuotaCliente: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  cuotaMeta: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  cuotaMontos: { alignItems: 'flex-end' },
  cuotaSaldo: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '800' },
  cuotaSaldoVencida: { color: colores.error },
  cuotaAccion: { color: colores.primario, fontSize: 11, fontWeight: '700', marginTop: 2 },
});
