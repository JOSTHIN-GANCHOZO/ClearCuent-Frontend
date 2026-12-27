import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useVentaCreditoViewModel } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { EditorItemsVenta } from '@/features/ventas/components/EditorItemsVenta';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { SelectorMetodoPago } from '@/shared/components/SelectorMetodoPago';
import { SelectorImagenComprobante } from '@/shared/components/SelectorImagenComprobante';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

// RF-17 CA1/CA6 y RF-18: cliente, ítems, condiciones y revisión en etapas separadas.
const TITULOS = ['Cliente', 'Ítems', 'Condiciones', 'Revisión'];
const SUBTITULOS = [
  'Elige a quién le vas a fiar.',
  'Agrega los productos o servicios de la venta.',
  'Define el pago inicial y el plan de cuotas.',
  'Revisa el cronograma antes de confirmar la venta.',
];
type Props = { clienteInicial?: string };

export function VentaCreditoScreen({ clienteInicial }: Props) {
  const vm = useVentaCreditoViewModel(clienteInicial);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [opacidad] = useState(() => new Animated.Value(1));
  const [animacionModal] = useState(() => new Animated.Value(0));
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const [mostrarFecha, setMostrarFecha] = useState(false);
  const [pagoTexto, setPagoTexto] = useState('');
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const [tecladoAbierto, setTecladoAbierto] = useState(false);
  const [modalActivo, setModalActivo] = useState<'cancelar' | 'confirmar' | null>(null);

  // RF-19 CA1: tras confirmar se vuelve a Ventas; la lista se refresca al recuperar el foco.
  useEffect(() => {
    if (vm.resultado === 'exito') router.replace('/ventas' as never);
  }, [vm.resultado]);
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

  const ir = (paso: number) => {
    Keyboard.dismiss();
    setBusquedaActiva(false);
    if (reducirMovimiento) {
      vm.setPaso(paso);
      return;
    }
    Animated.timing(opacidad, { toValue: 0, duration: 100, useNativeDriver: true }).start(() => {
      vm.setPaso(paso);
      Animated.timing(opacidad, { toValue: 1, duration: 140, useNativeDriver: true }).start();
    });
  };

  const abrirModal = (tipo: 'cancelar' | 'confirmar') => {
    if (tipo === 'confirmar') {
      if (!vm.validacion.success || vm.guardando) return;
    }
    Keyboard.dismiss();
    animacionModal.setValue(reducirMovimiento ? 1 : 0);
    setModalActivo(tipo);
    if (!reducirMovimiento) {
      Animated.spring(animacionModal, {
        friction: 8,
        tension: 100,
        toValue: 1,
        useNativeDriver: true,
      }).start();
    }
  };

  const cerrarModal = (alCerrar?: () => void) => {
    const completarCierre = () => {
      setModalActivo(null);
      alCerrar?.();
    };
    if (reducirMovimiento) {
      completarCierre();
      return;
    }
    Animated.timing(animacionModal, {
      duration: 140,
      toValue: 0,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) completarCierre();
    });
  };

  const confirmarVenta = () => {
    cerrarModal(() => {
      void vm.confirmar();
    });
  };

  const cancelarVenta = () => cerrarModal(() => router.replace('/ventas' as never));

  const itemsValidos =
    vm.items.length > 0 &&
    vm.items.every((item) => item.concepto.trim() && item.cantidad > 0 && item.precioUnitario > 0);
  const puedeAvanzar =
    vm.paso === 1
      ? !!vm.clienteId
      : vm.paso === 2
        ? itemsValidos
        : vm.validacion.success;
  const errorPago =
    vm.total > 0 && vm.pagoInicial >= vm.total
      ? vm.pagoInicial === vm.total
        ? 'Para cobrar el total ahora, registra una venta al contado.'
        : 'El pago inicial no puede superar el total.'
      : null;
  const saldoFinanciar = Math.max(0, vm.total - vm.pagoInicial);
  const ocultandoPorBusqueda = vm.paso === 1 && busquedaActiva;
  const ocultandoPorTeclado = tecladoAbierto || ocultandoPorBusqueda;
  const escalaModal = animacionModal.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
  });

  return (
    <SafeAreaView style={styles.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        {!ocultandoPorTeclado ? (
        <View style={styles.encabezado}>
          <Pressable
            accessibilityLabel={vm.paso === 1 ? 'Volver a ventas' : 'Volver al paso anterior'}
            accessibilityRole="button"
            onPress={() => (vm.paso === 1 ? abrirModal('cancelar') : ir(vm.paso - 1))}
            style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
          >
            <View style={styles.volverIcono}>
              <View style={styles.volverChevron}>
                <IconoLinea color={tema.primario} nombre="chevron" size={16} />
              </View>
            </View>
            <Text style={styles.volverTexto}>
              {vm.paso === 1 ? 'Ventas' : TITULOS[vm.paso - 2]}
            </Text>
          </Pressable>
          <View style={styles.tituloFila}>
            <View style={styles.tituloTexto}>
              <Text accessibilityRole="header" style={styles.titulo}>
                Nueva venta
              </Text>
              <Text style={styles.subtitulo}>{SUBTITULOS[vm.paso - 1]}</Text>
            </View>
          </View>
          {!vm.online ? (
            <View style={styles.chipOffline}>
              <Text style={styles.chipOfflineTexto}>Sin conexión · se guardará como pendiente</Text>
            </View>
          ) : null}
          <View
            accessibilityLabel={`Paso ${vm.paso} de ${TITULOS.length}`}
            style={styles.progresoFila}
          >
            {TITULOS.map((titulo, indice) => {
              const completado = indice + 1 < vm.paso;
              const actual = indice + 1 === vm.paso;
              return (
                <View key={titulo} style={styles.progresoEtapa}>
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
                        {indice + 1}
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
                  numberOfLines={2}
                    style={[styles.progresoEtiqueta, actual && styles.progresoEtiquetaActual]}
                  >
                    {titulo}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
        ) : null}

        <Animated.View style={[styles.flex, { opacity: opacidad }]}>
          <ScrollView
            contentContainerStyle={styles.contenido}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {vm.paso === 1 ? (
              <>
                {!ocultandoPorBusqueda ? (
                  <Text style={styles.ayuda}>Busca un cliente existente o crea uno nuevo.</Text>
                ) : null}
                <SelectorClienteVenta
                  busqueda={vm.busqueda}
                  clienteId={vm.clienteId}
                  clientes={vm.clientes}
                  onBlurBusqueda={() => setBusquedaActiva(false)}
                  onBuscar={vm.buscar}
                  onCrear={() => empujarRutaUnica(router, '/clientes/nuevo?volverAVenta=1')}
                  onFocusBusqueda={() => setBusquedaActiva(true)}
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
              <>
                <Text style={styles.seccion}>Ítems de la venta</Text>
                <Text style={styles.ayuda}>Agrega al menos un renglón manual.</Text>
                <EditorItemsVenta
                  items={vm.items}
                  total={vm.total}
                  onActualizar={vm.actualizarItem}
                  onQuitar={(indice) => vm.setItems(vm.items.filter((_, i) => i !== indice))}
                  onAgregar={() =>
                    vm.setItems([...vm.items, { concepto: '', cantidad: 1, precioUnitario: 0 }])
                  }
                  onReemplazarItems={vm.setItems}
                />
              </>
            ) : null}

            {vm.paso === 3 ? (
              <>
                <Text style={styles.seccion}>Condiciones del crédito</Text>
                <View style={styles.tarjeta}>
                  <Text style={styles.tarjetaTitulo}>Pago inicial</Text>
                  <Text style={styles.etiqueta}>Monto opcional</Text>
                  <View style={styles.inputDinero}>
                    <Text
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                      style={styles.simboloDinero}
                    >
                      $
                    </Text>
                    <TextInput
                      accessibilityLabel="Pago inicial en dolares"
                      keyboardType="decimal-pad"
                      onSubmitEditing={Keyboard.dismiss}
                      onChangeText={(v) => {
                        setPagoTexto(v);
                        vm.setPagoInicial(textoACentavos(v) ?? 0);
                      }}
                      placeholder="0,00"
                      placeholderTextColor={tema.textoPlaceholder}
                      returnKeyType="done"
                      style={styles.inputDineroCampo}
                      value={pagoTexto}
                    />
                  </View>
                  {errorPago ? (
                    <Text accessibilityLiveRegion="assertive" style={styles.error}>
                      {errorPago}
                    </Text>
                  ) : null}

                  {vm.pagoInicial > 0 ? (
                    <>
                      <Text style={styles.etiqueta}>¿Cómo se realizó el pago inicial?</Text>
                      <Text style={styles.metodoAyuda}>
                        Selecciona efectivo o transferencia.
                      </Text>
                      <SelectorMetodoPago
                        obtenerAccessibilityLabel={(m) =>
                          m === 'efectivo'
                            ? 'Pago inicial realizado en efectivo'
                            : 'Pago inicial realizado por transferencia'
                        }
                        onSeleccionar={(m) => {
                          Keyboard.dismiss();
                          vm.setMetodoPago(m);
                        }}
                        valor={vm.metodoPago}
                      />
                      {!vm.metodoPago ? (
                        <Text style={styles.error}>Selecciona el método del pago inicial.</Text>
                      ) : null}
                      {vm.metodoPago === 'transferencia' ? (
                        <>
                          <Text style={styles.etiqueta}>Referencia opcional</Text>
                          <TextInput
                            accessibilityLabel="Referencia de transferencia"
                            maxLength={120}
                            onChangeText={vm.setReferencia}
                            placeholder="Ej. comprobante 1234"
                            placeholderTextColor={tema.textoPlaceholder}
                            style={styles.input}
                            value={vm.referencia}
                          />
                          <SelectorImagenComprobante
                            onCambiar={vm.setComprobanteUri}
                            uri={vm.comprobanteUri}
                          />
                        </>
                      ) : null}
                    </>
                  ) : null}
                </View>

                <View style={styles.tarjeta}>
                  <Text style={styles.tarjetaTitulo}>Plan de cuotas</Text>
                  <Text style={styles.etiqueta}>Número de cuotas</Text>
                  <View style={styles.contadorFila}>
                    <Pressable
                      accessibilityLabel="Quitar una cuota"
                      accessibilityRole="button"
                      onPress={() => vm.setNumeroCuotas(Math.max(1, vm.numeroCuotas - 1))}
                      style={styles.contadorBoton}
                    >
                      <Text style={styles.contadorSimbolo}>−</Text>
                    </Pressable>
                    <TextInput
                      accessibilityLabel="Número de cuotas"
                      keyboardType="number-pad"
                      onChangeText={(v) => vm.setNumeroCuotas(Number(v) || 0)}
                      style={styles.contadorCampo}
                      value={vm.numeroCuotas ? String(vm.numeroCuotas) : ''}
                    />
                    <Pressable
                      accessibilityLabel="Agregar una cuota"
                      accessibilityRole="button"
                      onPress={() => vm.setNumeroCuotas(Math.min(12, vm.numeroCuotas + 1))}
                      style={styles.contadorBoton}
                    >
                      <Text style={styles.contadorSimbolo}>+</Text>
                    </Pressable>
                  </View>
                  {vm.numeroCuotas < 1 || vm.numeroCuotas > 12 ? (
                    <Text style={styles.error}>Debe estar entre 1 y 12.</Text>
                  ) : null}

                  <Text style={styles.etiqueta}>Frecuencia</Text>
                  <View style={styles.opciones}>
                    {(['semanal', 'quincenal', 'mensual'] as const).map((f) => (
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: vm.frecuencia === f }}
                        key={f}
                        onPress={() => vm.setFrecuencia(f)}
                        style={[styles.opcionCompacta, vm.frecuencia === f && styles.opcionActiva]}
                      >
                        <Text style={styles.opcionTexto}>
                          {f === 'quincenal' ? 'Cada 15 días' : f}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.etiqueta}>Primera cuota</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setMostrarFecha(true)}
                    style={styles.fechaBoton}
                  >
                    <IconoLinea color={tema.primario} nombre="reloj" size={18} />
                    <Text style={styles.fechaTexto}>{vm.fechaPrimeraCuota}</Text>
                    <Text style={styles.fechaMeta}>hoy</Text>
                  </Pressable>
                  {mostrarFecha ? (
                    <DateTimePicker
                      minimumDate={new Date()}
                      mode="date"
                      onChange={(_, fecha) => {
                        setMostrarFecha(Platform.OS === 'ios');
                        if (fecha) vm.setFechaPrimeraCuota(format(fecha, 'yyyy-MM-dd'));
                      }}
                      value={parseISO(vm.fechaPrimeraCuota)}
                    />
                  ) : null}
                </View>

                <View style={styles.saldoTarjeta}>
                  <Text style={styles.saldoEtiqueta}>Saldo a financiar</Text>
                  <Text style={styles.saldoMonto}>{formatearDinero(saldoFinanciar)}</Text>
                  <Text style={styles.saldoMeta}>Sin intereses · {vm.numeroCuotas} cuotas</Text>
                </View>
              </>
            ) : null}

            {vm.paso === 4 ? (
              <>
                <TarjetaHero estilo={styles.hero}>
                  <Text style={styles.heroEtiqueta}>Total de la venta</Text>
                  <Text style={styles.heroMonto}>{formatearDinero(vm.total)}</Text>
                  <View style={styles.heroFila}>
                    <Text style={styles.heroMeta}>Inicial {formatearDinero(vm.pagoInicial)}</Text>
                    <Text style={styles.heroMeta}>Financiado {formatearDinero(saldoFinanciar)}</Text>
                  </View>
                  <View style={styles.heroChip}>
                    <Text style={styles.heroChipTexto}>
                      {vm.numeroCuotas} {vm.numeroCuotas === 1 ? 'cuota' : 'cuotas'} ·{' '}
                      {vm.frecuencia === 'quincenal' ? 'cada 15 días' : vm.frecuencia}
                    </Text>
                  </View>
                </TarjetaHero>

                <Text style={styles.seccion}>Cronograma</Text>
                {vm.cronograma.map((cuota) => (
                  <View key={cuota.numero} style={styles.cuota}>
                    <View style={styles.cuotaNumero}>
                      <Text style={styles.cuotaNumeroTexto}>{cuota.numero}</Text>
                    </View>
                    <View style={styles.cuotaDatos}>
                      <Text style={styles.tarjetaTitulo}>Cuota {cuota.numero}</Text>
                      <Text style={styles.cuotaFecha}>Vence {cuota.fechaVencimiento}</Text>
                    </View>
                    <Text style={styles.monto}>{formatearDinero(cuota.monto)}</Text>
                  </View>
                ))}

                <View style={styles.confirmacion}>
                  <IconoLinea color={tema.informacion} nombre="info" size={20} />
                  <Text style={styles.confirmar}>Revisa el resumen y confirma la venta.</Text>
                </View>
                {vm.resultado === 'exito' ? (
                  <View style={styles.exito}>
                    <Text style={styles.exitoTexto}>
                      Venta guardada · pendiente de sincronización
                    </Text>
                  </View>
                ) : null}
                {(() => {
                  const cli = vm.clientes.find((c) => c.id === vm.clienteId);
                  const saldoActual =
                    cli && 'saldoPendiente' in cli ? Number((cli as { saldoPendiente?: number }).saldoPendiente ?? 0) : 0;
                  if (
                    cli &&
                    cli.limiteCredito !== null &&
                    cli.limiteCredito !== undefined &&
                    saldoActual + vm.total > cli.limiteCredito
                  ) {
                    return (
                      <View
                        style={[
                          styles.tarjeta,
                          {
                            backgroundColor: tema.advertenciaFondo,
                            borderColor: tema.advertencia,
                          },
                        ]}
                      >
                        <Text style={[styles.tarjetaTitulo, { color: tema.advertencia }]}>
                          Límite de crédito superado
                        </Text>
                        <Text style={styles.ayuda}>
                          Límite configurado: {formatearDinero(cli.limiteCredito)}. Con esta venta la
                          deuda total sería{' '}
                          {formatearDinero(saldoActual + vm.total)}. Puedes continuar bajo tu
                          autorización.
                        </Text>
                      </View>
                    );
                  }
                  return null;
                })()}
                {vm.resultado === 'error' ? (
                  <Text style={styles.error}>
                    No se confirmó la venta. Tus datos siguen aquí para reintentar.
                  </Text>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </Animated.View>

        {!ocultandoPorTeclado ? (
        <View style={styles.pie}>
          {vm.paso < 4 ? (
            <Pressable
              accessibilityRole="button"
              disabled={!puedeAvanzar}
              onPress={() => ir(vm.paso + 1)}
              style={[styles.principal, !puedeAvanzar && styles.deshabilitado]}
            >
              <Text style={styles.principalTexto}>
                {vm.paso === 3 ? 'Ver resumen' : 'Continuar'}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={!vm.validacion.success || vm.guardando || vm.resultado === 'exito'}
              onPress={() => abrirModal('confirmar')}
              style={[
                styles.principal,
                (vm.guardando || vm.resultado === 'exito') && styles.deshabilitado,
              ]}
            >
              <Text style={styles.principalTexto}>
                {vm.guardando ? 'Guardando venta…' : 'Confirmar venta'}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => abrirModal('cancelar')}
            style={styles.cancelarPie}
          >
            <Text style={styles.cancelarPieTexto}>Cancelar venta</Text>
          </Pressable>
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
                size={26}
              />
            </View>
            <Text accessibilityRole="header" style={styles.modalTitulo}>
              {modalActivo === 'cancelar'
                ? '¿Cancelar esta venta?'
                : '¿Estás seguro de realizar esta venta?'}
            </Text>
            {modalActivo === 'cancelar' ? (
              <Text style={styles.modalTexto}>
                Se perderán los datos que ingresaste y la venta no se registrará.
              </Text>
            ) : (
              <Text style={styles.modalTexto}>
                Se registrará a crédito por{' '}
                <Text style={styles.modalMonto}>{formatearDinero(vm.total)}</Text> con el plan de
                cuotas que acabas de definir.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => cerrarModal()}
              style={styles.modalSecundario}
            >
              <Text style={styles.modalSecundarioTexto}>
                {modalActivo === 'cancelar' ? 'Seguir editando' : 'Volver a revisar'}
              </Text>
            </Pressable>
            {modalActivo === 'cancelar' ? (
              <Pressable
                accessibilityRole="button"
                onPress={cancelarVenta}
                style={styles.modalPeligro}
              >
                <Text style={styles.modalPeligroTexto}>Sí, cancelar</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={confirmarVenta}
                style={styles.modalPrincipal}
              >
                <Text style={styles.modalPrincipalTexto}>Sí, confirmar venta</Text>
              </Pressable>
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
    encabezado: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
    volverIcono: { alignItems: 'center', height: 20, justifyContent: 'center', width: 20 },
    volverChevron: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpoGrande, fontWeight: '700' },
    tituloFila: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
    tituloTexto: { flex: 1 },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    chipOffline: {
      alignSelf: 'flex-start',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.pill,
      marginTop: 10,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipOfflineTexto: { color: tema.advertencia, fontSize: 11, fontWeight: '700' },
    progresoFila: { flexDirection: 'row', marginTop: 14 },
    progresoEtapa: { alignItems: 'center', flex: 1 },
    progresoLineaFila: { alignItems: 'center', flexDirection: 'row', height: 28, width: '100%' },
    progresoLinea: { backgroundColor: tema.borde, flex: 1, height: 2 },
    progresoLineaActiva: { backgroundColor: tema.primario },
    progresoLineaOculta: { backgroundColor: 'transparent' },
    progresoNodo: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1.5,
      height: 26,
      justifyContent: 'center',
      width: 26,
    },
    progresoNodoCompletado: { backgroundColor: tema.exitoFondo, borderColor: tema.primario },
    progresoNodoActual: { backgroundColor: tema.primario, borderColor: tema.primario },
    progresoNumero: { color: tema.textoSecundario, fontSize: 11, fontWeight: '700' },
    progresoNumeroCompletado: { color: tema.primario },
    progresoNumeroActual: { color: '#FFFFFF' },
    progresoEtiqueta: {
      color: tema.textoSecundario,
      fontSize: 10,
      fontWeight: '600',
      minHeight: 24,
      marginTop: 4,
      textAlign: 'center',
    },
    progresoEtiquetaActual: { color: tema.primario, fontWeight: '800' },
    progreso: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600', marginTop: 7 },
    contenido: { padding: espaciado.xl, paddingBottom: espaciado.xxxl },
    ayuda: { color: tema.textoSecundario, fontSize: 14, marginBottom: 14 },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: 14,
    },
    tarjetaTitulo: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 6,
      marginTop: 14,
    },
    input: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    inputDinero: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    simboloDinero: { color: tema.primario, fontSize: 18, fontWeight: '800', marginRight: 6 },
    inputDineroCampo: {
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 16,
      minHeight: 48,
      paddingVertical: 0,
    },
    fila: { flexDirection: 'row', gap: 10 },
    metodoAyuda: {
      color: tema.textoSecundario,
      fontSize: 12,
      marginBottom: espaciado.sm,
      marginTop: -4,
    },
    error: { color: tema.error, fontSize: 13, marginTop: 6 },
    contadorFila: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    contadorBoton: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 46,
      justifyContent: 'center',
      width: 46,
    },
    contadorSimbolo: { color: tema.primario, fontSize: 22, fontWeight: '800' },
    contadorCampo: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 18,
      fontWeight: '800',
      minHeight: 46,
      textAlign: 'center',
    },
    opciones: { flexDirection: 'row', gap: espaciado.sm },
    opcion: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      gap: espaciado.xs,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: espaciado.sm,
    },
    opcionCompacta: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: espaciado.sm,
    },
    opcionActiva: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderWidth: 2,
    },
    opcionPresionada: { opacity: 0.76 },
    opcionTexto: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
      textTransform: 'capitalize',
    },
    opcionTextoActivo: {
      color: tema.primario,
    },
    fechaBoton: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    fechaTexto: { color: tema.textoPrincipal, flex: 1, fontWeight: '700' },
    fechaMeta: { color: tema.textoSecundario, fontSize: 13 },
    saldoTarjeta: { backgroundColor: tema.exitoFondo, borderRadius: radios.xl, padding: espaciado.lg },
    saldoEtiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    saldoMonto: { color: tema.textoPrincipal, fontSize: 26, fontWeight: '800', marginTop: 2 },
    saldoMeta: { color: tema.primario, fontSize: 12, fontWeight: '600', marginTop: 2 },
    hero: { padding: espaciado.lg },
    heroEtiqueta: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, ...tipografia.display, fontWeight: '800', letterSpacing: -0.6, marginTop: 4 },
    heroFila: { flexDirection: 'row', gap: espaciado.lg, justifyContent: 'space-between', marginTop: 12 },
    heroMeta: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '600' },
    heroChip: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderRadius: radios.pill,
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    heroChipTexto: {
      color: tema.heroTexto,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'capitalize',
    },
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      marginBottom: 9,
      marginTop: espaciado.xl,
    },
    cuota: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      marginBottom: espaciado.sm,
      padding: espaciado.md,
    },
    cuotaNumero: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 34,
      justifyContent: 'center',
      width: 34,
    },
    cuotaNumeroTexto: { color: tema.primario, fontSize: 13, fontWeight: '800' },
    cuotaDatos: { flex: 1 },
    cuotaFecha: { color: tema.textoSecundario, fontSize: 12, marginTop: 2 },
    monto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '800' },
    confirmacion: {
      alignItems: 'center',
      backgroundColor: tema.informacionFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      gap: espaciado.sm,
      marginTop: espaciado.lg,
      padding: espaciado.md,
    },
    confirmar: { color: tema.textoPrincipal, flex: 1, fontSize: 14, fontWeight: '600' },
    exito: { backgroundColor: tema.exitoFondo, borderRadius: radios.sm, marginTop: 14, padding: espaciado.md },
    exitoTexto: { color: tema.exito, fontWeight: '700' },
    pie: {
      backgroundColor: tema.superficie,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      gap: espaciado.sm,
      padding: 14,
    },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
    },
    principalTexto: {
      color: '#FFFFFF',
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      textAlign: 'center',
    },
    cancelarPie: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.error,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 46,
    },
    cancelarPieTexto: { color: tema.error, fontSize: 14, fontWeight: '700' },
    deshabilitado: { opacity: 0.45 },
    modalFondo: {
      alignItems: 'center',
      backgroundColor: tema.overlay,
      bottom: 0,
      justifyContent: 'center',
      left: 0,
      padding: espaciado.xxl,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    modal: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.xxl,
      borderWidth: 1,
      padding: espaciado.xxl,
      width: '100%',
    },
    modalIcono: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: tema.errorFondo,
      borderRadius: 999,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    modalIconoConfirmacion: { backgroundColor: tema.exitoFondo },
    modalTitulo: {
      color: tema.textoPrincipal,
      fontSize: 21,
      fontWeight: '800',
      marginTop: espaciado.md,
      textAlign: 'center',
    },
    modalTexto: {
      color: tema.textoSecundario,
      fontSize: 14,
      marginBottom: espaciado.xl,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    modalMonto: { color: tema.textoPrincipal, fontWeight: '800' },
    modalSecundario: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      marginBottom: espaciado.sm,
      minHeight: 52,
    },
    modalSecundarioTexto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    modalPrincipal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 52,
    },
    modalPrincipalTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    modalPeligro: {
      alignItems: 'center',
      backgroundColor: tema.error,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 52,
    },
    modalPeligroTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  });
}
