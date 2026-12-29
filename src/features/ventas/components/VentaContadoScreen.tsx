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
import { PasoCobroContado } from '@/features/ventas/components/PasoCobroContado';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import { useVentaContadoViewModel } from '@/features/ventas/hooks/useVentaContadoViewModel';
import { IconoExito } from '@/shared/components/IconoExito';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { EncabezadoPantalla } from '@/shared/components/ui/Encabezado';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { empujarRutaUnica } from '@/shared/navegacion';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const TITULOS = ['Cliente', 'Productos', 'Cobro'] as const;

// RF-16: Venta al contado en 3 pasos (Cliente -> Productos -> Cobro y revisión) con cliente obligatorio.
export function VentaContadoScreen({ clienteInicial }: { clienteInicial?: string }) {
  const vm = useVentaContadoViewModel(clienteInicial);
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
    (destino: 1 | 2 | 3) => {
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
      if (tipo === 'confirmar' && (!vm.puedeConfirmar || vm.guardando || vm.resultado === 'exito')) {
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
    [animacionModal, reducirMovimiento, vm.guardando, vm.puedeConfirmar, vm.resultado],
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
      irAPaso((vm.paso - 1) as 1 | 2);
      return;
    }
    intentarSalir();
  }, [intentarSalir, irAPaso, salirAVentas, vm]);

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
        : vm.puedeConfirmar;

  const mensajeFaltante = useMemo(() => {
    if (puedeAvanzar) return null;
    if (vm.paso === 1) return 'Elige o crea un cliente para continuar.';
    if (vm.paso === 2) return 'Agrega al menos un producto válido para continuar.';
    if (vm.paso === 3) {
      if (!vm.metodoPago) return 'Elige efectivo o transferencia para continuar.';
      if (vm.metodoPago === 'efectivo' && vm.dineroRecibido < vm.total) {
        return vm.dineroRecibido === 0
          ? 'Ingresa lo recibido o elige Exacto.'
          : `Faltan ${formatearDinero(vm.total - vm.dineroRecibido)}.`;
      }
    }
    return null;
  }, [puedeAvanzar, vm.dineroRecibido, vm.metodoPago, vm.paso, vm.total]);

  const ocultandoPorBusqueda = vm.paso === 1 && busquedaActiva;
  const ocultandoPorTeclado = tecladoAbierto || ocultandoPorBusqueda;
  const escalaModal = animacionModal.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1],
  });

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
              <Text style={styles.exitoLbl}>Total pagado</Text>
              <Text style={styles.exitoSaldo}>{formatearDinero(reg.total)}</Text>
            </View>
            <View style={styles.exitoFila}>
              <Text style={styles.exitoLbl}>Método</Text>
              <Text style={styles.exitoVal}>
                {reg.metodoPago === 'efectivo' ? 'Efectivo' : 'Transferencia'}
              </Text>
            </View>
            {reg.cambio > 0 ? (
              <View style={styles.exitoFila}>
                <Text style={styles.exitoLbl}>Cambio entregado</Text>
                <Text style={styles.exitoVal}>{formatearDinero(reg.cambio)}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.exitoEstadoSync}>
            {reg.guardadaOffline
              ? 'Guardada en este dispositivo. Se sincronizará cuando vuelva la conexión.'
              : 'Guardada y pagada en tu historial de ventas.'}
          </Text>

          <View style={styles.exitoAcciones}>
            {reg.id ? (
              <Boton
                onPress={() => router.replace(`/ventas/${reg.id}/comprobante` as never)}
                titulo="Ver comprobante"
              />
            ) : null}
            <Boton onPress={vm.reiniciarNuevaVenta} titulo="Nueva venta" variante="secundario" />
            <Boton compacto onPress={salirAVentas} titulo="Finalizar" variante="fantasma" />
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
            <EncabezadoPantalla onAtras={manejarVolverCabecera} titulo="Venta al contado" />

            {!vm.online ? (
              <View style={styles.chipOffline}>
                <Text style={styles.chipOfflineTexto}>
                  Sin conexión · se guardará en este dispositivo
                </Text>
              </View>
            ) : null}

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
                {!ocultandoPorBusqueda ? (
                  <Text style={styles.preguntaCliente}>¿A quién le vendes?</Text>
                ) : null}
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
                    vm.seleccionarCliente(id);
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
              <>
                <PasoCobroContado
                  cambioEfectivo={vm.cambioEfectivo}
                  cliente={clienteSeleccionado}
                  comprobanteUri={vm.comprobanteUri}
                  dineroRecibido={vm.dineroRecibido}
                  faltanteEfectivo={vm.faltanteEfectivo}
                  items={vm.items}
                  metodoPago={vm.metodoPago}
                  onAplicarExacto={vm.aplicarMontoExacto}
                  onCambiarComprobanteUri={vm.setComprobanteUri}
                  onCambiarDineroRecibido={vm.cambiarDineroRecibido}
                  onCambiarMetodo={vm.setMetodoPago}
                  onCambiarReferencia={vm.setReferencia}
                  onEditarCliente={() => vm.iniciarEdicionDesdeRevision(1)}
                  onEditarProductos={() => vm.iniciarEdicionDesdeRevision(2)}
                  reducirMovimiento={reducirMovimiento}
                  referencia={vm.referencia}
                  total={vm.total}
                  usoExacto={vm.usoExacto}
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
                  onPress={vm.guardarEdicionDesdeRevision}
                  titulo="Guardar y volver al cobro"
                />
                <Boton
                  compacto
                  onPress={vm.cancelarEdicionDesdeRevision}
                  titulo="Cancelar cambios"
                  variante="fantasma"
                />
              </>
            ) : vm.paso < 3 ? (
              <>
                <Boton
                  deshabilitado={!puedeAvanzar}
                  onPress={() => irAPaso((vm.paso + 1) as 2 | 3)}
                  titulo={vm.paso === 1 ? 'Continuar a productos' : 'Continuar al cobro'}
                />
                {vm.paso > 1 || vm.tieneCambios ? (
                  <Boton
                    compacto
                    onPress={intentarSalir}
                    titulo="Descartar borrador"
                    variante="fantasma"
                  />
                ) : null}
              </>
            ) : (
              <>
                <Boton
                  cargando={vm.guardando}
                  deshabilitado={!vm.puedeConfirmar || vm.guardando}
                  onPress={() => abrirModal('confirmar')}
                  titulo={vm.guardando ? 'Registrando venta…' : 'Revisar cobro'}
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
                : '¿Registrar esta venta al contado?'}
            </Text>

            {modalActivo === 'descartar' ? (
              <Text style={styles.modalTexto}>
                Se perderán los datos del borrador y la venta no se registrará.
              </Text>
            ) : (
              <View style={styles.modalResumen}>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>Cliente</Text>
                  <Text style={styles.modalVal}>{clienteSeleccionado?.nombre ?? 'Cliente'}</Text>
                </View>
                <View style={styles.modalResumenFila}>
                  <Text style={styles.modalLbl}>Total de la venta</Text>
                  <Text style={styles.modalValDestacado}>{formatearDinero(vm.total)}</Text>
                </View>
                {vm.metodoPago === 'efectivo' ? (
                  <>
                    <View style={styles.modalResumenFila}>
                      <Text style={styles.modalLbl}>Efectivo recibido</Text>
                      <Text style={styles.modalVal}>{formatearDinero(vm.dineroRecibido)}</Text>
                    </View>
                    <View style={styles.modalResumenFila}>
                      <Text style={styles.modalLbl}>Cambio a entregar</Text>
                      <Text style={styles.modalValDestacado}>
                        {formatearDinero(vm.cambioEfectivo)}
                      </Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.modalResumenFila}>
                      <Text style={styles.modalLbl}>Método</Text>
                      <Text style={styles.modalVal}>Transferencia</Text>
                    </View>
                    {vm.referencia.trim() ? (
                      <View style={styles.modalResumenFila}>
                        <Text style={styles.modalLbl}>Referencia</Text>
                        <Text style={styles.modalVal}>{vm.referencia.trim()}</Text>
                      </View>
                    ) : null}
                  </>
                )}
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
                  titulo={
                    vm.guardando
                      ? 'Registrando venta…'
                      : vm.metodoPago === 'transferencia'
                        ? `Recibí ${formatearDinero(vm.total)} · Registrar venta`
                        : 'Registrar venta'
                  }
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
    preguntaCliente: { ...tipografia.subtitulo, color: tema.textoPrincipal, fontWeight: '800' },
    pie: {
      backgroundColor: tema.superficie,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      gap: 8,
      padding: espaciado.md,
    },
    resumenPie: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800', textAlign: 'center' },
    ayudaFaltante: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600', textAlign: 'center' },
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
    exitoTitulo: { ...tipografia.titulo, color: tema.textoPrincipal, fontWeight: '800', textAlign: 'center' },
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
  });
}
