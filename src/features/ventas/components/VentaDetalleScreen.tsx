import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ESTADOS_CUOTA, ESTADOS_VENTA, TEXTO_SYNC, TIPOS_PAGO } from '@/features/ventas/estadoVenta';
import { useVentaDetalleViewModel } from '@/features/ventas/hooks/useVentaDetalleViewModel';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { colores } from '@/shared/theme/colores';

const FRECUENCIAS: Record<'semanal' | 'quincenal' | 'mensual', string> = {
  semanal: 'Semanal',
  quincenal: 'Cada 15 días',
  mensual: 'Mensual',
};

// RF-19 CA3/RF-24: detalle común de contado y crédito; secciones según modalidad.
export function VentaDetalleScreen({ ventaId }: { ventaId: string }) {
  const vm = useVentaDetalleViewModel(ventaId);
  const detalle = vm.detalle;

  // RF-19 CA3: volver conserva los filtros de la lista (misma instancia de la pantalla).
  const volver = () => router.back();

  if (vm.cargando && !detalle) {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.estado}>
          <ActivityIndicator color={colores.primario} />
          <Text accessibilityLiveRegion="polite" style={styles.estadoTexto}>
            Cargando detalle…
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (vm.error) {
    return (
      <SafeAreaView style={styles.segura}>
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
  const codigo = detalle.codigoComprobante ?? detalle.codigoProvisional;
  const esProvisional = !detalle.codigoComprobante && !!detalle.codigoProvisional;

  return (
    <SafeAreaView style={styles.segura}>
      <View style={styles.encabezado}>
        <Pressable accessibilityLabel="Volver a ventas" accessibilityRole="button" onPress={volver} style={styles.volver}>
          <Text style={styles.volverTexto}>‹ Ventas</Text>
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

      <ScrollView contentContainerStyle={styles.contenido}>
        <View style={styles.hero}>
          <View style={styles.heroFila}>
            <Text style={styles.heroModalidad}>
              {esCredito ? 'A crédito' : 'Al contado'}
            </Text>
            <View style={[styles.estadoChip, { backgroundColor: estado.fondo }]}>
              <Text style={[styles.estadoChipTexto, { color: estado.textoColor }]}>
                {estado.texto}
              </Text>
            </View>
          </View>
          <Text style={styles.heroEtiqueta}>Total</Text>
          <Text style={styles.heroMonto}>{formatearDinero(detalle.total)}</Text>
        </View>

        <Text style={styles.seccion}>Datos de la venta</Text>
        <View style={styles.tarjeta}>
          <Fila etiqueta="Código">
            <Text style={styles.valor}>
              {codigo ?? 'Sin código'}
              {esProvisional ? <Text style={styles.valorMeta}> · provisional</Text> : null}
            </Text>
          </Fila>
          <Fila etiqueta="Fecha">
            <Text style={styles.valor}>{formatearFechaVisible(detalle.fecha)}</Text>
          </Fila>
          <Fila etiqueta="Cliente">
            <Text style={styles.valor}>{detalle.clienteNombre ?? 'Sin cliente'}</Text>
          </Fila>
          <Fila etiqueta="Modalidad">
            <Text style={styles.valor}>{esCredito ? 'A crédito' : 'Al contado'}</Text>
          </Fila>
          <Fila etiqueta="Estado">
            <Text style={styles.valor}>{estado.texto}</Text>
          </Fila>
          {detalle.motivoAnulacion ? (
            <Fila etiqueta="Motivo de anulación">
              <Text style={styles.valor}>{detalle.motivoAnulacion}</Text>
            </Fila>
          ) : null}
        </View>

        <Text style={styles.seccion}>Ítems</Text>
        <View style={styles.tarjeta}>
          {detalle.items.map((item) => (
            <View key={item.id} style={styles.itemFila}>
              <View style={styles.itemDatos}>
                <Text style={styles.itemConcepto}>{item.concepto}</Text>
                <Text style={styles.itemMeta}>
                  {item.cantidad} × {formatearDinero(item.precioUnitario)}
                </Text>
              </View>
              <Text style={styles.itemSubtotal}>
                {formatearDinero(item.cantidad * item.precioUnitario)}
              </Text>
            </View>
          ))}
          <View style={styles.totalFila}>
            <Text style={styles.totalEtiqueta}>Total</Text>
            <Text style={styles.totalMonto}>{formatearDinero(detalle.total)}</Text>
          </View>
        </View>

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
                </View>
                <Text style={styles.itemSubtotal}>{formatearDinero(pago.monto)}</Text>
              </View>
            ))
          )}
          <View style={styles.totalFila}>
            <Text style={styles.totalEtiqueta}>Pagado</Text>
            <Text style={styles.totalMonto}>{formatearDinero(detalle.pagado)}</Text>
          </View>
          <View style={styles.totalFila}>
            <Text style={styles.totalEtiqueta}>Saldo</Text>
            <Text style={styles.totalMonto}>{formatearDinero(detalle.saldo)}</Text>
          </View>
        </View>

        {esCredito ? (
          <>
            <Text style={styles.seccion}>Cuotas</Text>
            <View style={styles.tarjeta}>
              <Fila etiqueta="Número de cuotas">
                <Text style={styles.valor}>{detalle.numeroCuotas ?? detalle.cuotas.length}</Text>
              </Fila>
              <Fila etiqueta="Frecuencia">
                <Text style={styles.valor}>
                  {detalle.frecuencia ? FRECUENCIAS[detalle.frecuencia] : 'No definida'}
                </Text>
              </Fila>

              {detalle.cuotas.length === 0 ? (
                <Text style={styles.vacioTexto}>Sin cronograma disponible.</Text>
              ) : (
                <>
                  <View style={[styles.cuotaFila, styles.cuotaCabecera]}>
                    <Text style={[styles.cuotaCelda, styles.cuotaTitulo]}>Cuota</Text>
                    <Text style={[styles.cuotaCelda, styles.cuotaTitulo]}>Vence</Text>
                    <Text style={[styles.cuotaCelda, styles.cuotaTitulo]}>Monto</Text>
                    <Text style={[styles.cuotaCelda, styles.cuotaTitulo]}>Pagado</Text>
                    <Text style={[styles.cuotaCelda, styles.cuotaTitulo]}>Estado</Text>
                  </View>
                  {detalle.cuotas.map((cuota) => {
                    const estadoCuota = ESTADOS_CUOTA[cuota.estado];
                    return (
                      <View key={cuota.id} style={styles.cuotaFila}>
                        <Text style={styles.cuotaCelda}>{cuota.numero}</Text>
                        <Text style={styles.cuotaCelda}>
                          {formatearFechaVisible(cuota.fechaVencimiento)}
                        </Text>
                        <Text style={styles.cuotaCelda}>{formatearDinero(cuota.monto)}</Text>
                        <Text style={styles.cuotaCelda}>{formatearDinero(cuota.montoPagado)}</Text>
                        <Text style={[styles.cuotaCelda, { color: estadoCuota.color, fontWeight: '700' }]}>
                          {estadoCuota.texto}
                        </Text>
                      </View>
                    );
                  })}
                </>
              )}
            </View>
          </>
        ) : null}

        <Text style={styles.seccion}>Sincronización</Text>
        <View style={styles.tarjeta}>
          <Text style={styles.valor}>{TEXTO_SYNC[detalle.estadoSync]}</Text>
          {detalle.estadoSync === 'error' && detalle.motivoSync ? (
            <Text style={styles.error}>{detalle.motivoSync}</Text>
          ) : null}
        </View>

        <View style={styles.acciones}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/ventas/${detalle.id}/comprobante` as never)}
            style={styles.secundario}
          >
            <Text style={styles.secundarioTexto}>Ver comprobante</Text>
          </Pressable>
          {esCredito ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/abonos/${detalle.id}/registrar` as never)}
                style={styles.principal}
              >
                <Text style={styles.principalTexto}>Registrar abono</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/abonos/${detalle.id}` as never)}
                style={styles.secundario}
              >
                <Text style={styles.secundarioTexto}>Ver abonos</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <View style={styles.filaDato}>
      <Text style={styles.etiquetaDato}>{etiqueta}</Text>
      {children}
    </View>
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
  hero: {
    backgroundColor: colores.verdeProfundo,
    borderRadius: 20,
    padding: 18,
  },
  heroFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  heroModalidad: { color: colores.mentaClaro, fontSize: 13, fontWeight: '700' },
  estadoChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  estadoChipTexto: { fontSize: 12, fontWeight: '700' },
  heroEtiqueta: { color: colores.mentaClaro, fontSize: 13, fontWeight: '700', marginTop: 12 },
  heroMonto: { color: colores.superficie, fontSize: 32, fontWeight: '800', marginTop: 2 },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 9,
    marginTop: 20,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  filaDato: {
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    paddingVertical: 9,
  },
  etiquetaDato: { color: colores.textoSecundario, fontSize: 12, fontWeight: '700' },
  valor: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '600', marginTop: 2 },
  valorMeta: { color: colores.textoSecundario, fontWeight: '600' },
  itemFila: {
    alignItems: 'center',
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
  },
  itemDatos: { flex: 1 },
  itemConcepto: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '700' },
  itemMeta: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  itemSubtotal: { color: colores.verdeProfundo, fontSize: 15, fontWeight: '800' },
  pagoFila: {
    alignItems: 'center',
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
  },
  totalFila: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  totalEtiqueta: { color: colores.textoSecundario, fontSize: 14, fontWeight: '700' },
  totalMonto: { color: colores.verdeProfundo, fontSize: 16, fontWeight: '800' },
  cuotaFila: {
    alignItems: 'center',
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 8,
  },
  cuotaCabecera: { borderTopWidth: 0 },
  cuotaCelda: { color: colores.textoPrincipal, flex: 1, fontSize: 12 },
  cuotaTitulo: { color: colores.textoSecundario, fontWeight: '700' },
  acciones: { gap: 10, marginTop: 20 },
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
  estado: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 },
  estadoTexto: { color: colores.textoSecundario, marginTop: 10 },
  error: { color: colores.error, fontSize: 13, marginTop: 6 },
  reintentar: { justifyContent: 'center', marginTop: 12, minHeight: 44 },
  reintentarTexto: { color: colores.primario, fontWeight: '700' },
  volverEnlace: { justifyContent: 'center', marginTop: 8, minHeight: 44 },
  vacioTitulo: { color: colores.verdeProfundo, fontSize: 19, fontWeight: '800' },
  vacioTexto: { color: colores.textoSecundario, fontSize: 13, paddingVertical: 8 },
});
