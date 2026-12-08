import { router } from 'expo-router';
import { useRef } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ESTADOS_CUOTA } from '@/features/ventas/estadoVenta';
import { useComprobanteViewModel } from '@/features/ventas/hooks/useComprobanteViewModel';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { colores } from '@/shared/theme/colores';

// RF-20 CA1-CA5/RF-53: comprobante informativo generado y compartido localmente.
export function ComprobanteVentaScreen({ ventaId }: { ventaId: string }) {
  const vm = useComprobanteViewModel(ventaId);
  const vistaRef = useRef<ComponentRef<typeof View>>(null);
  const contenido = vm.contenido;
  const cuentasComprobante = contenido?.cuentas ?? [];

  if (vm.cargando) {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.estado}>
          <ActivityIndicator color={colores.primario} />
          <Text accessibilityLiveRegion="polite" style={styles.estadoTexto}>
            Preparando comprobante…
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (vm.errorCarga) {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.estado}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            No pudimos cargar el comprobante.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Reintentar</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (vm.noEncontrado || !contenido) {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.estado}>
          <Text accessibilityRole="header" style={styles.vacioTitulo}>
            No encontramos esta venta
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Volver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver al detalle"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Detalle</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.titulo}>
          Comprobante
        </Text>
        {!vm.online && contenido.esProvisional ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · código provisional</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.contenido}>
        <View ref={vistaRef} collapsable={false} style={styles.documento}>
          <View style={styles.documentoEncabezado}>
            {contenido.negocio ? <Text style={styles.negocio}>{contenido.negocio}</Text> : null}
            {contenido.comerciante ? (
              <Text style={styles.comerciante}>{contenido.comerciante}</Text>
            ) : null}
            <Text style={styles.documentoTitulo}>{contenido.titulo}</Text>
            <Text style={styles.modalidad}>{contenido.modalidad}</Text>
          </View>

          <View style={styles.meta}>
            <View style={styles.metaFila}>
              <Text style={styles.metaEtiqueta}>Código</Text>
              <Text style={styles.metaValor}>
                {contenido.codigo}
                {contenido.esProvisional ? (
                  <Text style={styles.provisional}> · provisional</Text>
                ) : null}
              </Text>
            </View>
            <View style={styles.metaFila}>
              <Text style={styles.metaEtiqueta}>Fecha</Text>
              <Text style={styles.metaValor}>{formatearFechaVisible(contenido.fecha)}</Text>
            </View>
            <View style={styles.metaFila}>
              <Text style={styles.metaEtiqueta}>Cliente</Text>
              <Text style={styles.metaValor}>{contenido.cliente}</Text>
            </View>
            <View style={styles.metaFila}>
              <Text style={styles.metaEtiqueta}>Modalidad</Text>
              <Text style={styles.metaValor}>{contenido.modalidad}</Text>
            </View>
          </View>

          <View style={styles.tabla}>
            <View style={[styles.tablaFila, styles.tablaCabecera]}>
              <Text style={[styles.celda, styles.celdaConcepto, styles.celdaTitulo]}>
                Descripción
              </Text>
              <Text style={[styles.celda, styles.celdaNum, styles.celdaTitulo]}>Cant.</Text>
              <Text style={[styles.celda, styles.celdaNum, styles.celdaTitulo]}>P. unit.</Text>
              <Text style={[styles.celda, styles.celdaNum, styles.celdaTitulo]}>Subtotal</Text>
            </View>
            {contenido.items.map((item, indice) => (
              <View key={indice} style={styles.tablaFila}>
                <Text style={[styles.celda, styles.celdaConcepto]}>{item.concepto}</Text>
                <Text style={[styles.celda, styles.celdaNum]}>{item.cantidad}</Text>
                <Text style={[styles.celda, styles.celdaNum]}>
                  {formatearDinero(item.precioUnitario)}
                </Text>
                <Text style={[styles.celda, styles.celdaNum]}>{formatearDinero(item.subtotal)}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.total}>Total: {formatearDinero(contenido.total)}</Text>

          {contenido.pago ? (
            <View style={styles.bloque}>
              <Text style={styles.bloqueTitulo}>{contenido.pago.etiqueta}</Text>
              <Text style={styles.bloqueTexto}>Monto: {formatearDinero(contenido.pago.monto)}</Text>
              <Text style={styles.bloqueTexto}>Método: {contenido.pago.metodo}</Text>
              {contenido.pago.referencia ? (
                <Text style={styles.bloqueTexto}>Referencia: {contenido.pago.referencia}</Text>
              ) : null}
            </View>
          ) : null}

          {contenido.saldo !== null ? (
            <View style={styles.bloque}>
              <Text style={styles.bloqueTitulo}>Saldo pendiente</Text>
              <Text style={styles.saldoTexto}>{formatearDinero(contenido.saldo)}</Text>
            </View>
          ) : null}

          {contenido.cuotas.length > 0 ? (
            <View style={styles.bloque}>
              <Text style={styles.bloqueTitulo}>Cronograma de cuotas</Text>
              {contenido.cuotas.map((cuota) => (
                <View key={cuota.numero} style={styles.cuota}>
                  <View style={styles.cuotaCabecera}>
                    <Text style={styles.cuotaTitulo}>Cuota {cuota.numero}</Text>
                    <Text style={[styles.cuotaEstado, { color: ESTADOS_CUOTA[cuota.estado].color }]}>
                      {ESTADOS_CUOTA[cuota.estado].texto}
                    </Text>
                  </View>
                  <View style={styles.cuotaMetaFila}>
                    <Text style={styles.cuotaMeta}>Vence</Text>
                    <Text style={styles.cuotaMeta}>{formatearFechaVisible(cuota.fechaVencimiento)}</Text>
                  </View>
                  <View style={styles.cuotaMontos}>
                    <Text style={styles.cuotaMonto}>Monto {formatearDinero(cuota.monto)}</Text>
                    <Text style={styles.cuotaMonto}>Pagado {formatearDinero(cuota.montoPagado)}</Text>
                    <Text style={styles.cuotaMonto}>
                      Pendiente {formatearDinero(Math.max(0, cuota.monto - cuota.montoPagado))}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {cuentasComprobante.length > 0 ? (
            <View style={styles.bloque}>
              <Text style={styles.bloqueTitulo}>Datos para pagos</Text>
              {/* RF-06 CA2/CA3: se explica el propósito y se numeran las cuentas para
                  evitar que se confundan con datos de terceros o con una sola cuenta. */}
              <Text style={styles.notaBloque}>
                Cuentas del comerciante para realizar el pago. Puedes transferir a cualquiera
                de ellas.
              </Text>
              {cuentasComprobante.map((cuenta, indice) => (
                <View key={indice} style={styles.cuentaPago}>
                  <Text style={styles.cuentaPagoTitulo}>
                    Cuenta {indice + 1} de {cuentasComprobante.length}
                  </Text>
                  <Text style={styles.cuentaPagoBanco}>
                    {cuenta.banco} · {cuenta.tipoCuenta}
                  </Text>
                  <Text style={styles.bloqueTexto}>Número: {cuenta.numeroCuenta}</Text>
                  <Text style={styles.bloqueTexto}>Titular: {cuenta.titular}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.leyenda}>{contenido.leyenda}</Text>
        </View>

        {vm.errorGeneracion ? (
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            No pudimos generar el comprobante.
          </Text>
        ) : null}
        {vm.aviso ? (
          <Text accessibilityLiveRegion="polite" style={styles.aviso}>
            {vm.aviso}
          </Text>
        ) : null}

        <View style={styles.acciones}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: vm.generando !== null }}
            disabled={vm.generando !== null}
            onPress={() => void vm.compartirPdf()}
            style={[styles.principal, vm.generando !== null && styles.deshabilitado]}
          >
            <Text style={styles.principalTexto}>
              {vm.generando === 'pdf' ? 'Generando PDF…' : 'Generar PDF y compartir'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: vm.generando !== null }}
            disabled={vm.generando !== null}
            onPress={() => void vm.compartirImagen(vistaRef)}
            style={[styles.secundario, vm.generando !== null && styles.deshabilitado]}
          >
            <Text style={styles.secundarioTexto}>
              {vm.generando === 'imagen' ? 'Generando imagen…' : 'Generar imagen y compartir'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  encabezado: { paddingHorizontal: 20, paddingTop: 8 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800', marginTop: 4 },
  chipOffline: {
    alignSelf: 'flex-start',
    backgroundColor: colores.advertenciaFondo,
    borderRadius: 999,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipOfflineTexto: { color: colores.advertencia, fontSize: 11, fontWeight: '700' },
  contenido: { padding: 20, paddingBottom: 36 },
  documento: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 12,
    borderWidth: 1,
    padding: 18,
  },
  documentoEncabezado: {
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    paddingBottom: 12,
  },
  negocio: { color: colores.verdeProfundo, fontSize: 18, fontWeight: '800' },
  comerciante: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  documentoTitulo: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '800', marginTop: 10 },
  modalidad: { color: colores.primario, fontSize: 14, fontWeight: '700', marginTop: 2 },
  meta: { marginTop: 12 },
  metaFila: {
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    paddingVertical: 7,
  },
  metaEtiqueta: { color: colores.textoSecundario, fontSize: 11, fontWeight: '700' },
  metaValor: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '600', marginTop: 2 },
  provisional: { color: colores.advertencia, fontWeight: '700' },
  tabla: { marginTop: 12 },
  tablaFila: { flexDirection: 'row', paddingVertical: 6 },
  tablaCabecera: { borderBottomColor: colores.borde, borderBottomWidth: 2 },
  celda: { color: colores.textoPrincipal, flex: 1, fontSize: 12 },
  celdaConcepto: { flex: 2.2, paddingRight: 6 },
  celdaNum: { textAlign: 'right' },
  celdaTitulo: { color: colores.textoSecundario, fontWeight: '700' },
  total: {
    color: colores.verdeProfundo,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'right',
  },
  bloque: { borderTopColor: colores.borde, borderTopWidth: 1, marginTop: 16, paddingTop: 12 },
  bloqueTitulo: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  cuota: {
    borderColor: colores.borde,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8,
    padding: 10,
  },
  cuotaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  cuotaTitulo: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '800' },
  cuotaEstado: { fontSize: 12, fontWeight: '700' },
  cuotaMeta: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  cuotaMetaFila: { flexDirection: 'row', gap: 4 },
  cuotaMontos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  cuotaMonto: { color: colores.textoPrincipal, fontSize: 12, fontWeight: '600' },
  cuentaPago: {
    borderColor: colores.borde,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
    padding: 10,
  },
  cuentaPagoBanco: { color: colores.textoPrincipal, fontSize: 13, fontWeight: '700' },
  cuentaPagoTitulo: {
    color: colores.textoSecundario,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  notaBloque: { color: colores.textoSecundario, fontSize: 12, marginTop: 4 },
  bloqueTexto: { color: colores.textoPrincipal, fontSize: 13, marginTop: 4 },
  saldoTexto: { color: colores.verdeProfundo, fontSize: 16, fontWeight: '800', marginTop: 4 },
  leyenda: {
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    color: colores.textoSecundario,
    fontSize: 11,
    marginTop: 20,
    paddingTop: 10,
  },
  acciones: { gap: 10, marginTop: 18 },
  principal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 54,
  },
  principalTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
  secundario: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 50,
  },
  secundarioTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  deshabilitado: { opacity: 0.45 },
  error: { color: colores.error, fontSize: 13, marginTop: 12 },
  aviso: { color: colores.textoSecundario, fontSize: 13, marginTop: 12 },
  estado: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 },
  estadoTexto: { color: colores.textoSecundario, marginTop: 10 },
  reintentar: { justifyContent: 'center', marginTop: 12, minHeight: 44 },
  reintentarTexto: { color: colores.primario, fontWeight: '700' },
  vacioTitulo: { color: colores.verdeProfundo, fontSize: 19, fontWeight: '800' },
});
