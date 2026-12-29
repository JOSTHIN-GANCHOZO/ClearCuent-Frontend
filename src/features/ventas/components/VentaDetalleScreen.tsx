import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ESTADOS_CUOTA, ESTADOS_VENTA, TEXTO_SYNC, TIPOS_PAGO } from '@/features/ventas/estadoVenta';
import { useVentaDetalleViewModel } from '@/features/ventas/hooks/useVentaDetalleViewModel';
import { resolverUrlImagenApi } from '@/services/comprobanteImagen.service';
import { Boton } from '@/shared/components/ui/Boton';
import { Campo } from '@/shared/components/ui/Campo';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { ModalImagenAmpliada } from '@/shared/components/ui/ModalImagenAmpliada';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

const FRECUENCIAS: Record<'semanal' | 'quincenal' | 'mensual', string> = {
  semanal: 'Semanal',
  quincenal: 'Cada 15 días',
  mensual: 'Mensual',
};

type ApartadoDetalle = 'datos' | 'items' | 'pagos' | 'cuotas';

const APARTADOS: { id: ApartadoDetalle; etiqueta: string }[] = [
  { id: 'datos', etiqueta: 'Datos' },
  { id: 'items', etiqueta: 'Ítems' },
  { id: 'pagos', etiqueta: 'Pagos y saldo' },
  { id: 'cuotas', etiqueta: 'Cuotas' },
];

// RF-19 CA3/RF-24: detalle común de contado y crédito; secciones según modalidad.
export function VentaDetalleScreen({ ventaId }: { ventaId: string }) {
  const vm = useVentaDetalleViewModel(ventaId);
  const { tema, sombra, movimientoReducido } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [apartadoActivo, setApartadoActivo] = useState<ApartadoDetalle>('datos');
  const [modalAnular, setModalAnular] = useState(false);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [comprobanteAmpliado, setComprobanteAmpliado] = useState<string | null>(null);
  const indicePrevioRef = useRef(0);
  const direccionRef = useRef(1);
  const [opacidadContenido] = useState(() => new Animated.Value(1));
  const [desplazamientoContenido] = useState(() => new Animated.Value(0));
  const animContenidoRef = useRef<Animated.CompositeAnimation | null>(null);
  const detalle = vm.detalle;

  const seleccionarApartado = useCallback(
    (nuevo: ApartadoDetalle) => {
      if (nuevo === apartadoActivo) return;
      const nuevoIndice = APARTADOS.findIndex((a) => a.id === nuevo);
      direccionRef.current = nuevoIndice >= indicePrevioRef.current ? 1 : -1;
      indicePrevioRef.current = nuevoIndice;
      setApartadoActivo(nuevo);
    },
    [apartadoActivo],
  );

  useEffect(() => {
    animContenidoRef.current?.stop();
    if (movimientoReducido) {
      opacidadContenido.setValue(1);
      desplazamientoContenido.setValue(0);
      return;
    }
    opacidadContenido.setValue(0);
    desplazamientoContenido.setValue(direccionRef.current * 10);
    const anim = Animated.parallel([
      Animated.timing(opacidadContenido, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(desplazamientoContenido, {
        toValue: 0,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    animContenidoRef.current = anim;
    anim.start();
    return () => anim.stop();
  }, [apartadoActivo, desplazamientoContenido, movimientoReducido, opacidadContenido]);

  // RF-19 CA3: volver conserva los filtros de la lista (misma instancia de la pantalla).
  const volver = useCallback(() => router.back(), []);
  const gestoVolver = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_evento, gesto) =>
          gesto.dx < -40 && Math.abs(gesto.dx) > Math.abs(gesto.dy) * 1.25,
        onPanResponderRelease: (_evento, gesto) => {
          if (gesto.dx < -80 && Math.abs(gesto.dx) > Math.abs(gesto.dy) * 1.25) volver();
        },
      }),
    [volver],
  );

  if (vm.cargando && !detalle) {
    return <CargaPantalla titulo="Cargando detalle de venta" />;
  }

  if (vm.error) {
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
        <View style={styles.estado}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            No pudimos cargar el detalle.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Reintentar</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={volver} style={styles.volverEnlace}>
            <Text style={styles.volverTexto}>Volver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (vm.noEncontrado || !detalle) {
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
        <View style={styles.estado}>
          <Text accessibilityRole="header" style={styles.vacioTitulo}>
            No encontramos esta venta
          </Text>
          <Pressable accessibilityRole="button" onPress={volver} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Volver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const estado = ESTADOS_VENTA[detalle.estado];
  const esCredito = detalle.modalidad === 'credito';
  const apartadoVisible = !esCredito && apartadoActivo === 'cuotas' ? 'datos' : apartadoActivo;
  const codigo = detalle.codigoComprobante ?? detalle.codigoProvisional;
  const esProvisional = !detalle.codigoComprobante && !!detalle.codigoProvisional;

  return (
    <SafeAreaView style={styles.segura}>
      <Halos />
      <View style={styles.encabezado}>
        <Pressable
          accessibilityHint="También puedes deslizar hacia la izquierda sobre el contenido para volver a ventas."
          accessibilityLabel="Volver a ventas"
          accessibilityRole="button"
          onPress={volver}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <Text style={styles.volverFlecha}>‹</Text>
          <Text style={styles.volverTexto}>Ventas</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.titulo}>
          Detalle de venta
        </Text>
        {!vm.online ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · datos guardados en el dispositivo</Text>
          </View>
        ) : null}
      </View>

      <TarjetaHero estilo={styles.hero}>
        <View style={styles.heroFila}>
          <Text style={styles.heroModalidad}>{esCredito ? 'A crédito' : 'Al contado'}</Text>
          <View style={[styles.estadoChip, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
            <Text style={[styles.estadoChipTexto, { color: tema.heroTexto }]}>{estado.texto}</Text>
          </View>
        </View>
        <Text style={styles.heroEtiqueta}>Total</Text>
        <Text style={styles.heroMonto}>{formatearDinero(detalle.total)}</Text>
        <View style={styles.heroSync}>
          <Text
            style={[
              styles.heroSyncEstado,
              detalle.estadoSync === 'error' && styles.heroSyncError,
            ]}
          >
            {TEXTO_SYNC[detalle.estadoSync]}
          </Text>
          {detalle.estadoSync === 'error' && detalle.motivoSync ? (
            <Text style={styles.heroSyncMotivo}>{detalle.motivoSync}</Text>
          ) : null}
          {detalle.estadoSync === 'error' && vm.online ? (
            <Pressable
              accessibilityRole="button"
              disabled={vm.reintentandoSync}
              onPress={() => void vm.reintentarSincronizacion()}
              style={styles.heroReintentarSync}
            >
              <Text style={styles.heroReintentarSyncTexto}>
                {vm.reintentandoSync ? 'Sincronizando...' : 'Reintentar sincronización'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </TarjetaHero>

      <ScrollView
        horizontal
        contentContainerStyle={styles.apartados}
        showsHorizontalScrollIndicator={false}
        style={styles.apartadosScroll}
      >
        {APARTADOS.filter((apartado) => apartado.id !== 'cuotas' || esCredito).map((apartado) => {
          const activo = apartadoVisible === apartado.id;
          return (
            <Pressable
              key={apartado.id}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              onPress={() => seleccionarApartado(apartado.id)}
              style={({ pressed }) => [
                styles.apartadoBoton,
                activo && styles.apartadoBotonActivo,
                pressed && styles.apartadoPresionado,
              ]}
            >
              <Text style={[styles.apartadoTexto, activo && styles.apartadoTextoActivo]}>
                {apartado.etiqueta}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.detallePane} {...gestoVolver.panHandlers}>
        <ScrollView
          contentContainerStyle={styles.contenido}
          showsVerticalScrollIndicator={false}
          style={styles.detalleScroll}
        >
          <Animated.View
            style={{
              opacity: opacidadContenido,
              transform: [{ translateX: desplazamientoContenido }],
            }}
          >
          {apartadoVisible === 'datos' ? (
            <>
              <Text style={styles.seccion}>Datos de la venta</Text>
              <View style={styles.tarjeta}>
                <Fila estilos={styles} etiqueta="Código">
                  <Text style={styles.valor}>
                    {codigo ?? 'Sin código'}
                    {esProvisional ? <Text style={styles.valorMeta}> · provisional</Text> : null}
                  </Text>
                </Fila>
                <Fila estilos={styles} etiqueta="Fecha">
                  <Text style={styles.valor}>{formatearFechaVisible(detalle.fecha)}</Text>
                </Fila>
                <Fila estilos={styles} etiqueta="Cliente">
                  <Text style={styles.valor}>{detalle.clienteNombre ?? 'Sin cliente'}</Text>
                </Fila>
                <Fila estilos={styles} etiqueta="Modalidad">
                  <Text style={styles.valor}>{esCredito ? 'A crédito' : 'Al contado'}</Text>
                </Fila>
                <Fila estilos={styles} etiqueta="Estado">
                  <Text style={styles.valor}>{estado.texto}</Text>
                </Fila>
                {detalle.motivoAnulacion ? (
                  <Fila estilos={styles} etiqueta="Motivo de anulación">
                    <Text style={styles.valor}>{detalle.motivoAnulacion}</Text>
                  </Fila>
                ) : null}
              </View>
              {detalle.estado !== 'anulada' ? (
                <View style={{ marginTop: espaciado.md }}>
                  <Boton
                    onPress={() => {
                      vm.setErrorAnular(null);
                      setModalAnular(true);
                    }}
                    titulo="Anular venta"
                    variante="peligro"
                  />
                </View>
              ) : null}
            </>
          ) : null}

          {apartadoVisible === 'items' ? (
            <>
              <Text style={styles.seccion}>Ítems de la venta</Text>
              <View style={styles.tarjeta}>
                {detalle.items.length === 0 ? (
                  <Text style={styles.vacioTexto}>No hay ítems registrados.</Text>
                ) : (
                  detalle.items.map((item) => (
                    <View key={item.id} style={styles.itemFila}>
                      <View style={styles.itemDatos}>
                        <Text style={styles.itemConcepto}>{item.concepto}</Text>
                        <Text style={styles.itemMeta}>
                          {item.cantidad} × {formatearDinero(item.precioUnitario)} por unidad
                        </Text>
                      </View>
                      <Text style={styles.itemSubtotal}>
                        {formatearDinero(item.cantidad * item.precioUnitario)}
                      </Text>
                    </View>
                  ))
                )}
                <View style={styles.totalFila}>
                  <Text style={styles.totalEtiqueta}>Total de la venta</Text>
                  <Text style={styles.totalMonto}>{formatearDinero(detalle.total)}</Text>
                </View>
              </View>
            </>
          ) : null}

          {apartadoVisible === 'pagos' ? (
            <>
              <Text style={styles.seccion}>Pagos y saldo</Text>
              <View style={styles.tarjeta}>
                {detalle.pagos.length === 0 ? (
                  <Text style={styles.vacioTexto}>Sin pagos registrados.</Text>
                ) : (
                  detalle.pagos.map((pago) => (
                    <View key={pago.id} style={styles.pagoFila}>
                      <View style={styles.itemDatos}>
                        <Text style={styles.itemConcepto}>{TIPOS_PAGO[pago.tipo]}</Text>
                        <Text style={styles.itemMeta}>
                          {formatearFechaVisible(pago.fecha)} ·{' '}
                          {pago.metodoPago === 'transferencia' ? 'Transferencia' : 'Efectivo'}
                        </Text>
                        {pago.referencia && pago.metodoPago === 'transferencia' ? (
                          <Text style={styles.itemMeta}>Ref. {pago.referencia}</Text>
                        ) : null}
                        {pago.comprobanteImagenUrl && pago.metodoPago === 'transferencia' ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                              setComprobanteAmpliado(resolverUrlImagenApi(pago.comprobanteImagenUrl))
                            }
                            style={styles.comprobanteChip}
                          >
                            <Text style={styles.comprobanteChipTexto}>Ver foto del comprobante</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.itemSubtotal}>{formatearDinero(pago.monto)}</Text>
                    </View>
                  ))
                )}
                <View style={styles.resumenPago}>
                  <View style={styles.totalFila}>
                    <Text style={styles.totalEtiqueta}>Pagado</Text>
                    <Text style={styles.totalMonto}>{formatearDinero(detalle.pagado)}</Text>
                  </View>
                  <View style={styles.totalFila}>
                    <Text style={styles.totalEtiqueta}>Saldo pendiente</Text>
                    <Text style={[styles.totalMonto, styles.saldoMonto]}>
                      {formatearDinero(detalle.saldo)}
                    </Text>
                  </View>
                </View>
              </View>
            </>
          ) : null}

          {apartadoVisible === 'cuotas' && esCredito ? (
            <>
              <Text style={styles.seccion}>Plan de cuotas</Text>
              <View style={styles.tarjeta}>
                <View style={styles.resumenCuotas}>
                  <View style={styles.resumenCuotaDato}>
                    <Text style={styles.etiquetaDato}>Número de cuotas</Text>
                    <Text style={styles.valor}>{detalle.numeroCuotas ?? detalle.cuotas.length}</Text>
                  </View>
                  <View style={styles.resumenCuotaDato}>
                    <Text style={styles.etiquetaDato}>Frecuencia</Text>
                    <Text style={styles.valor}>
                      {detalle.frecuencia ? FRECUENCIAS[detalle.frecuencia] : 'No definida'}
                    </Text>
                  </View>
                </View>
                {detalle.cuotas.length === 0 ? (
                  <Text style={styles.vacioTexto}>Sin cronograma disponible.</Text>
                ) : (
                  <View style={styles.listaCuotas}>
                    {detalle.cuotas.map((cuota) => {
                      const estadoCuota =
                        detalle.estado === 'anulada'
                          ? { texto: 'Anulada', color: tema.error }
                          : ESTADOS_CUOTA[cuota.estado];
                      return (
                        <View key={cuota.id} style={styles.cuotaTarjeta}>
                          <View style={styles.cuotaCabecera}>
                            <Text style={styles.cuotaNumero}>Cuota {cuota.numero}</Text>
                            <View style={[styles.cuotaEstado, { borderColor: estadoCuota.color }]}>
                              <Text style={[styles.cuotaEstadoTexto, { color: estadoCuota.color }]}>
                                {estadoCuota.texto}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.cuotaVencimiento}>
                            Vence el {formatearFechaVisible(cuota.fechaVencimiento)}
                          </Text>
                          <View style={styles.cuotaMontos}>
                            <View>
                              <Text style={styles.etiquetaDato}>Monto</Text>
                              <Text style={styles.cuotaMonto}>{formatearDinero(cuota.monto)}</Text>
                            </View>
                            <View style={styles.cuotaPagado}>
                              <Text style={styles.etiquetaDato}>Pagado</Text>
                              <Text style={styles.cuotaMonto}>{formatearDinero(cuota.montoPagado)}</Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </>
          ) : null}

          {apartadoVisible === 'pagos' ? (
            <View style={styles.acciones}>
              <Pressable
                accessibilityRole="button"
                onPress={() => empujarRutaUnica(router, ('/ventas/' + detalle.id + '/comprobante') as never)}
                style={({ pressed }) => [styles.secundario, pressed && { opacity: 0.75 }]}
              >
                <Text style={styles.secundarioTexto}>Ver comprobante</Text>
              </Pressable>
              {esCredito && detalle.estado !== 'anulada' ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => empujarRutaUnica(router, ('/abonos/' + detalle.id + '/registrar') as never)}
                    style={({ pressed }) => [
                      styles.principal,
                      sombra.media,
                      pressed && { backgroundColor: tema.primarioFuerte },
                    ]}
                  >
                    <Text style={styles.principalTexto}>Registrar abono</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => empujarRutaUnica(router, ('/abonos/' + detalle.id) as never)}
                    style={({ pressed }) => [styles.secundario, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={styles.secundarioTexto}>Ver abonos</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}
          </Animated.View>
        </ScrollView>
      </View>

      <HojaInferior
        onCerrar={() => setModalAnular(false)}
        titulo="Anular venta"
        visible={modalAnular}
      >
        <Text style={{ color: tema.textoSecundario, marginBottom: espaciado.md }}>
          La venta quedará como anulada, se anularán sus abonos vigentes y se cancelarán sus recordatorios pendientes.
        </Text>
        <Campo
          accessibilityLabel="Motivo de anulación de la venta"
          error={vm.errorAnular ?? undefined}
          etiqueta="Motivo obligatorio"
          maxLength={500}
          multiline
          onChangeText={setMotivoAnulacion}
          placeholder="Ej. Venta duplicada o error en el registro"
          value={motivoAnulacion}
        />
        <View style={{ marginTop: espaciado.md }}>
          <Boton
            cargando={vm.anulando}
            onPress={() => {
              void vm.anularVenta(motivoAnulacion).then((ok) => {
                if (ok) {
                  setModalAnular(false);
                  setMotivoAnulacion('');
                }
              });
            }}
            titulo="Confirmar anulación"
            variante="peligro"
          />
        </View>
      </HojaInferior>

      <ModalImagenAmpliada
        onCerrar={() => setComprobanteAmpliado(null)}
        titulo="Comprobante de transferencia"
        uri={comprobanteAmpliado}
        visible={comprobanteAmpliado !== null}
      />
    </SafeAreaView>
  );
}

function Fila({
  etiqueta,
  children,
  estilos,
}: {
  etiqueta: string;
  children: ReactNode;
  estilos: ReturnType<typeof crearEstilos>;
}) {
  return (
    <View style={estilos.filaDato}>
      <Text style={estilos.etiquetaDato}>{etiqueta}</Text>
      {children}
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    encabezado: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm },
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
    volverFlecha: { color: tema.primario, fontSize: 25, fontWeight: '500', lineHeight: 28 },
    volverTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    titulo: {
      color: tema.textoPrincipal,
      ...tipografia.titulo,
      fontWeight: '800',
      letterSpacing: -0.5,
      marginTop: 8,
    },
    chipOffline: {
      alignSelf: 'flex-start',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.pill,
      marginTop: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    chipOfflineTexto: { color: tema.advertencia, fontSize: 11, fontWeight: '700' },
    hero: { marginHorizontal: espaciado.xl, marginTop: espaciado.md, padding: espaciado.lg },
    heroFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    heroModalidad: { color: tema.heroTextoSuave, ...tipografia.cuerpo, fontWeight: '700' },
    estadoChip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    estadoChipTexto: { fontSize: 12, fontWeight: '700' },
    heroEtiqueta: { color: tema.heroTextoSuave, ...tipografia.cuerpo, fontWeight: '700', marginTop: 8 },
    heroMonto: {
      color: tema.heroTexto,
      ...tipografia.display,
      fontWeight: '800',
      letterSpacing: -0.6,
      marginTop: 1,
    },
    heroSync: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.15)',
      borderRadius: radios.pill,
      marginTop: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    heroSyncEstado: { color: tema.heroTexto, fontSize: 12, fontWeight: '800' },
    heroSyncError: { color: '#FFE0DC' },
    heroSyncMotivo: { color: '#FFE0DC', fontSize: 11, fontWeight: '600', marginTop: 2 },
    heroReintentarSync: {
      marginTop: 6,
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255, 255, 255, 0.2)',
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    heroReintentarSyncTexto: { color: tema.heroTexto, fontSize: 11, fontWeight: '700' },
    apartadosScroll: { flexGrow: 0, marginTop: espaciado.sm },
    apartados: { alignItems: 'center', gap: 8, paddingHorizontal: espaciado.xl, paddingVertical: 4 },
    apartadoBoton: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 14,
    },
    apartadoBotonActivo: { backgroundColor: tema.primario, borderColor: tema.primario },
    apartadoPresionado: { opacity: 0.78 },
    apartadoTexto: { color: tema.textoSecundario, ...tipografia.cuerpo, fontWeight: '700' },
    apartadoTextoActivo: { color: '#FFFFFF' },
    detallePane: { flex: 1 },
    detalleScroll: { flex: 1 },
    contenido: { paddingBottom: espaciado.xxhuge, paddingHorizontal: espaciado.xl, paddingTop: espaciado.xs },
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      marginBottom: 10,
      marginTop: espaciado.md,
    },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    filaDato: {
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      paddingVertical: 9,
    },
    etiquetaDato: { color: tema.textoSecundario, fontSize: 12, fontWeight: '700' },
    valor: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '600', marginTop: 3 },
    valorMeta: { color: tema.textoSecundario, fontWeight: '600' },
    itemFila: {
      alignItems: 'center',
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      paddingVertical: 12,
    },
    itemDatos: { flex: 1 },
    itemConcepto: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '700' },
    itemMeta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 3 },
    itemSubtotal: { color: tema.primarioFuerte, ...tipografia.cuerpoGrande, fontWeight: '800' },
    pagoFila: {
      alignItems: 'center',
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      paddingVertical: 12,
    },
    totalFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: 11,
    },
    totalEtiqueta: { color: tema.textoSecundario, fontSize: 14, fontWeight: '700' },
    totalMonto: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '800' },
    resumenPago: {
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      marginTop: 8,
      paddingTop: 2,
    },
    saldoMonto: { color: tema.primarioFuerte },
    resumenCuotas: {
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      paddingBottom: 12,
    },
    resumenCuotaDato: { flex: 1 },
    listaCuotas: { gap: 10, paddingTop: 10 },
    cuotaTarjeta: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      padding: 12,
    },
    cuotaCabecera: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
    },
    cuotaNumero: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '800' },
    cuotaEstado: { borderRadius: radios.pill, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 4 },
    cuotaEstadoTexto: { fontSize: 11, fontWeight: '800' },
    cuotaVencimiento: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 7 },
    cuotaMontos: {
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 10,
      paddingTop: 9,
    },
    cuotaPagado: { alignItems: 'flex-end' },
    cuotaMonto: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '700', marginTop: 3 },
    acciones: { gap: 10, marginTop: espaciado.xl },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
    },
    principalTexto: { color: '#FFFFFF', ...tipografia.cuerpoGrande, fontWeight: '800' },
    secundario: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 50,
    },
    secundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    estado: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: espaciado.xxxl },
    estadoTexto: { color: tema.textoSecundario, marginTop: 10 },
    error: { color: tema.error, ...tipografia.cuerpo, marginTop: 6 },
    reintentar: { justifyContent: 'center', marginTop: espaciado.md, minHeight: 44 },
    reintentarTexto: { color: tema.primario, fontWeight: '700' },
    volverEnlace: { justifyContent: 'center', marginTop: espaciado.sm, minHeight: 44 },
    vacioTitulo: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800' },
    vacioTexto: { color: tema.textoSecundario, ...tipografia.cuerpo, paddingVertical: 8 },
    comprobanteChip: { alignSelf: 'flex-start', marginTop: 4 },
    comprobanteChipTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
  });
}
