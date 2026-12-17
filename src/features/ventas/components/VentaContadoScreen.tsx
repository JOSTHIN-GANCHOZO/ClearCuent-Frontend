import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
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

import { EditorItemsVenta } from '@/features/ventas/components/EditorItemsVenta';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import { useVentaContadoViewModel } from '@/features/ventas/hooks/useVentaContadoViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { formatearDinero } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

// RF-16 CA1-CA5: registro de venta al contado con resumen previo a confirmar.
const TITULOS_PASOS = ['Venta', 'Revisión'];

export function VentaContadoScreen({ clienteInicial }: { clienteInicial?: string }) {
  const vm = useVentaContadoViewModel(clienteInicial);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [modalActivo, setModalActivo] = useState<'descartar' | 'confirmar' | null>(null);
  const [animacionModal] = useState(() => new Animated.Value(0));
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const [busquedaActiva, setBusquedaActiva] = useState(false);
  const [tecladoAbierto, setTecladoAbierto] = useState(false);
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
    const suscripcion = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReducirMovimiento,
    );
    return () => suscripcion.remove();
  }, []);

  // B-6: solo se confirma el descarte si hay datos capturados por la persona.
  const hayDatos =
    Boolean(vm.clienteId) ||
    Boolean(vm.metodoPago) ||
    vm.referencia.trim() !== '' ||
    vm.items.some((item) => item.concepto.trim() !== '' || item.precioUnitario > 0);

  const salirAVentas = () => {
    if (saliendoRef.current) return;
    saliendoRef.current = true;
    router.replace('/ventas' as never);
  };

  const intentarVolver = () => {
    if (hayDatos) {
      Keyboard.dismiss();
      animacionModal.setValue(reducirMovimiento ? 1 : 0);
      setModalActivo('descartar');
      if (!reducirMovimiento) {
        Animated.spring(animacionModal, {
          friction: 8,
          tension: 100,
          toValue: 1,
          useNativeDriver: true,
        }).start();
      }
      return;
    }
    salirAVentas();
  };

  const cerrarModal = (alCerrar?: () => void) => {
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
  };

  const escalaModal = animacionModal.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
  });
  const pasoActual = vm.mostrarResumen ? 2 : 1;

  const abrirConfirmacion = () => {
    if (!vm.puedeRevisar || vm.guardando) return;
    Keyboard.dismiss();
    animacionModal.setValue(reducirMovimiento ? 1 : 0);
    setModalActivo('confirmar');
    if (!reducirMovimiento) {
      Animated.spring(animacionModal, {
        friction: 8,
        tension: 100,
        toValue: 1,
        useNativeDriver: true,
      }).start();
    }
  };

  const confirmarVenta = () => {
    cerrarModal(() => void vm.confirmar());
  };

  if (vm.resultado === 'exito') {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={styles.segura}>
        <Halos />
        <OndasFondo animada />
        <ScrollView
          contentContainerStyle={styles.exitoPantalla}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.exitoBloque}>
            <View style={styles.exitoIcono}>
              <IconoLinea color={tema.exito} nombre="check" size={34} />
            </View>
            <Text accessibilityRole="header" style={styles.exitoTitulo}>
              Venta registrada
            </Text>
            <Text style={styles.exitoTexto}>
              La venta quedó pagada. Se enviará al sincronizar cuando haya conexión.
            </Text>
            <View style={styles.exitoAcciones}>
              {vm.ventaId ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.replace(`/ventas/${vm.ventaId}` as never)}
                    style={styles.principal}
                  >
                    <Text style={styles.principalTexto}>Ver detalle</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.replace(`/ventas/${vm.ventaId}/comprobante` as never)}
                    style={[styles.secundario, styles.exitoSecundario]}
                  >
                    <Text style={styles.secundarioTexto}>Ver comprobante</Text>
                  </Pressable>
                </>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.replace('/ventas' as never)}
                style={vm.ventaId ? styles.exitoTerciario : styles.principal}
              >
                <Text style={vm.ventaId ? styles.exitoTerciarioTexto : styles.principalTexto}>
                  Volver a Ventas
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const ocultandoPorTeclado = !vm.mostrarResumen && (tecladoAbierto || busquedaActiva);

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
          accessibilityLabel="Volver a ventas"
          accessibilityRole="button"
          onPress={intentarVolver}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <View style={styles.volverIcono}>
            <View style={styles.volverChevron}>
              <IconoLinea color={tema.primario} nombre="chevron" size={16} />
            </View>
          </View>
          <Text style={styles.volverTexto}>Ventas</Text>
        </Pressable>
        <View style={styles.tituloFila}>
          <View style={styles.tituloTexto}>
            <Text accessibilityRole="header" style={styles.titulo}>
              Nueva venta al contado
            </Text>
            <Text style={styles.subtitulo}>
              {vm.mostrarResumen ? 'Revisa antes de confirmar.' : 'Registra el pago completo.'}
            </Text>
          </View>
        </View>
        {!vm.online ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · se guardará como pendiente</Text>
          </View>
        ) : null}
        <View
          accessibilityLabel={`Paso ${pasoActual} de ${TITULOS_PASOS.length}`}
          style={styles.progresoFila}
        >
          {TITULOS_PASOS.map((titulo, indice) => {
            const completado = indice + 1 < pasoActual;
            const actual = indice + 1 === pasoActual;
            return (
              <View key={titulo} style={styles.progresoEtapa}>
                <View style={styles.progresoLineaFila}>
                  <View
                    style={[
                      styles.progresoLinea,
                      indice < pasoActual && styles.progresoLineaActiva,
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
                      indice + 1 < pasoActual && styles.progresoLineaActiva,
                      indice === TITULOS_PASOS.length - 1 && styles.progresoLineaOculta,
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
        <Text accessibilityLiveRegion="polite" style={styles.progreso}>
          {TITULOS_PASOS[pasoActual - 1]} · paso {pasoActual} de {TITULOS_PASOS.length}
        </Text>
      </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {vm.mostrarResumen ? (
          <View>
            <Text style={styles.seccion}>Resumen</Text>
            <View style={styles.tarjeta}>
              <Text style={styles.etiqueta}>Cliente</Text>
              <Text style={styles.valor}>{vm.clienteNombre || 'Sin cliente'}</Text>
            </View>

            <View style={styles.tarjeta}>
              <Text style={styles.tarjetaTitulo}>Ítems</Text>
              {vm.items.map((item, indice) => (
                <View key={indice} style={styles.resumenItem}>
                  <View style={styles.resumenItemDatos}>
                    <Text style={styles.resumenItemConcepto}>{item.concepto || 'Sin descripción'}</Text>
                    <Text style={styles.resumenItemMeta}>
                      {item.cantidad} × {formatearDinero(item.precioUnitario)}
                    </Text>
                  </View>
                  <Text style={styles.resumenItemSubtotal}>
                    {Number.isSafeInteger(item.cantidad * item.precioUnitario)
                      ? formatearDinero(item.cantidad * item.precioUnitario)
                      : '—'}
                  </Text>
                </View>
              ))}
              <View style={styles.resumenTotalFila}>
                <Text style={styles.resumenTotalEtiqueta}>Total</Text>
                <Text style={styles.resumenTotalMonto}>{formatearDinero(vm.total)}</Text>
              </View>
            </View>

            <View style={styles.tarjeta}>
              <Text style={styles.etiqueta}>Método de pago</Text>
              <Text style={styles.valor}>
                {vm.metodoPago === 'transferencia' ? 'Transferencia' : 'Efectivo'}
              </Text>
              {vm.referencia.trim() ? (
                <>
                  <Text style={styles.etiqueta}>Referencia</Text>
                  <Text style={styles.valor}>{vm.referencia.trim()}</Text>
                </>
              ) : null}
            </View>

            <View style={styles.aviso}>
              <IconoLinea color={tema.informacion} nombre="info" size={20} />
              <Text style={styles.avisoTexto}>La venta quedará registrada como Pagada.</Text>
            </View>

            {vm.resultado === 'error' ? (
              <Text accessibilityLiveRegion="assertive" style={styles.error}>
                No pudimos registrar la venta. Tus datos siguen aquí para reintentar.
              </Text>
            ) : null}

          </View>
        ) : (
          <View>
            <Text style={styles.seccion}>Cliente (opcional)</Text>
            <View style={styles.clienteResumen}>
              <View style={styles.clienteIcono}>
                <IconoLinea color={tema.primario} nombre="usuario" size={20} />
              </View>
              <Text style={styles.clienteResumenTexto}>{vm.clienteNombre || 'Sin cliente'}</Text>
              {vm.clienteId ? (
                <Pressable accessibilityRole="button" onPress={vm.quitarCliente}>
                  <Text style={styles.quitar}>Quitar</Text>
                </Pressable>
              ) : null}
            </View>
            <SelectorClienteVenta
              cargando={vm.cargandoClientes}
              clientes={vm.clientes}
              clienteId={vm.clienteId}
              busqueda={vm.busqueda}
              error={vm.errorClientes}
              onBlurBusqueda={() => setBusquedaActiva(false)}
              onBuscar={vm.buscar}
              onCrear={() =>
                router.push('/clientes/nuevo?volverAVenta=1&ventaModalidad=contado' as never)
              }
              onFocusBusqueda={() => setBusquedaActiva(true)}
              onReintentar={vm.recargarClientes}
              onSeleccionar={(id) => {
                vm.seleccionarCliente(id);
                Keyboard.dismiss();
                setBusquedaActiva(false);
              }}
              permitirCrear={!busquedaActiva}
            />

            <Text style={styles.seccion}>Ítems</Text>
            <Text style={styles.ayuda}>Agrega al menos un ítem para continuar.</Text>
            <EditorItemsVenta
              items={vm.items}
              onActualizar={vm.actualizarItem}
              onQuitar={vm.quitarItem}
              onAgregar={vm.agregarItem}
              total={vm.total}
            />

            <Text style={styles.seccion}>Método de pago</Text>
            <View style={styles.opciones}>
              {(['efectivo', 'transferencia'] as const).map((metodo) => {
                const activo = vm.metodoPago === metodo;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: activo }}
                    key={metodo}
                    onPress={() => vm.setMetodoPago(metodo)}
                    style={[styles.opcion, activo && styles.opcionActiva]}
                  >
                    <Text style={styles.opcionTexto}>
                      {metodo === 'efectivo' ? 'Efectivo' : 'Transferencia'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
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
              </>
            ) : null}
            {vm.metodoPago ? null : (
              <Text style={styles.error}>Selecciona el método de pago.</Text>
            )}
          </View>
        )}
      </ScrollView>

        {!ocultandoPorTeclado ? (
      <View style={styles.pie}>
          {vm.mostrarResumen ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  Keyboard.dismiss();
                  vm.volverAEditar();
                }}
                style={[styles.secundario, styles.secundarioPie]}
              >
                <Text style={styles.secundarioTexto}>Volver a editar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={vm.guardando}
                onPress={abrirConfirmacion}
                style={[styles.principal, vm.guardando && styles.deshabilitado]}
              >
                <Text style={styles.principalTexto}>
                  {vm.guardando
                    ? 'Registrando venta.'
                    : vm.resultado === 'error'
                      ? 'Reintentar'
                      : 'Confirmar venta'}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.pieTotal}>
                <Text style={styles.pieTotalEtiqueta}>Total</Text>
                <Text accessibilityLiveRegion="polite" style={styles.pieTotalMonto}>
                  {formatearDinero(vm.total)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!vm.puedeRevisar}
                onPress={() => {
                  Keyboard.dismiss();
                  vm.irAResumen();
                }}
                style={[styles.principal, !vm.puedeRevisar && styles.deshabilitado]}
              >
                <Text style={styles.principalTexto}>Revisar venta</Text>
              </Pressable>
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
            <View style={[styles.modalIcono, modalActivo === 'confirmar' && styles.modalIconoConfirmacion]}>
              <IconoLinea
                color={modalActivo === 'confirmar' ? tema.primario : tema.error}
                nombre={modalActivo === 'confirmar' ? 'venta' : 'info'}
                size={26}
              />
            </View>
            <Text accessibilityRole="header" style={styles.modalTitulo}>
              {modalActivo === 'descartar'
                ? '¿Descartar esta venta?'
                : '¿Estás seguro de realizar esta venta?'}
            </Text>
            {modalActivo === 'descartar' ? (
              <Text style={styles.modalTexto}>
                Se perderán los datos que ingresaste y la venta no se registrará.
              </Text>
            ) : (
              <Text style={styles.modalTexto}>
                Se registrará como pagada por{' '}
                <Text style={styles.modalMonto}>{formatearDinero(vm.total)}</Text> mediante{' '}
                {vm.metodoPago === 'transferencia' ? 'transferencia' : 'efectivo'}.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => cerrarModal()}
              style={styles.modalSecundario}
            >
              <Text style={styles.modalSecundarioTexto}>
                {modalActivo === 'descartar' ? 'Seguir editando' : 'Volver a revisar'}
              </Text>
            </Pressable>
            {modalActivo === 'descartar' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => cerrarModal(salirAVentas)}
                style={styles.modalPeligro}
              >
                <Text style={styles.modalPeligroTexto}>Sí, descartar</Text>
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
    progresoLinea: { backgroundColor: tema.superficieSecundaria, flex: 1, height: 2 },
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
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      marginBottom: 9,
      marginTop: espaciado.lg,
    },
    ayuda: { color: tema.textoSecundario, fontSize: 14, marginBottom: espaciado.md },
    clienteResumen: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      marginBottom: espaciado.md,
      minHeight: 56,
      paddingHorizontal: 14,
    },
    clienteIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    clienteResumenTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 16, fontWeight: '700' },
    quitar: { color: tema.error, fontSize: 13, fontWeight: '700' },
    opciones: { flexDirection: 'row', gap: espaciado.sm },
    opcion: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: espaciado.sm,
    },
    opcionActiva: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderWidth: 2,
    },
    opcionTexto: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
    },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 6,
      marginTop: 14,
    },
    valor: { color: tema.textoPrincipal, fontSize: 16 },
    input: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: 14,
    },
    tarjetaTitulo: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    resumenItem: {
      alignItems: 'center',
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      paddingVertical: 10,
    },
    resumenItemDatos: { flex: 1 },
    resumenItemConcepto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    resumenItemMeta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    resumenItemSubtotal: { color: tema.primarioFuerte, fontSize: 15, fontWeight: '800' },
    resumenTotalFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: espaciado.md,
    },
    resumenTotalEtiqueta: { color: tema.textoSecundario, fontSize: 14, fontWeight: '700' },
    resumenTotalMonto: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800' },
    aviso: {
      alignItems: 'center',
      backgroundColor: tema.informacionFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      gap: espaciado.sm,
      marginBottom: espaciado.md,
      marginTop: 4,
      padding: espaciado.md,
    },
    avisoTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 14, fontWeight: '600' },
    error: { color: tema.error, fontSize: 13, marginTop: 6 },
    secundario: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      marginBottom: 10,
      minHeight: 50,
    },
    secundarioPie: { marginBottom: 0 },
    secundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    pie: {
      backgroundColor: tema.superficie,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      gap: espaciado.sm,
      padding: 14,
    },
    pieTotal: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    pieTotalEtiqueta: { color: tema.textoSecundario, fontSize: 14, fontWeight: '700' },
    pieTotalMonto: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800' },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
      paddingHorizontal: espaciado.lg,
    },
    principalTexto: {
      color: '#FFFFFF',
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      textAlign: 'center',
    },
    deshabilitado: { opacity: 0.45 },
    exitoPantalla: {
      alignItems: 'center',
      flexGrow: 1,
      justifyContent: 'center',
      padding: espaciado.xxl,
      paddingBottom: 132,
    },
    exitoBloque: { alignItems: 'center', maxWidth: 460, width: '100%' },
    exitoIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 64,
      justifyContent: 'center',
      width: 64,
    },
    exitoTitulo: {
      color: tema.textoPrincipal,
      fontSize: 23,
      fontWeight: '800',
      marginTop: espaciado.lg,
      textAlign: 'center',
    },
    exitoTexto: {
      color: tema.textoSecundario,
      fontSize: 14,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    exitoAcciones: { gap: espaciado.sm, marginTop: espaciado.xl, width: '100%' },
    exitoSecundario: { marginBottom: 0 },
    exitoTerciario: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 50,
    },
    exitoTerciarioTexto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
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
    modal: { backgroundColor: tema.superficie, borderColor: tema.borde, borderRadius: radios.xxl, borderWidth: 1, padding: espaciado.xxl, width: '100%' },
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
    modalPrincipal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 52,
    },
    modalPrincipalTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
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
