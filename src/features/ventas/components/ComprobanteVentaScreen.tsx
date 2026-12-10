import { router } from 'expo-router';
import { useMemo, useRef } from 'react';
import type { ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ESTADOS_CUOTA } from '@/features/ventas/estadoVenta';
import { useComprobanteViewModel } from '@/features/ventas/hooks/useComprobanteViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, sombras, tipografia, type PaletaTema } from '@/shared/theme/tema';

// RF-20 CA1-CA5/RF-53: comprobante informativo generado y compartido localmente.
export function ComprobanteVentaScreen({ ventaId }: { ventaId: string }) {
  const vm = useComprobanteViewModel(ventaId);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const vistaRef = useRef<ComponentRef<typeof View>>(null);
  const contenido = vm.contenido;
  const cuentasComprobante = contenido?.cuentas ?? [];

  if (vm.cargando) {
    return <CargaPantalla titulo="Preparando comprobante" />;
  }

  if (vm.errorCarga) {
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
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
        <Halos />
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
      <Halos />
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver al detalle"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <View style={styles.volverIcono}>
            <IconoLinea color={tema.primario} nombre="chevron" size={17} />
          </View>
          <Text style={styles.volverTexto}>Detalle</Text>
        </Pressable>
        <View style={styles.tituloFila}>
          <IconoLinea color={tema.primario} nombre="nota" size={21} />
          <Text accessibilityRole="header" style={styles.titulo}>
            Comprobante
          </Text>
        </View>
        {!vm.online && contenido.esProvisional ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · código provisional</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <View ref={vistaRef} collapsable={false} style={styles.documento}>
          <View style={styles.documentoEncabezado}>
            <View style={styles.documentoIdentidad}>
              <View style={styles.documentoIcono}>
                <IconoLinea color={tema.papelAcento} nombre="venta" size={19} />
              </View>
              <View style={styles.documentoIdentidadTexto}>
                {contenido.negocio ? <Text style={styles.negocio}>{contenido.negocio}</Text> : null}
                {contenido.comerciante ? (
                  <Text style={styles.comerciante}>{contenido.comerciante}</Text>
                ) : null}
              </View>
            </View>
            <View style={styles.documentoTituloFila}>
              <View style={styles.documentoTituloTexto}>
                <Text style={styles.documentoTitulo}>{contenido.titulo}</Text>
                <View style={styles.modalidadChip}>
                  <Text style={styles.modalidad}>{contenido.modalidad}</Text>
                </View>
              </View>
            </View>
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
          <View style={styles.total}>
            <Text style={styles.totalEtiqueta}>Total de la venta</Text>
            <Text style={styles.totalMonto}>{formatearDinero(contenido.total)}</Text>
          </View>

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
            style={({ pressed }) => [
              styles.principal,
              sombras(tema).media,
              pressed && { backgroundColor: tema.primarioFuerte },
              vm.generando !== null && styles.deshabilitado,
            ]}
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
            style={({ pressed }) => [
              styles.secundario,
              pressed && { opacity: 0.75 },
              vm.generando !== null && styles.deshabilitado,
            ]}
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

function crearEstilos(tema: PaletaTema) {
  const sombra = sombras(tema);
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
    volverIcono: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    tituloFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm, marginTop: 8 },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
    chipOffline: {
      alignSelf: 'flex-start',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.pill,
      marginTop: 10,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipOfflineTexto: { color: tema.advertencia, fontSize: 11, fontWeight: '700' },
    contenido: { padding: espaciado.xl, paddingBottom: espaciado.xxhuge },
    // El documento conserva papel claro en ambos temas para que el PDF sea legible.
    documento: {
      backgroundColor: tema.papel,
      borderColor: tema.papelBorde,
      borderRadius: radios.xl,
      borderWidth: 1,
      padding: espaciado.lg,
      ...sombra.suave,
    },
    documentoEncabezado: {
      borderBottomColor: tema.papelBorde,
      borderBottomWidth: 1,
      paddingBottom: espaciado.md,
    },
    documentoIdentidad: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    documentoIcono: {
      alignItems: 'center',
      backgroundColor: 'rgba(8, 122, 84, 0.09)',
      borderRadius: radios.md,
      height: 42,
      justifyContent: 'center',
      width: 42,
    },
    documentoIdentidadTexto: { flex: 1 },
    negocio: { color: tema.papelTexto, ...tipografia.cuerpoGrande, fontWeight: '800' },
    comerciante: { color: tema.papelTextoSecundario, ...tipografia.apoyo, marginTop: 2 },
    documentoTituloFila: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
    documentoTituloTexto: { flex: 1 },
    documentoTitulo: { color: tema.papelTexto, ...tipografia.subtitulo, fontWeight: '800' },
    modalidadChip: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(8, 122, 84, 0.09)',
      borderRadius: radios.pill,
      marginTop: 7,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    modalidad: { color: tema.papelAcento, ...tipografia.apoyo, fontWeight: '700' },
    meta: {
      backgroundColor: tema.papelSuave,
      borderColor: tema.papelBorde,
      borderRadius: radios.md,
      borderWidth: 1,
      marginTop: espaciado.md,
      paddingHorizontal: 11,
    },
    metaFila: {
      borderBottomColor: tema.papelBorde,
      borderBottomWidth: 1,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 39,
      paddingVertical: 7,
    },
    metaEtiqueta: { color: tema.papelTextoSecundario, ...tipografia.apoyo, fontWeight: '700' },
    metaValor: { color: tema.papelTexto, flex: 1, ...tipografia.cuerpo, fontWeight: '600', marginLeft: 10, textAlign: 'right' },
    provisional: { color: tema.papelAdvertencia, fontWeight: '700' },
    tabla: { marginTop: espaciado.md },
    tablaFila: {
      borderBottomColor: tema.papelBorde,
      borderBottomWidth: 1,
      flexDirection: 'row',
      minHeight: 38,
      paddingHorizontal: 5,
      paddingVertical: 8,
    },
    tablaCabecera: {
      backgroundColor: 'rgba(8, 122, 84, 0.08)',
      borderBottomWidth: 0,
      borderRadius: radios.sm,
      marginBottom: 4,
      minHeight: 38,
      paddingHorizontal: 7,
    },
    celda: { color: tema.papelTexto, flex: 1, fontSize: 11 },
    celdaConcepto: { flex: 2.2, paddingRight: 5 },
    celdaNum: { fontVariant: ['tabular-nums'], textAlign: 'right' },
    celdaTitulo: { color: tema.papelTextoSecundario, fontSize: 10, fontWeight: '800' },
    total: {
      alignItems: 'center',
      backgroundColor: 'rgba(8, 122, 84, 0.09)',
      borderRadius: radios.md,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: espaciado.md,
      paddingHorizontal: 12,
      paddingVertical: 13,
    },
    totalEtiqueta: { color: tema.papelTextoSecundario, ...tipografia.cuerpo, fontWeight: '700' },
    totalMonto: { color: tema.papelAcento, ...tipografia.cuerpoGrande, fontWeight: '800' },
    bloque: {
      backgroundColor: tema.papelSuave,
      borderColor: tema.papelBorde,
      borderRadius: radios.md,
      borderWidth: 1,
      marginTop: espaciado.md,
      padding: 12,
    },
    bloqueTitulo: { color: tema.papelTexto, ...tipografia.cuerpoGrande, fontWeight: '800' },
    cuota: {
      borderColor: tema.papelBorde,
      backgroundColor: tema.papel,
      borderRadius: radios.md,
      borderWidth: 1,
      marginTop: 8,
      padding: 10,
    },
    cuotaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    cuotaTitulo: { color: tema.papelTexto, fontSize: 14, fontWeight: '800' },
    cuotaEstado: { fontSize: 12, fontWeight: '700' },
    cuotaMeta: { color: tema.papelTextoSecundario, fontSize: 12, marginTop: 2 },
    cuotaMetaFila: { flexDirection: 'row', gap: 4 },
    cuotaMontos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
    cuotaMonto: { color: tema.papelTexto, fontSize: 12, fontWeight: '600' },
    cuentaPago: {
      borderColor: tema.papelBorde,
      backgroundColor: tema.papel,
      borderRadius: radios.sm,
      borderWidth: 1,
      marginTop: 8,
      padding: 10,
    },
    cuentaPagoBanco: { color: tema.papelTexto, ...tipografia.cuerpo, fontWeight: '700' },
    cuentaPagoTitulo: {
      color: tema.papelTextoSecundario,
      fontSize: 11,
      fontWeight: '700',
      marginBottom: 2,
      textTransform: 'uppercase',
    },
    notaBloque: { color: tema.papelTextoSecundario, ...tipografia.apoyo, marginTop: 5 },
    bloqueTexto: { color: tema.papelTexto, ...tipografia.cuerpo, marginTop: 5 },
    saldoTexto: { color: tema.papelAcento, ...tipografia.cuerpoGrande, fontWeight: '800', marginTop: 5 },
    leyenda: {
      borderTopColor: tema.papelBorde,
      borderTopWidth: 1,
      color: tema.papelTextoSecundario,
      ...tipografia.apoyo,
      marginTop: 20,
      paddingTop: 10,
    },
    acciones: { gap: 10, marginTop: 18 },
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
    deshabilitado: { opacity: 0.45 },
    error: { color: tema.error, ...tipografia.cuerpo, marginTop: 12 },
    aviso: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 12 },
    estado: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: espaciado.xxxl },
    estadoTexto: { color: tema.textoSecundario, marginTop: 10 },
    reintentar: { justifyContent: 'center', marginTop: 12, minHeight: 44 },
    reintentarTexto: { color: tema.primario, fontWeight: '700' },
    vacioTitulo: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800' },
  });
}
