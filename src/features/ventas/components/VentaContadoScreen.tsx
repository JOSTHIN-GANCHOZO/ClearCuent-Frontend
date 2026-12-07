import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EditorItemsVenta } from '@/features/ventas/components/EditorItemsVenta';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import { useVentaContadoViewModel } from '@/features/ventas/hooks/useVentaContadoViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero } from '@/shared/dinero';
import { colores } from '@/shared/theme/colores';

// RF-16 CA1-CA5: registro de venta al contado con resumen previo a confirmar.
export function VentaContadoScreen({ clienteInicial }: { clienteInicial?: string }) {
  const vm = useVentaContadoViewModel(clienteInicial);
  const [descartarVisible, setDescartarVisible] = useState(false);
  const saliendoRef = useRef(false);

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
      setDescartarVisible(true);
      return;
    }
    salirAVentas();
  };

  if (vm.resultado === 'exito') {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.centrado}>
          <View style={styles.exitoIcono}>
            <IconoLinea color={colores.exito} nombre="check" size={34} />
          </View>
          <Text accessibilityRole="header" style={styles.exitoTitulo}>
            Venta registrada
          </Text>
          <Text style={styles.exitoTexto}>
            La venta quedó pagada. Se enviará al sincronizar cuando haya conexión.
          </Text>
          {vm.ventaId ? (
            <View style={styles.exitoAcciones}>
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
                style={styles.secundario}
              >
                <Text style={styles.secundarioTexto}>Ver comprobante</Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/ventas' as never)}
            style={vm.ventaId ? styles.secundario : styles.principal}
          >
            <Text style={vm.ventaId ? styles.secundarioTexto : styles.principalTexto}>
              Volver a Ventas
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver a ventas"
          accessibilityRole="button"
          onPress={intentarVolver}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Ventas</Text>
        </Pressable>
        <View style={styles.tituloFila}>
          <View style={styles.riel} />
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
      </View>

      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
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
              <IconoLinea color={colores.informacion} nombre="info" size={20} />
              <Text style={styles.avisoTexto}>La venta quedará registrada como Pagada.</Text>
            </View>

            {vm.resultado === 'error' ? (
              <Text accessibilityLiveRegion="assertive" style={styles.error}>
                No pudimos registrar la venta. Tus datos siguen aquí para reintentar.
              </Text>
            ) : null}

            <Pressable accessibilityRole="button" onPress={vm.volverAEditar} style={styles.secundario}>
              <Text style={styles.secundarioTexto}>Volver a editar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={vm.guardando}
              onPress={() => void vm.confirmar()}
              style={[styles.principal, vm.guardando && styles.deshabilitado]}
            >
              <Text style={styles.principalTexto}>
                {vm.guardando
                  ? 'Registrando venta…'
                  : vm.resultado === 'error'
                    ? 'Reintentar'
                    : 'Confirmar venta'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <Text style={styles.seccion}>Cliente (opcional)</Text>
            <View style={styles.clienteResumen}>
              <View style={styles.clienteIcono}>
                <IconoLinea color={colores.primario} nombre="usuario" size={20} />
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
              onBuscar={vm.buscar}
              onCrear={() =>
                router.push('/clientes/nuevo?volverAVenta=1&ventaModalidad=contado' as never)
              }
              onReintentar={vm.recargarClientes}
              onSeleccionar={vm.seleccionarCliente}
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
                  placeholderTextColor={colores.textoApagado}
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

      {vm.mostrarResumen ? null : (
        <View style={styles.pie}>
          <View style={styles.pieTotal}>
            <Text style={styles.pieTotalEtiqueta}>Total</Text>
            <Text accessibilityLiveRegion="polite" style={styles.pieTotalMonto}>
              {formatearDinero(vm.total)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={!vm.puedeRevisar}
            onPress={vm.irAResumen}
            style={[styles.principal, !vm.puedeRevisar && styles.deshabilitado]}
          >
            <Text style={styles.principalTexto}>Revisar venta</Text>
          </Pressable>
        </View>
      )}

      {descartarVisible ? (
        <View style={styles.modalFondo}>
          <View accessibilityViewIsModal style={styles.modal}>
            <View style={styles.modalIcono}>
              <IconoLinea color={colores.error} nombre="info" size={26} />
            </View>
            <Text accessibilityRole="header" style={styles.modalTitulo}>
              ¿Descartar esta venta?
            </Text>
            <Text style={styles.modalTexto}>
              Se perderán los datos que ingresaste y la venta no se registrará.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDescartarVisible(false)}
              style={styles.modalPrincipal}
            >
              <Text style={styles.modalPrincipalTexto}>Seguir editando</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={salirAVentas}
              style={styles.modalPeligro}
            >
              <Text style={styles.modalPeligroTexto}>Sí, descartar</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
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
  contenido: { padding: 20, paddingBottom: 28 },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 9,
    marginTop: 18,
  },
  ayuda: { color: colores.textoSecundario, fontSize: 14, marginBottom: 12 },
  clienteResumen: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  clienteIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  clienteResumenTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 16, fontWeight: '700' },
  quitar: { color: colores.error, fontSize: 13, fontWeight: '700' },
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
  },
  etiqueta: {
    color: colores.textoPrincipal,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 14,
  },
  valor: { color: colores.textoPrincipal, fontSize: 16 },
  input: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    color: colores.textoPrincipal,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
    padding: 14,
  },
  tarjetaTitulo: { color: colores.verdeProfundo, fontSize: 16, fontWeight: '800' },
  resumenItem: {
    alignItems: 'center',
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
  },
  resumenItemDatos: { flex: 1 },
  resumenItemConcepto: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '700' },
  resumenItemMeta: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  resumenItemSubtotal: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  resumenTotalFila: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  resumenTotalEtiqueta: { color: colores.textoSecundario, fontSize: 14, fontWeight: '700' },
  resumenTotalMonto: { color: colores.verdeProfundo, fontSize: 22, fontWeight: '800' },
  aviso: {
    alignItems: 'center',
    backgroundColor: colores.informacionFondo,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    marginTop: 4,
    padding: 12,
  },
  avisoTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 14, fontWeight: '600' },
  error: { color: colores.error, fontSize: 13, marginTop: 6 },
  secundario: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    marginBottom: 10,
    minHeight: 50,
  },
  secundarioTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  pie: {
    backgroundColor: colores.superficie,
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    gap: 10,
    padding: 14,
  },
  pieTotal: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pieTotalEtiqueta: { color: colores.textoSecundario, fontSize: 14, fontWeight: '700' },
  pieTotalMonto: { color: colores.verdeProfundo, fontSize: 22, fontWeight: '800' },
  principal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  principalTexto: {
    color: colores.superficie,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  deshabilitado: { opacity: 0.45 },
  centrado: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 },
  exitoIcono: {
    alignItems: 'center',
    backgroundColor: colores.exitoFondo,
    borderRadius: 999,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  exitoTitulo: {
    color: colores.verdeProfundo,
    fontSize: 23,
    fontWeight: '800',
    marginTop: 16,
    textAlign: 'center',
  },
  exitoTexto: {
    color: colores.textoSecundario,
    fontSize: 14,
    marginBottom: 22,
    marginTop: 8,
    textAlign: 'center',
  },
  exitoAcciones: { gap: 10, marginBottom: 10, width: '100%' },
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
  modal: { backgroundColor: colores.superficie, borderRadius: 22, padding: 22, width: '100%' },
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
