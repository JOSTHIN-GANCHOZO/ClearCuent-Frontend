import { router } from 'expo-router';
import { useMemo, useRef } from 'react';
import type { ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useComprobanteAbonoViewModel } from '@/features/abonos/hooks/useComprobanteAbonoViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

// RF-26: comprobante individual de abono (cuotas afectadas, saldo y próximo vencimiento).
export function ComprobanteAbonoScreen({ abonoId }: { abonoId: string }) {
  const vm = useComprobanteAbonoViewModel(abonoId);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const papelRef = useRef<ComponentRef<typeof View>>(null);

  if (vm.cargando) {
    return <CargaPantalla titulo="Preparando comprobante" />;
  }

  if (vm.errorCarga) {
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
        <View style={styles.estado}>
          <Text accessibilityLiveRegion="assertive" style={styles.vacioTitulo}>
            No pudimos cargar el comprobante del abono
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Reintentar</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (vm.noEncontrado || !vm.contenido) {
    return (
      <SafeAreaView style={styles.segura}>
        <Halos />
        <View style={styles.estado}>
          <Text accessibilityRole="header" style={styles.vacioTitulo}>
            Comprobante de abono no disponible
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.reintentar}>
            <Text style={styles.reintentarTexto}>Volver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const c = vm.contenido;

  return (
    <SafeAreaView style={styles.segura}>
      <Halos />
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <View style={styles.volverIcono}>
            <View style={styles.volverChevron}>
              <IconoLinea color={tema.primario} nombre="chevron" size={16} />
            </View>
          </View>
          <Text style={styles.volverTexto}>Volver</Text>
        </Pressable>
        <View style={styles.tituloFila}>
          <IconoLinea color={tema.primario} nombre="nota" size={21} />
          <Text accessibilityRole="header" style={styles.titulo}>
            Comprobante de abono
          </Text>
        </View>
        {!vm.online && c.esProvisional ? (
          <View style={styles.chipOffline}>
            <Text style={styles.chipOfflineTexto}>Sin conexión · código provisional</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <View ref={papelRef} collapsable={false} style={styles.papel}>
          <View style={styles.papelEncabezado}>
            {c.negocio ? <Text style={styles.negocio}>{c.negocio}</Text> : null}
            {c.comerciante ? <Text style={styles.comerciante}>{c.comerciante}</Text> : null}
            <Text style={styles.papelTitulo}>{c.titulo}</Text>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaEtiqueta}>Código</Text>
              <Text style={styles.metaValor}>
                {c.codigo}
                {c.esProvisional ? ' (provisional)' : ''}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaEtiqueta}>Fecha</Text>
              <Text style={styles.metaValor}>{formatearFechaVisible(c.fecha)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaEtiqueta}>Cliente</Text>
              <Text style={styles.metaValor}>{c.cliente}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaEtiqueta}>Método de pago</Text>
              <Text style={styles.metaValor}>
                {c.metodoPago}
                {c.referencia ? ` · Ref. ${c.referencia}` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.montoCaja}>
            <Text style={styles.montoEtiqueta}>Monto abonado</Text>
            <Text style={styles.montoValor}>{formatearDinero(c.monto)}</Text>
          </View>

          <View style={styles.bloque}>
            <Text style={styles.bloqueTitulo}>Cuotas afectadas</Text>
            {c.cuotasAfectadas.length === 0 ? (
              <Text style={styles.bloqueTexto}>Sin desglose de cuotas.</Text>
            ) : (
              c.cuotasAfectadas.map((q) => (
                <View key={q.numero} style={styles.cuotaFila}>
                  <Text style={styles.bloqueTexto}>
                    Cuota #{q.numero} (vence {formatearFechaVisible(q.fechaVencimiento)})
                  </Text>
                  <Text style={styles.cuotaMonto}>{formatearDinero(q.montoAplicado)}</Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.bloque}>
            <Text style={styles.bloqueTitulo}>Saldo actualizado</Text>
            <Text style={styles.saldoValor}>{formatearDinero(c.saldoActualizado)}</Text>
            {c.proximoVencimiento ? (
              <Text style={styles.bloqueTexto}>
                Próximo vencimiento: Cuota #{c.proximoVencimiento.numero} ·{' '}
                {formatearFechaVisible(c.proximoVencimiento.fechaVencimiento)} ·{' '}
                {formatearDinero(c.proximoVencimiento.saldoCuota)}
              </Text>
            ) : (
              <Text style={styles.bloqueTexto}>Crédito saldado.</Text>
            )}
          </View>

          {c.cuentas.length > 0 ? (
            <View style={styles.bloque}>
              <Text style={styles.bloqueTitulo}>Datos para pagos</Text>
              {c.cuentas.map((cta, idx) => (
                <Text key={`${cta.banco}-${idx}`} style={styles.bloqueTexto}>
                  {cta.banco} · {cta.tipoCuenta} · {cta.numeroCuenta} ({cta.titular})
                </Text>
              ))}
            </View>
          ) : null}

          <Text style={styles.leyenda}>{c.leyenda}</Text>
        </View>

        {vm.aviso ? (
          <View style={styles.avisoCaja}>
            <Text style={styles.avisoTexto}>{vm.aviso}</Text>
          </View>
        ) : null}
        {vm.errorGeneracion ? (
          <View style={styles.errorCaja}>
            <Text style={styles.errorTexto}>No pudimos generar el comprobante.</Text>
          </View>
        ) : null}

        <View style={styles.acciones}>
          <Boton
            cargando={vm.generando === 'pdf'}
            onPress={() => void vm.compartirPdf()}
            titulo="Compartir PDF"
          />
          <Boton
            cargando={vm.generando === 'imagen'}
            onPress={() => void vm.compartirImagen(papelRef)}
            titulo="Compartir imagen"
            variante="secundario"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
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
      gap: 8,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
    volverIcono: { alignItems: 'center', height: 20, justifyContent: 'center', width: 20 },
    volverChevron: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpoGrande, fontWeight: '700' },
    tituloFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 6 },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800' },
    chipOffline: {
      alignSelf: 'flex-start',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.pill,
      marginTop: 8,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipOfflineTexto: { color: tema.advertencia, fontSize: 12, fontWeight: '700' },
    contenido: { gap: espaciado.md, padding: espaciado.xl, paddingBottom: espaciado.xxl },
    papel: {
      backgroundColor: tema.papel,
      borderColor: tema.papelBorde,
      borderRadius: radios.xl,
      borderWidth: 1,
      padding: espaciado.lg,
    },
    papelEncabezado: {
      borderBottomColor: tema.papelAcento,
      borderBottomWidth: 2,
      marginBottom: espaciado.md,
      paddingBottom: espaciado.sm,
    },
    negocio: { color: tema.papelTexto, fontSize: 15, fontWeight: '800' },
    comerciante: { color: tema.papelTextoSecundario, fontSize: 12 },
    papelTitulo: { color: tema.papelAcento, fontSize: 18, fontWeight: '800', marginTop: 4 },
    metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: espaciado.md },
    metaItem: { minWidth: '46%' },
    metaEtiqueta: { color: tema.papelTextoSecundario, fontSize: 11, fontWeight: '600' },
    metaValor: { color: tema.papelTexto, fontSize: 13, fontWeight: '700', marginTop: 1 },
    montoCaja: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    montoEtiqueta: { color: tema.papelTextoSecundario, fontSize: 13, fontWeight: '700' },
    montoValor: { color: tema.papelAcento, fontSize: 20, fontWeight: '800' },
    bloque: {
      borderColor: tema.papelBorde,
      borderRadius: radios.md,
      borderWidth: 1,
      marginBottom: espaciado.sm,
      padding: espaciado.md,
    },
    bloqueTitulo: { color: tema.papelTexto, fontSize: 13, fontWeight: '800', marginBottom: 4 },
    bloqueTexto: { color: tema.papelTextoSecundario, fontSize: 12, marginTop: 2 },
    cuotaFila: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
    cuotaMonto: { color: tema.papelTexto, fontSize: 12, fontWeight: '700' },
    saldoValor: { color: tema.papelTexto, fontSize: 16, fontWeight: '800', marginBottom: 2 },
    leyenda: { color: tema.papelTextoSecundario, fontSize: 11, marginTop: espaciado.md, textAlign: 'center' },
    avisoCaja: { backgroundColor: tema.exitoFondo, borderRadius: radios.md, padding: espaciado.md },
    avisoTexto: { color: tema.exito, fontSize: 13, fontWeight: '600' },
    errorCaja: { backgroundColor: tema.errorFondo, borderRadius: radios.md, padding: espaciado.md },
    errorTexto: { color: tema.error, fontSize: 13, fontWeight: '600' },
    acciones: { gap: espaciado.sm },
    estado: { alignItems: 'center', flex: 1, gap: espaciado.md, justifyContent: 'center', padding: espaciado.xl },
    vacioTitulo: { color: tema.textoPrincipal, ...tipografia.subtitulo, textAlign: 'center' },
    reintentar: { backgroundColor: tema.primario, borderRadius: radios.pill, paddingHorizontal: 18, paddingVertical: 10 },
    reintentarTexto: { color: tema.heroTexto, fontWeight: '700' },
  });
}
