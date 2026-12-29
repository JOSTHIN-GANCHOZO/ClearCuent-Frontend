import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CarritoCredito } from '@/features/ventas/components/CarritoCredito';
import { PasoCondicionesCredito } from '@/features/ventas/components/PasoCondicionesCredito';
import { PasoRevisionCredito } from '@/features/ventas/components/PasoRevisionCredito';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { IconoExito } from '@/shared/components/IconoExito';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { EncabezadoPantalla } from '@/shared/components/ui/Encabezado';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaCorta } from '@/shared/fechas';
import { empujarRutaUnica } from '@/shared/navegacion';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const TITULOS = ['Cliente', 'Productos', 'Crédito', 'Revisión'] as const;

type Props = { clienteInicial?: string };

// RF-17 / RF-18: flujo rediseñado en 4 pasos Cliente -> Productos -> Crédito -> Revisión.
export function VentaCreditoScreen({ clienteInicial }: Props) {
  const vm = useVentaCreditoViewModel(clienteInicial);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const { width } = useWindowDimensions();
  const pantallaEstrecha = width < 360;

  const [opacidadPaso] = useState(() => new Animated.Value(1));
  const [desplazamientoPaso] = useState(() => new Animated.Value(0));
  const [animacionModal] = useState(() => new Animated.Value(0));
  const [animacionExito] = useState(() => new Animated.Value(0));

  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const [tecladoAbierto, setTecladoAbierto] = useState(false);
  const [modalActivo, setModalActivo] = useState<'descartar' | 'confirmar' | null>(null);
  const saliendoRef = useRef(false);

  useEffect(() => {
    const eventoMostrar = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const eventoOcultar = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(eventoMostrar, () => setTecladoAbierto(true));
    const s2 = Keyboard.addListener(eventoOcultar, () => setTecladoAbierto(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducirMovimiento);
    const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducirMovimiento);
    return () => s.remove();
  }, []);

  useEffect(() => {
    if (vm.resultado !== 'exito') return;
    animacionExito.setValue(reducirMovimiento ? 1 : 0);
    if (!reducirMovimiento) {
      Animated.timing(animacionExito, {
        toValue: 1,
        duration: 360,
        useNativeDriver: true,
      }).start();
    }
  }, [animacionExito, reducirMovimiento, vm.resultado]);

  const irAPaso = useCallback(
    (destino: number) => {
      Keyboard.dismiss();
      setBusquedaActiva(false);
      const direccion = destino >= vm.paso ? 1 : -1;

      if (reducirMovimiento) {
        vm.setPaso(destino);
        return;
      }

      Animated.parallel([
        Animated.timing(opacidadPaso, { toValue: 0, duration: 100, useNativeDriver: true }),
        Animated.timing(desplazamientoPaso, {
          toValue: -20 * direccion,
          duration: 100,
          useNativeDriver: true,
        }),
      ]).start(() => {
        vm.setPaso(destino);
        desplazamientoPaso.setValue(20 * direccion);
        Animated.parallel([
          Animated.timing(opacidadPaso, { toValue: 1, duration: 140, useNativeDriver: true }),
          Animated.timing(desplazamientoPaso, {
            toValue: 0,
            duration: 150,
            useNativeDriver: true,
          }),
        ]).start();
      });
    },
    [desplazamientoPaso, opacidadPaso, reducirMovimiento, vm],
  );

  const salirAVentas = useCallback(() => {
    if (saliendoRef.current) return;
    saliendoRef.current = true;
    router.replace('/ventas' as never);
  }, []);

  const abrirModal = useCallback(
    (tipo: 'descartar' | 'confirmar') => {
      if (tipo === 'confirmar' && (!vm.validacion.success || vm.guardando || vm.resultado === 'exito')) {
        return;
      }
      Keyboard.dismiss();
      animacionModal.setValue(reducirMovimiento ? 1 : 0);
      setModalActivo(tipo);
      if (!reducirMovimiento) {
        Animated.spring(animacionModal, {
          friction: 9,
          tension: 110,
          toValue: 1,
          useNativeDriver: true,
        }).start();
      }
    },
    [animacionModal, reducirMovimiento, vm.guardando, vm.resultado, vm.validacion.success],
  );

  const cerrarModal = useCallback(
    (alCerrar?: () => void) => {
      const completar = () => {
        setModalActivo(null);
        alCerrar?.();
      };
      if (reducirMovimiento) {
        completar();
        return;
      }
      Animated.timing(animacionModal, {
        duration: 140,
        toValue: 0,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) completar();
      });
    },
    [animacionModal, reducirMovimiento],
  );

  const intentarSalir = useCallback(() => {
    if (vm.resultado === 'exito') {
      salirAVentas();
      return;
    }
    if (vm.editandoDesdeRevision) {
      vm.cancelarEdicionDesdeRevision();
      return;
    }
    if (vm.tieneCambios) {
      abrirModal('descartar');
      return;
    }
    salirAVentas();
  }, [abrirModal, salirAVentas, vm]);

  const manejarVolverCabecera = useCallback(() => {
    if (vm.resultado === 'exito') {
      salirAVentas();
      return;
    }
    if (vm.editandoDesdeRevision) {
      vm.cancelarEdicionDesdeRevision();
      return;
    }
    if (vm.paso > 1) {
      irAPaso(vm.paso - 1);
      return;
    }
    intentarSalir();
  }, [intentarSalir, irAPaso, salirAVentas, vm]);

  // Botón físico atrás de Android unificado con la cabecera.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (modalActivo) {
        cerrarModal();
        return true;
      }
      manejarVolverCabecera();
      return true;
    });
    return () => sub.remove();
  }, [cerrarModal, manejarVolverCabecera, modalActivo]);

  const confirmarVenta = () => {
    void vm.confirmar();
    cerrarModal();
  };

  const clienteSeleccionado = useMemo(
    () => vm.clientes.find((c) => c.id === vm.clienteId),
    [vm.clienteId, vm.clientes],
  );

  const totalUnidades = useMemo(
    () => vm.items.reduce((acc, it) => acc + it.cantidad, 0),
    [vm.items],
  );

  const resumenProductosPie = useMemo(() => {
    const nProd = vm.items.length;
    const lblProd = `${nProd} ${nProd === 1 ? 'producto' : 'productos'}`;
    if (totalUnidades !== nProd && totalUnidades > 0) {
      return `${lblProd} (${totalUnidades} uds.) · Total ${formatearDinero(vm.total)}`;
    }
    return `${lblProd} · Total ${formatearDinero(vm.total)}`;
  }, [totalUnidades, vm.items.length, vm.total]);

  const itemsValidos =
    vm.items.length > 0 &&
    vm.items.every((item) => item.concepto.trim() && item.cantidad > 0 && item.precioUnitario > 0);

  const puedeAvanzar =
    vm.paso === 1
      ? Boolean(vm.clienteId)
      : vm.paso === 2
        ? itemsValidos
        : vm.validacion.success;

  const mensajeFaltante = useMemo(() => {
    if (puedeAvanzar) return null;
    if (vm.paso === 1) return 'Selecciona un cliente para continuar.';
    if (vm.paso === 2) return 'Agrega al menos un producto válido para continuar.';
    if (vm.paso === 3) {
      if (vm.conPagoInicial && vm.pagoInicial > 0 && !vm.metodoPago) {
        return 'Selecciona el método del pago inicial.';
      }
      if (vm.total > 0 && vm.pagoInicial >= vm.total) {
        return 'Ajusta el pago inicial para dejar saldo a crédito.';
      }
      return 'Revisa las condiciones del crédito para continuar.';
    }
    return null;
  }, [puedeAvanzar, vm.conPagoInicial, vm.metodoPago, vm.pagoInicial, vm.paso, vm.total]);

  const ocultandoPorBusqueda = vm.paso === 1 && busquedaActiva;
  const ocultandoPorTeclado = tecladoAbierto || ocultandoPorBusqueda;
  const escalaModal = animacionModal.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1],
  });

  // Pantalla de resultado tras guardado exitoso (sin riesgo de reabrir confirmación)
  if (vm.resultado === 'exito' && vm.ventaRegistrada) {
    const reg = vm.ventaRegistrada;
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
        <View style={styles.exitoContenedor}>
          <Animated.View
            style={[
              styles.exitoCirculo,
              {
                opacity: animacionExito,
                transform: [
                  {
                    scale: animacionExito.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.85, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <IconoExito color={tema.exito} />
          </Animated.View>

          <Text accessibilityRole="header" style={styles.exitoTitulo}>
            Venta registrada
          </Text>
          <Text style={styles.exitoCliente}>{reg.clienteNombre}</Text>

          <View style={styles.exitoTarjeta}>
            <View style={styles.exitoFila}>
              <Text style={styles.exitoLbl}>Total de la venta</Text>
              <Text style={styles.exitoVal}>{formatearDinero(reg.total)}</Text>
            </View>
            <View style={styles.exitoFila}>
              <Text style={styles.exitoLbl}>Recibido hoy</Text>
              <Text style={styles.exitoVal}>{formatearDinero(reg.recibidoHoy)}</Text>
            </View>
            <View style={styles.exitoFila}>
              <Text style={styles.exitoLbl}>Saldo pendiente</Text>
              <Text style={styles.exitoSaldo}>{formatearDinero(reg.saldoPendiente)}</Text>
            </View>
          </View>

          <Text style={styles.exitoEstadoSync}>
            {reg.guardadaOffline
              ? 'Guardada en este dispositivo. Se sincronizará cuando vuelva la conexión.'
              : 'Guardada y lista en tu historial de ventas.'}
          </Text>

          <View style={styles.exitoAcciones}>
            {reg.id ? (
              <Boton
                onPress={() => router.replace(`/ventas/${reg.id}/comprobante` as never)}
                titulo="Ver comprobante"
              />
            ) : null}
            <Boton onPress={salirAVentas} titulo="Finalizar" variante="secundario" />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        {!ocultandoPorTeclado ? (
          <View style={styles.encabezado}>
            <EncabezadoPantalla
              onAtras={manejarVolverCabecera}
              titulo="Venta a crédito"
            />

            {!vm.online ? (
              <View style={styles.chipOffline}>
                <Text style={styles.chipOfflineTexto}>
                  Sin conexión · se guardará en este dispositivo
                </Text>
              </View>
            ) : null}

            {/* Progreso adaptativo */}
            {pantallaEstrecha ? (
              <View
                accessibilityLabel={`Paso ${vm.paso} de ${TITULOS.length}`}
                style={styles.progresoEstrecho}
              >
                <Text style={styles.progresoEstrechoTxt}>
                  Paso {vm.paso} de {TITULOS.length} · {TITULOS[vm.paso - 1]}
                </Text>
                <View style={styles.barraFinaFondo}>
                  <View
                    style={[
                      styles.barraFinaRelleno,
                      { width: `${(vm.paso / TITULOS.length) * 100}%` },
                    ]}
                  />
                </View>
              </View>
            ) : (
              <View
                accessibilityLabel={`Paso ${vm.paso} de ${TITULOS.length}`}
                style={styles.progresoFila}
              >
                {TITULOS.map((titulo, indice) => {
                  const completado = indice + 1 < vm.paso;
                  const actual = indice + 1 === vm.paso;
                  return (
                    <View
                      key={titulo}
                      accessibilityState={{ selected: actual }}
                      style={styles.progresoEtapa}
                    >
                      <View style={styles.progresoLineaFila}>
                        <View
                          style={[
                            styles.progresoLinea,
                            indice < vm.paso && styles.progresoLineaActiva,
                            indice === 0 && styles.progresoLineaOculta,
                          ]}
                        />
                        <View
                          style={[
                            styles.progresoNodo,
                            completado && styles.progresoNodoCompletado,
                            actual && styles.progresoNodoActual,
                          ]}
                        >
                          <Text
                            style={[
                              styles.progresoNumero,
                              completado && styles.progresoNumeroCompletado,
                              actual && styles.progresoNumeroActual,
                            ]}
                          >
                            {completado ? '✓' : indice + 1}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.progresoLinea,
                            indice + 1 < vm.paso && styles.progresoLineaActiva,
                            indice === TITULOS.length - 1 && styles.progresoLineaOculta,
                          ]}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.progresoEtiqueta, actual && styles.progresoEtiquetaActual]}
                      >
                        {titulo}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Contexto compacto del cliente desde Paso 2 */}
            {vm.paso >= 2 && clienteSeleccionado ? (
              <View style={styles.clienteChip}>
                <Text numberOfLines={1} style={styles.clienteChipTxt}>
                  Cliente: <Text style={styles.clienteChipNombre}>{clienteSeleccionado.nombre}</Text>
                </Text>
                {!vm.editandoDesdeRevision ? (
                  <Pressable accessibilityRole="button" onPress={() => irAPaso(1)}>
                    <Text style={styles.clienteChipCambiar}>Cambiar</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <Animated.View
          style={[
            styles.flex,
            {
              opacity: opacidadPaso,
              transform: [{ translateX: desplazamientoPaso }],
            },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.contenido}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {vm.paso === 1 ? (
              <>
                <SelectorClienteVenta
                  busqueda={vm.busqueda}
                  cargando={vm.cargandoClientes}
                  clienteId={vm.clienteId}
                  clientes={vm.clientes}
                  error={vm.errorClientes}
                  onBlurBusqueda={() => setBusquedaActiva(false)}
                  onBuscar={vm.buscar}
                  onCrear={() => empujarRutaUnica(router, '/clientes/nuevo?volverAVenta=1')}
                  onFocusBusqueda={() => setBusquedaActiva(true)}
                  onReintentar={() => void vm.cargarClientes()}
                  onSeleccionar={(id) => {
                    vm.setClienteId(id);
                    Keyboard.dismiss();
                    setBusquedaActiva(false);
                  }}
                  permitirCrear={!ocultandoPorBusqueda}
                />
              </>
            ) : null}

            {vm.paso === 2 ? (
              <CarritoCredito
                eliminadoReciente={vm.eliminadoReciente}
                items={vm.items}
                onActualizar={vm.actualizarItem}
                onAgregar={vm.agregarItem}
                onDeshacerEliminacion={vm.deshacerEliminacion}
                onLimpiarEliminado={vm.limpiarEliminadoReciente}
                onQuitar={vm.quitarItem}
                onReemplazar={vm.setItems}
                reducirMovimiento={reducirMovimiento}
              />
            ) : null}

            {vm.paso === 3 ? (
              <PasoCondicionesCredito
                avisoRevision={vm.avisoRevision}
                comprobanteUri={vm.comprobanteUri}
                conPagoInicial={vm.conPagoInicial}
                cronograma={vm.cronograma}
                fechaPrimeraCuota={vm.fechaPrimeraCuota}
                frecuencia={vm.frecuencia}
                hoyNegocio={vm.hoyNegocio}
                metodoPago={vm.metodoPago}
                numeroCuotas={vm.numeroCuotas}
                onActivarPagoInicial={vm.activarPagoInicial}
                onCambiarComprobanteUri={vm.setComprobanteUri}
                onCambiarFechaPrimeraCuota={vm.setFechaPrimeraCuota}
                onCambiarFrecuencia={vm.setFrecuencia}
                onCambiarMetodoPago={vm.setMetodoPago}
                onCambiarNumeroCuotas={vm.setNumeroCuotas}
                onCambiarPagoInicial={vm.setPagoInicial}
                onCambiarReferencia={vm.setReferencia}
                onPasarAContado={() => router.replace('/ventas/nueva-contado' as never)}
                pagoInicial={vm.pagoInicial}
                referencia={vm.referencia}
                total={vm.total}
                zonaHoraria={vm.zonaHoraria}
              />
            ) : null}

            {vm.paso === 4 ? (
              <>
                <PasoRevisionCredito
                  cliente={clienteSeleccionado}
                  cronograma={vm.cronograma}
                  frecuencia={vm.frecuencia}
                  items={vm.items}
                  metodoPago={vm.metodoPago}
                  numeroCuotas={vm.numeroCuotas}
                  onEditarCliente={() => vm.iniciarEdicionDesdeRevision(1)}
                  onEditarCredito={() => vm.iniciarEdicionDesdeRevision(3)}
                  onEditarProductos={() => vm.iniciarEdicionDesdeRevision(2)}
                  pagoInicial={vm.pagoInicial}
                  reducirMovimiento={reducirMovimiento}
                  total={vm.total}
                />
                {vm.resultado === 'error' ? (
                  <Text accessibilityLiveRegion="assertive" style={styles.error}>
                    No pudimos registrar la venta localmente. Tus datos siguen aquí para reintentar.
                  </Text>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </Animated.View>

        {!ocultandoPorTeclado ? (
          <View style={styles.pie}>
            {vm.paso === 2 && vm.items.length > 0 ? (
              <Text style={styles.resumenPie}>{resumenProductosPie}</Text>
            ) : null}
            {mensajeFaltante ? <Text style={styles.ayudaFaltante}>{mensajeFaltante}</Text> : null}

            {vm.editandoDesdeRevision ? (
              <>
                <Boton
                  deshabilitado={!puedeAvanzar}
                  onPress={() => vm.guardarEdicionDesdeRevision()}
                  titulo="Guardar y volver al resumen"
                />
                <Boton
                  compacto
                  onPress={() => vm.cancelarEdicionDesdeRevision()}
                  titulo="Cancelar cambios"
                  variante="fantasma"
                />
              </>
            ) : vm.paso < 4 ? (
              <>
                <Boton
                  deshabilitado={!puedeAvanzar}
                  onPress={() => irAPaso(vm.paso + 1)}
                  titulo={
                    vm.paso === 1
                      ? 'Continuar a productos'
                      : vm.paso === 2
                        ? 'Continuar a crédito'
                        : 'Revisar venta'
                  }
                />
                <Boton
                  compacto
                  onPress={intentarSalir}
                  titulo="Descartar borrador"
                  variante="fantasma"
                />
              </>
            ) : (
              <>
                <Boton
                  cargando={vm.guardando}
                  deshabilitado={!vm.validacion.success || vm.guardando}
                  onPress={() => abrirModal('confirmar')}
                  titulo={vm.guardando ? 'Registrando venta…' : 'Confirmar venta a crédito'}
                />
                <Boton
                  compacto
                  onPress={intentarSalir}
                  titulo="Descartar borrador"
                  variante="fantasma"
                />
              </>
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {modalActivo ? (
        <Animated.View style={[styles.modalFondo, { opacity: animacionModal }]}>
          <Animated.View
            accessibilityViewIsModal
            style={[styles.modal, { transform: [{ scale: escalaModal }] }]}
          >
            <View
              style={[
                styles.modalIcono,
                modalActivo === 'confirmar' && styles.modalIconoConfirmacion,
              ]}
            >
              <IconoLinea
                color={modalActivo === 'confirmar' ? tema.primario : tema.error}
                nombre={modalActivo === 'confirmar' ? 'venta' : 'info'}
                size={24}
              />
            </View>

            <Text accessibilityRole="header" style={styles.modalTitulo}>
              {modalActivo === 'descartar'
                ? '¿Descartar esta venta?'
                : `¿Registrar la venta a crédito de ${clienteSeleccionado?.nombre ?? 'este cliente'}?`}
            </Text>

            {modalActivo === 'descartar' ? (
              <Text style={styles.modalTexto}>
                Se perderán los datos del borrador y la venta no se registrará.
              </Text>
            ) : (
              <View style={styles.modalResumen}>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>Total de la venta</Text>
                  <Text style={styles.modalVal}>{formatearDinero(vm.total)}</Text>
                </View>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>Recibido hoy</Text>
                  <Text style={styles.modalVal}>
                    {formatearDinero(vm.pagoInicial)}
                    {vm.pagoInicial > 0 && vm.metodoPago ? ` en ${vm.metodoPago}` : ''}
                  </Text>
                </View>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>Queda por cobrar</Text>
                  <Text style={styles.modalValDestacado}>
                    {formatearDinero(Math.max(0, vm.total - vm.pagoInicial))}
                  </Text>
                </View>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>
                    {vm.numeroCuotas === 1 ? 'Vencimiento' : 'Primer vencimiento'}
                  </Text>
                  <Text style={styles.modalVal}>{formatearFechaCorta(vm.fechaPrimeraCuota)}</Text>
                </View>
              </View>
            )}

            {modalActivo === 'descartar' ? (
              <>
                <Boton onPress={() => cerrarModal()} titulo="Seguir editando" />
                <Boton
                  onPress={() => cerrarModal(salirAVentas)}
                  titulo="Sí, descartar"
                  variante="peligro"
                />
              </>
            ) : (
              <>
                <Boton
                  cargando={vm.guardando}
                  deshabilitado={vm.guardando}
                  onPress={confirmarVenta}
                  titulo={vm.guardando ? 'Registrando venta…' : 'Registrar venta'}
                />
                <Boton
                  onPress={() => cerrarModal()}
                  titulo="Volver a revisar"
                  variante="secundario"
                />
              </>
            )}
          </Animated.View>
        </Animated.View>
      ) : null}
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    flex: { flex: 1 },
    encabezado: {
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      gap: 8,
      paddingHorizontal: espaciado.md,
      paddingVertical: 10,
    },
    cabeceraTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    volver: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 48, minWidth: 72 },
    volverPresionado: { opacity: 0.7 },
    volverChevron: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, fontSize: 14, fontWeight: '700' },
    titulo: { color: tema.textoPrincipal, fontSize: 17, fontWeight: '800' },
    cabeceraSpacer: { minWidth: 72 },
    chipOffline: {
      alignSelf: 'flex-start',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipOfflineTexto: { color: tema.advertencia, fontSize: 12, fontWeight: '700' },
    progresoEstrecho: { gap: 6 },
    progresoEstrechoTxt: { color: tema.primario, fontSize: 13, fontWeight: '800' },
    barraFinaFondo: {
      backgroundColor: tema.bordeSuave,
      borderRadius: 999,
      height: 5,
      overflow: 'hidden',
    },
    barraFinaRelleno: { backgroundColor: tema.primario, height: '100%' },
    progresoFila: { flexDirection: 'row', justifyContent: 'space-between' },
    progresoEtapa: { alignItems: 'center', flex: 1, gap: 4 },
    progresoLineaFila: { alignItems: 'center', flexDirection: 'row', width: '100%' },
    progresoLinea: { backgroundColor: tema.bordeSuave, flex: 1, height: 2 },
    progresoLineaActiva: { backgroundColor: tema.primario },
    progresoLineaOculta: { backgroundColor: 'transparent' },
    progresoNodo: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: 999,
      borderWidth: 1.5,
      height: 24,
      justifyContent: 'center',
      width: 24,
    },
    progresoNodoCompletado: { backgroundColor: tema.exitoFondo, borderColor: tema.primario },
    progresoNodoActual: { backgroundColor: tema.primario, borderColor: tema.primario },
    progresoNumero: { color: tema.textoSecundario, fontSize: 11, fontWeight: '800' },
    progresoNumeroCompletado: { color: tema.primario },
    progresoNumeroActual: { color: tema.heroTexto },
    progresoEtiqueta: { color: tema.textoSecundario, fontSize: 11, fontWeight: '600' },
    progresoEtiquetaActual: { color: tema.primario, fontWeight: '800' },
    clienteChip: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.md,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    clienteChipTxt: { color: tema.textoSecundario, flex: 1, fontSize: 13 },
    clienteChipNombre: { color: tema.textoPrincipal, fontWeight: '800' },
    clienteChipCambiar: { color: tema.primario, fontSize: 13, fontWeight: '800', marginLeft: 8 },
    contenido: { gap: espaciado.sm, padding: espaciado.md, paddingBottom: 140 },
    pie: {
      backgroundColor: tema.superficie,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      gap: 8,
      padding: espaciado.md,
    },
    resumenPie: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800', textAlign: 'center' },
    ayudaFaltante: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600', textAlign: 'center' },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 16,
    },
    principalTexto: { color: tema.heroTexto, fontSize: 16, fontWeight: '800' },
    deshabilitado: { opacity: 0.45 },
    secundarioPie: { alignItems: 'center', justifyContent: 'center', minHeight: 40 },
    secundarioPieTxt: { color: tema.textoSecundario, fontSize: 14, fontWeight: '700' },
    error: { color: tema.error, fontSize: 13, fontWeight: '700', textAlign: 'center' },
    modalFondo: {
      alignItems: 'center',
      backgroundColor: tema.overlay,
      bottom: 0,
      justifyContent: 'center',
      left: 0,
      padding: espaciado.lg,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    modal: {
      backgroundColor: tema.superficie,
      borderRadius: radios.xl,
      gap: 12,
      maxWidth: 400,
      padding: espaciado.lg,
      width: '100%',
    },
    modalIcono: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: tema.errorFondo,
      borderRadius: 999,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    modalIconoConfirmacion: { backgroundColor: tema.exitoFondo },
    modalTitulo: {
      ...tipografia.subtitulo,
      color: tema.textoPrincipal,
      fontWeight: '800',
      textAlign: 'center',
    },
    modalTexto: { color: tema.textoSecundario, fontSize: 14, lineHeight: 20, textAlign: 'center' },
    modalResumen: {
      backgroundColor: tema.superficieSecundaria,
      borderRadius: radios.lg,
      gap: 8,
      padding: 12,
    },
    modalResumenFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    modalLbl: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    modalVal: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700' },
    modalValDestacado: { color: tema.primario, fontSize: 15, fontWeight: '800' },
    modalPrincipal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 48,
    },
    modalPrincipalTexto: { color: tema.heroTexto, fontSize: 15, fontWeight: '800' },
    modalSecundario: {
      alignItems: 'center',
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
    },
    modalSecundarioTexto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    modalPeligro: {
      alignItems: 'center',
      backgroundColor: tema.error,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 48,
    },
    modalPeligroTexto: { color: tema.heroTexto, fontSize: 15, fontWeight: '800' },
    exitoContenedor: {
      alignItems: 'center',
      flex: 1,
      gap: 14,
      justifyContent: 'center',
      padding: espaciado.lg,
    },
    exitoCirculo: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 76,
      justifyContent: 'center',
      width: 76,
    },
    exitoTitulo: { ...tipografia.titulo, color: tema.textoPrincipal, textAlign: 'center' },
    exitoCliente: { color: tema.textoSecundario, fontSize: 16, fontWeight: '700' },
    exitoTarjeta: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 10,
      padding: 16,
      width: '100%',
    },
    exitoFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    exitoLbl: { color: tema.textoSecundario, fontSize: 14 },
    exitoVal: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    exitoSaldo: { color: tema.primario, fontSize: 17, fontWeight: '800' },
    exitoEstadoSync: { color: tema.textoSecundario, fontSize: 13, textAlign: 'center' },
    exitoAcciones: { gap: 10, marginTop: 8, width: '100%' },
    exitoSecundario: {
      alignItems: 'center',
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
    },
    exitoSecundarioTxt: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
  });
}
