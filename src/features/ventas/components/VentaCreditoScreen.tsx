import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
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
import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { inicialesNombre } from '@/shared/iniciales';
import { colores } from '@/shared/theme/colores';

const TITULOS = ['Cliente', 'Ítems', 'Condiciones', 'Vista previa', 'Confirmación'];
const SUBTITULOS = [
  'Elige a quién le vas a fiar.',
  'Agrega los productos o servicios.',
  'Define el pago inicial y las cuotas.',
  'Revisa el cronograma antes de confirmar.',
  'Todo listo para registrar la venta.',
];
type Props = { clienteInicial?: string };

export function VentaCreditoScreen({ clienteInicial }: Props) {
  const vm = useVentaCreditoViewModel(clienteInicial);
  const [opacidad] = useState(() => new Animated.Value(1));
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const [mostrarFecha, setMostrarFecha] = useState(false);
  const [pagoTexto, setPagoTexto] = useState('');
  const [cancelarVisible, setCancelarVisible] = useState(false);

  // RF-19 CA1: tras confirmar se vuelve a Ventas; la lista se refresca al recuperar el foco.
  useEffect(() => {
    if (vm.resultado === 'exito') router.replace('/ventas' as never);
  }, [vm.resultado]);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducirMovimiento);
    const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducirMovimiento);
    return () => s.remove();
  }, []);

  const ir = (paso: number) => {
    if (reducirMovimiento) {
      vm.setPaso(paso);
      return;
    }
    Animated.timing(opacidad, { toValue: 0, duration: 100, useNativeDriver: true }).start(() => {
      vm.setPaso(paso);
      Animated.timing(opacidad, { toValue: 1, duration: 140, useNativeDriver: true }).start();
    });
  };

  const puedeAvanzar =
    vm.paso === 1
      ? !!vm.clienteId
      : vm.paso === 2
        ? vm.items.every((i) => i.concepto.trim() && i.cantidad > 0 && i.precioUnitario > 0)
        : vm.validacion.success;
  const errorPago =
    vm.total > 0 && vm.pagoInicial >= vm.total
      ? vm.pagoInicial === vm.total
        ? 'Para cobrar el total ahora, registra una venta al contado.'
        : 'El pago inicial no puede superar el total.'
      : null;
  const saldoFinanciar = Math.max(0, vm.total - vm.pagoInicial);

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver a ventas"
          accessibilityRole="button"
          onPress={() => (vm.paso === 1 ? setCancelarVisible(true) : ir(vm.paso - 1))}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Ventas</Text>
        </Pressable>
        <View style={styles.tituloFila}>
          <View style={styles.riel} />
          <View style={styles.tituloTexto}>
            <Text accessibilityRole="header" style={styles.titulo}>
              Nueva venta
            </Text>
            <Text style={styles.subtitulo}>{SUBTITULOS[vm.paso - 1]}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCancelarVisible(true)}
            style={styles.cancelarBoton}
          >
            <Text style={styles.cancelarTexto}>Cancelar</Text>
          </Pressable>
        </View>
        {!vm.online ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · se guardará como pendiente</Text>
          </View>
        ) : null}
        <View style={styles.progresoFila}>
          {TITULOS.map((titulo, indice) => (
            <View
              key={titulo}
              style={[
                styles.progresoSegmento,
                indice + 1 < vm.paso && styles.progresoHecho,
                indice + 1 === vm.paso && styles.progresoActual,
              ]}
            />
          ))}
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.progreso}>
          {TITULOS[vm.paso - 1]} · paso {vm.paso} de 5
        </Text>
      </View>

      <Animated.View style={[styles.flex, { opacity: opacidad }]}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          {vm.paso === 1 ? (
            <>
              <Text style={styles.ayuda}>Busca un cliente existente o crea uno nuevo.</Text>
              <View style={styles.buscadorCaja}>
                <IconoLinea color={colores.textoSecundario} nombre="buscar" size={18} />
                <TextInput
                  accessibilityLabel="Buscar cliente"
                  onChangeText={vm.buscar}
                  placeholder="Buscar por nombre"
                  placeholderTextColor={colores.textoApagado}
                  style={styles.buscador}
                  value={vm.busqueda}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/clientes/nuevo?volverAVenta=1')}
                style={styles.secundario}
              >
                <IconoLinea color={colores.primario} nombre="mas" size={18} />
                <Text style={styles.secundarioTexto}>Crear cliente</Text>
              </Pressable>

              {vm.clientes.length === 0 ? (
                <View style={styles.vacio}>
                  <Text style={styles.vacioTitulo}>No encontramos clientes</Text>
                  <Text style={styles.vacioTexto}>Prueba con otro nombre o crea uno nuevo.</Text>
                </View>
              ) : null}

              {vm.clientes.map((cliente) => {
                const activo = vm.clienteId === cliente.id;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: activo }}
                    key={cliente.id}
                    onPress={() => vm.setClienteId(cliente.id)}
                    style={[styles.cliente, activo && styles.clienteActivo]}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarTexto}>{inicialesNombre(cliente.nombre)}</Text>
                    </View>
                    <View style={styles.clienteDatos}>
                      <Text numberOfLines={1} style={styles.clienteNombre}>
                        {cliente.nombre}
                      </Text>
                      <Text numberOfLines={1} style={styles.clienteMeta}>
                        {cliente.telefono}
                      </Text>
                    </View>
                    <View style={[styles.radio, activo && styles.radioActivo]}>
                      {activo ? <View style={styles.radioPunto} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {vm.paso === 2 ? (
            <>
              <Text style={styles.ayuda}>Agrega al menos un renglón manual.</Text>
              {vm.items.map((item, indice) => (
                <View key={indice} style={styles.tarjeta}>
                  <View style={styles.tarjetaCabecera}>
                    <View style={styles.indiceChip}>
                      <Text style={styles.indiceTexto}>Ítem {indice + 1}</Text>
                    </View>
                    {vm.items.length > 1 ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => vm.setItems(vm.items.filter((_, i) => i !== indice))}
                      >
                        <Text style={styles.eliminar}>Quitar</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <Text style={styles.etiqueta}>Descripción</Text>
                  <TextInput
                    accessibilityLabel={`Descripción del ítem ${indice + 1}`}
                    maxLength={160}
                    placeholder="Ej. Camiseta deportiva"
                    placeholderTextColor={colores.textoApagado}
                    onChangeText={(concepto) => vm.actualizarItem(indice, { concepto })}
                    style={styles.input}
                    value={item.concepto}
                  />

                  <View style={styles.fila}>
                    <View style={styles.mitad}>
                      <Text style={styles.etiqueta}>Cantidad</Text>
                      <TextInput
                        accessibilityLabel={`Cantidad del ítem ${indice + 1}`}
                        keyboardType="number-pad"
                        placeholder="1"
                        placeholderTextColor={colores.textoApagado}
                        onChangeText={(v) =>
                          vm.actualizarItem(indice, { cantidad: Number(v) || 0 })
                        }
                        style={styles.input}
                        value={item.cantidad ? String(item.cantidad) : ''}
                      />
                      {item.cantidad <= 0 ? (
                        <Text style={styles.error}>Debe ser mayor que cero.</Text>
                      ) : null}
                    </View>
                    <View style={styles.mitad}>
                      <Text style={styles.etiqueta}>Precio unitario</Text>
                      <View style={styles.inputDinero}>
                        <Text
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                          style={styles.simboloDinero}
                        >
                          $
                        </Text>
                        <TextInput
                          accessibilityLabel={`Precio del item ${indice + 1} en dolares`}
                          keyboardType="decimal-pad"
                          onChangeText={(v) =>
                            vm.actualizarItem(indice, { precioUnitario: textoACentavos(v) ?? 0 })
                          }
                          placeholder="0,00"
                          placeholderTextColor={colores.textoApagado}
                          style={styles.inputDineroCampo}
                        />
                      </View>
                      {item.precioUnitario <= 0 ? (
                        <Text style={styles.error}>Ingresa un precio válido.</Text>
                      ) : null}
                    </View>
                  </View>

                  {item.cantidad > 0 && item.precioUnitario > 0 ? (
                    <Text style={styles.subtotal}>
                      Subtotal {formatearDinero(item.cantidad * item.precioUnitario)}
                    </Text>
                  ) : null}
                </View>
              ))}

              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  vm.setItems([...vm.items, { concepto: '', cantidad: 1, precioUnitario: 0 }])
                }
                style={styles.agregar}
              >
                <IconoLinea color={colores.primario} nombre="mas" size={18} />
                <Text style={styles.secundarioTexto}>Agregar ítem</Text>
              </Pressable>

              <View style={styles.totalTarjeta}>
                <Text style={styles.totalEtiqueta}>Total de la venta</Text>
                <Text accessibilityLiveRegion="polite" style={styles.totalMonto}>
                  {formatearDinero(vm.total)}
                </Text>
              </View>
            </>
          ) : null}

          {vm.paso === 3 ? (
            <>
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
                    onChangeText={(v) => {
                      setPagoTexto(v);
                      vm.setPagoInicial(textoACentavos(v) ?? 0);
                    }}
                    placeholder="0,00"
                    placeholderTextColor={colores.textoApagado}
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
                    <Text style={styles.etiqueta}>Método del pago inicial</Text>
                    <View style={styles.fila}>
                      {(['efectivo', 'transferencia'] as const).map((m) => (
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked: vm.metodoPago === m }}
                          key={m}
                          onPress={() => vm.setMetodoPago(m)}
                          style={[styles.opcion, vm.metodoPago === m && styles.opcionActiva]}
                        >
                          <Text style={styles.opcionTexto}>
                            {m === 'efectivo' ? 'Efectivo' : 'Transferencia'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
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
                          placeholderTextColor={colores.textoApagado}
                          style={styles.input}
                          value={vm.referencia}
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
                  <IconoLinea color={colores.primario} nombre="reloj" size={18} />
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

          {vm.paso >= 4 ? (
            <>
              <View style={styles.hero}>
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
              </View>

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

              {vm.paso === 5 ? (
                <>
                  <View style={styles.confirmacion}>
                    <IconoLinea color={colores.informacion} nombre="info" size={20} />
                    <Text style={styles.confirmar}>Revisa el resumen y confirma la venta.</Text>
                  </View>
                  {vm.resultado === 'exito' ? (
                    <View style={styles.exito}>
                      <Text style={styles.exitoTexto}>
                        Venta guardada · pendiente de sincronización
                      </Text>
                    </View>
                  ) : null}
                  {vm.resultado === 'error' ? (
                    <Text style={styles.error}>
                      No se confirmó la venta. Tus datos siguen aquí para reintentar.
                    </Text>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </Animated.View>

      <View style={styles.pie}>
        {vm.paso < 5 ? (
          <Pressable
            accessibilityRole="button"
            disabled={!puedeAvanzar}
            onPress={() => ir(vm.paso + 1)}
            style={[styles.principal, !puedeAvanzar && styles.deshabilitado]}
          >
            <Text style={styles.principalTexto}>
              {vm.paso === 3
                ? 'Ver cronograma'
                : vm.paso === 4
                  ? 'Revisar confirmación'
                  : 'Continuar'}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!vm.validacion.success || vm.guardando || vm.resultado === 'exito'}
            onPress={() => void vm.confirmar()}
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
      </View>

      {cancelarVisible ? (
        <View style={styles.modalFondo}>
          <View accessibilityViewIsModal style={styles.modal}>
            <View style={styles.modalIcono}>
              <IconoLinea color={colores.error} nombre="info" size={26} />
            </View>
            <Text accessibilityRole="header" style={styles.modalTitulo}>
              ¿Cancelar esta venta?
            </Text>
            <Text style={styles.modalTexto}>
              Se perderán los datos que ingresaste y la venta no se registrará.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setCancelarVisible(false)}
              style={styles.modalPrincipal}
            >
              <Text style={styles.modalPrincipalTexto}>Seguir editando</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/ventas' as never)}
              style={styles.modalPeligro}
            >
              <Text style={styles.modalPeligroTexto}>Sí, cancelar</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  flex: { flex: 1 },
  encabezado: { paddingHorizontal: 20, paddingTop: 8 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  tituloFila: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
  riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 46, width: 5 },
  tituloTexto: { flex: 1 },
  titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  chipOffline: {
    alignSelf: 'flex-start',
    backgroundColor: colores.advertenciaFondo,
    borderRadius: 999,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipOfflineTexto: { color: colores.advertencia, fontSize: 11, fontWeight: '700' },
  cancelarBoton: { justifyContent: 'center', minHeight: 40, paddingHorizontal: 8 },
  cancelarTexto: { color: colores.error, fontSize: 14, fontWeight: '700' },
  progresoFila: { flexDirection: 'row', gap: 6, marginTop: 14 },
  progresoSegmento: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 999,
    flex: 1,
    height: 5,
  },
  progresoHecho: { backgroundColor: colores.menta },
  progresoActual: { backgroundColor: colores.primario },
  progreso: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600', marginTop: 7 },
  contenido: { padding: 20, paddingBottom: 28 },
  ayuda: { color: colores.textoSecundario, fontSize: 14, marginBottom: 14 },
  buscadorCaja: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  buscador: { color: colores.textoPrincipal, flex: 1, fontSize: 16, paddingVertical: 12 },
  secundario: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 16,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginVertical: 12,
    minHeight: 50,
  },
  secundarioTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  vacio: { alignItems: 'center', padding: 24 },
  vacioTitulo: {
    color: colores.verdeProfundo,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  vacioTexto: { color: colores.textoSecundario, fontSize: 13, marginTop: 6, textAlign: 'center' },
  cliente: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
    padding: 12,
  },
  clienteActivo: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.primario,
    borderWidth: 2,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  avatarTexto: { color: colores.primario, fontSize: 14, fontWeight: '800' },
  clienteDatos: { flex: 1 },
  clienteNombre: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '800' },
  clienteMeta: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  radio: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  radioActivo: { borderColor: colores.primario },
  radioPunto: { backgroundColor: colores.primario, borderRadius: 999, height: 11, width: 11 },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
    padding: 14,
  },
  tarjetaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  tarjetaTitulo: { color: colores.verdeProfundo, fontSize: 16, fontWeight: '800' },
  indiceChip: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  indiceTexto: { color: colores.primario, fontSize: 12, fontWeight: '700' },
  etiqueta: {
    color: colores.textoPrincipal,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 14,
  },
  input: {
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    color: colores.textoPrincipal,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  inputDinero: {
    alignItems: 'center',
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 50,
    paddingHorizontal: 12,
  },
  simboloDinero: { color: colores.verdeProfundo, fontSize: 18, fontWeight: '800', marginRight: 6 },
  inputDineroCampo: {
    color: colores.textoPrincipal,
    flex: 1,
    fontSize: 16,
    minHeight: 48,
    paddingVertical: 0,
  },
  fila: { flexDirection: 'row', gap: 10 },
  mitad: { flex: 1 },
  error: { color: colores.error, fontSize: 13, marginTop: 6 },
  eliminar: { color: colores.error, fontSize: 13, fontWeight: '700' },
  subtotal: {
    color: colores.textoSecundario,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 12,
    textAlign: 'right',
  },
  agregar: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 16,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginBottom: 12,
    minHeight: 50,
  },
  totalTarjeta: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
  },
  totalEtiqueta: { color: colores.textoSecundario, fontSize: 13, fontWeight: '600' },
  totalMonto: { color: colores.verdeProfundo, fontSize: 22, fontWeight: '800' },
  contadorFila: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  contadorBoton: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  contadorSimbolo: { color: colores.primario, fontSize: 22, fontWeight: '800' },
  contadorCampo: {
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    color: colores.textoPrincipal,
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    minHeight: 46,
    textAlign: 'center',
  },
  opciones: { flexDirection: 'row', gap: 8 },
  opcion: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 10,
  },
  opcionCompacta: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 8,
  },
  opcionActiva: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.primario,
    borderWidth: 2,
  },
  opcionTexto: {
    color: colores.textoPrincipal,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  fechaBoton: {
    alignItems: 'center',
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  fechaTexto: { color: colores.textoPrincipal, flex: 1, fontWeight: '700' },
  fechaMeta: { color: colores.textoSecundario, fontSize: 13 },
  saldoTarjeta: { backgroundColor: colores.fondoSuave, borderRadius: 18, padding: 16 },
  saldoEtiqueta: { color: colores.textoSecundario, fontSize: 13, fontWeight: '600' },
  saldoMonto: { color: colores.verdeProfundo, fontSize: 26, fontWeight: '800', marginTop: 2 },
  saldoMeta: { color: colores.primario, fontSize: 12, fontWeight: '600', marginTop: 2 },
  hero: { backgroundColor: colores.verdeProfundo, borderRadius: 20, padding: 18 },
  heroEtiqueta: { color: colores.mentaClaro, fontSize: 13, fontWeight: '700' },
  heroMonto: { color: colores.superficie, fontSize: 32, fontWeight: '800', marginTop: 4 },
  heroFila: { flexDirection: 'row', gap: 16, justifyContent: 'space-between', marginTop: 12 },
  heroMeta: { color: colores.mentaClaro, fontSize: 13, fontWeight: '600' },
  heroChip: {
    backgroundColor: colores.esmeralda,
    borderRadius: 999,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  heroChipTexto: {
    color: colores.superficie,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 9,
    marginTop: 20,
  },
  cuota: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
    padding: 12,
  },
  cuotaNumero: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  cuotaNumeroTexto: { color: colores.primario, fontSize: 13, fontWeight: '800' },
  cuotaDatos: { flex: 1 },
  cuotaFecha: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  monto: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  confirmacion: {
    alignItems: 'center',
    backgroundColor: colores.informacionFondo,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    padding: 12,
  },
  confirmar: { color: colores.textoPrincipal, flex: 1, fontSize: 14, fontWeight: '600' },
  exito: { backgroundColor: colores.exitoFondo, borderRadius: 12, marginTop: 14, padding: 12 },
  exitoTexto: { color: colores.exito, fontWeight: '700' },
  pie: {
    backgroundColor: colores.superficie,
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    padding: 14,
  },
  principal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 54,
  },
  principalTexto: {
    color: colores.superficie,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  deshabilitado: { opacity: 0.45 },
  modalFondo: {
    alignItems: 'center',
    backgroundColor: 'rgba(18, 53, 43, 0.45)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 24,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  modal: {
    backgroundColor: colores.superficie,
    borderRadius: 22,
    padding: 22,
    width: '100%',
  },
  modalIcono: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colores.errorFondo,
    borderRadius: 999,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  modalTitulo: {
    color: colores.verdeProfundo,
    fontSize: 21,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'center',
  },
  modalTexto: {
    color: colores.textoSecundario,
    fontSize: 14,
    marginBottom: 18,
    marginTop: 8,
    textAlign: 'center',
  },
  modalPrincipal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 52,
  },
  modalPrincipalTexto: { color: colores.superficie, fontSize: 15, fontWeight: '800' },
  modalPeligro: { alignItems: 'center', justifyContent: 'center', marginTop: 6, minHeight: 48 },
  modalPeligroTexto: { color: colores.error, fontSize: 15, fontWeight: '800' },
});
