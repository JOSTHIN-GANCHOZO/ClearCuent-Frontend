import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { CuotaCalculada, Frecuencia } from '@/features/ventas/utils/cronogramaCuotas';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { SelectorImagenComprobante } from '@/shared/components/SelectorImagenComprobante';
import { SelectorMetodoPago } from '@/shared/components/SelectorMetodoPago';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { esHoyEnZona, formatearFechaCorta } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  total: number;
  conPagoInicial: boolean;
  pagoInicial: number;
  metodoPago: 'efectivo' | 'transferencia' | undefined;
  referencia: string;
  comprobanteUri: string | null;
  numeroCuotas: number;
  frecuencia: Frecuencia;
  fechaPrimeraCuota: string;
  hoyNegocio: string;
  zonaHoraria: string;
  cronograma: readonly CuotaCalculada[];
  avisoRevision: string | null;
  onActivarPagoInicial: (activo: boolean) => void;
  onCambiarPagoInicial: (centavos: number) => void;
  onCambiarMetodoPago: (metodo: 'efectivo' | 'transferencia') => void;
  onCambiarReferencia: (texto: string) => void;
  onCambiarComprobanteUri: (uri: string | null) => void;
  onCambiarNumeroCuotas: (n: number) => void;
  onCambiarFrecuencia: (f: Frecuencia) => void;
  onCambiarFechaPrimeraCuota: (fecha: string) => void;
  onPasarAContado?: () => void;
};

// RF-17/RF-18: paso 3 organizado en Pago de hoy, Plan de cobro y Vista previa del cobro.
export function PasoCondicionesCredito({
  total,
  conPagoInicial,
  pagoInicial,
  metodoPago,
  referencia,
  comprobanteUri,
  numeroCuotas,
  frecuencia,
  fechaPrimeraCuota,
  hoyNegocio,
  zonaHoraria,
  cronograma,
  avisoRevision,
  onActivarPagoInicial,
  onCambiarPagoInicial,
  onCambiarMetodoPago,
  onCambiarReferencia,
  onCambiarComprobanteUri,
  onCambiarNumeroCuotas,
  onCambiarFrecuencia,
  onCambiarFechaPrimeraCuota,
  onPasarAContado,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [mostrarFecha, setMostrarFecha] = useState(false);
  const [pagoTexto, setPagoTexto] = useState(() =>
    pagoInicial > 0 ? (pagoInicial / 100).toFixed(2).replace('.', ',') : '',
  );
  const inputPagoRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (conPagoInicial && total > 0 && pagoInicial > total) {
      inputPagoRef.current?.focus();
    }
  }, [conPagoInicial, pagoInicial, total]);

  const esHoy = esHoyEnZona(fechaPrimeraCuota, zonaHoraria);
  const saldoFinanciar = Math.max(0, total - (conPagoInicial ? pagoInicial : 0));

  const errorPago =
    conPagoInicial && total > 0 && pagoInicial >= total
      ? pagoInicial === total
        ? 'Con este pago no queda saldo a crédito.'
        : `El pago inicial supera el total de ${formatearDinero(total)}.`
      : null;

  const descripcionCuotas = useMemo(() => {
    if (cronograma.length === 0) return 'Configura las condiciones para calcular el plan.';
    if (numeroCuotas === 1) {
      return `Pago único el ${formatearFechaCorta(fechaPrimeraCuota)}`;
    }
    const base = cronograma[0].monto;
    const ultima = cronograma[cronograma.length - 1].monto;
    if (base === ultima) {
      return `${numeroCuotas} cuotas de ${formatearDinero(base)} · Sin intereses`;
    }
    return `${numeroCuotas - 1} cuotas de ${formatearDinero(base)} y última de ${formatearDinero(ultima)} · Sin intereses`;
  }, [cronograma, fechaPrimeraCuota, numeroCuotas]);

  return (
    <View style={styles.contenedor}>
      <View style={styles.totalBarra}>
        <Text style={styles.totalBarraLbl}>Total de la venta</Text>
        <Text style={styles.totalBarraVal}>{formatearDinero(total)}</Text>
      </View>

      {avisoRevision ? (
        <View style={styles.avisoAlerta} accessibilityLiveRegion="assertive">
          <Text style={styles.avisoAlertaTxt}>{avisoRevision}</Text>
        </View>
      ) : null}

      {/* Grupo 1: Pago de hoy */}
      <View style={styles.tarjeta}>
        <Text style={styles.tarjetaTitulo}>Pago de hoy</Text>
        <View style={styles.opciones}>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: !conPagoInicial }}
            onPress={() => {
              onActivarPagoInicial(false);
              setPagoTexto('');
            }}
            style={[styles.opcion, !conPagoInicial && styles.opcionActiva]}
          >
            <Text style={[styles.opcionTxt, !conPagoInicial && styles.opcionTxtActiva]}>
              Sin pago inicial
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: conPagoInicial }}
            onPress={() => onActivarPagoInicial(true)}
            style={[styles.opcion, conPagoInicial && styles.opcionActiva]}
          >
            <Text style={[styles.opcionTxt, conPagoInicial && styles.opcionTxtActiva]}>
              Con pago inicial
            </Text>
          </Pressable>
        </View>

        {!conPagoInicial ? (
          <Text style={styles.resumenInline}>Recibido hoy {formatearDinero(0)}</Text>
        ) : (
          <View style={styles.bloquePago}>
            <Text style={styles.etiqueta}>Monto recibido hoy</Text>
            <View style={styles.inputDinero}>
              <Text style={styles.simboloDinero}>$</Text>
              <TextInput
                ref={inputPagoRef}
                accessibilityLabel="Pago inicial en dólares"
                keyboardType="decimal-pad"
                onChangeText={(v) => {
                  setPagoTexto(v);
                  onCambiarPagoInicial(textoACentavos(v) ?? 0);
                }}
                onSubmitEditing={Keyboard.dismiss}
                placeholder="0,00"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="done"
                style={styles.inputDineroCampo}
                value={pagoTexto}
              />
            </View>
            {errorPago ? (
              <View style={styles.errorBox}>
                <Text accessibilityLiveRegion="assertive" style={styles.error}>
                  {errorPago}
                </Text>
                {pagoInicial === total && onPasarAContado ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={onPasarAContado}
                    style={styles.contadoBtn}
                  >
                    <Text style={styles.contadoBtnTxt}>Pasar a venta al contado</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {pagoInicial > 0 ? (
              <>
                <Text style={styles.etiqueta}>Método del pago inicial</Text>
                <SelectorMetodoPago
                  obtenerAccessibilityLabel={(m) =>
                    m === 'efectivo'
                      ? 'Pago inicial realizado en efectivo'
                      : 'Pago inicial realizado por transferencia'
                  }
                  onSeleccionar={(m) => {
                    Keyboard.dismiss();
                    onCambiarMetodoPago(m);
                  }}
                  valor={metodoPago}
                />
                {!metodoPago ? (
                  <Text style={styles.error}>Selecciona efectivo o transferencia.</Text>
                ) : null}

                {metodoPago === 'transferencia' ? (
                  <>
                    <Text style={styles.etiqueta}>Referencia opcional</Text>
                    <TextInput
                      accessibilityLabel="Referencia de transferencia"
                      maxLength={120}
                      onChangeText={onCambiarReferencia}
                      placeholder="Ej. comprobante 1234"
                      placeholderTextColor={tema.textoPlaceholder}
                      style={styles.input}
                      value={referencia}
                    />
                    <SelectorImagenComprobante
                      onCambiar={onCambiarComprobanteUri}
                      uri={comprobanteUri}
                    />
                  </>
                ) : null}
              </>
            ) : null}
          </View>
        )}
      </View>

      {/* Grupo 2: Plan de cobro */}
      <View style={styles.tarjeta}>
        <Text style={styles.tarjetaTitulo}>Plan de cobro</Text>

        <Text style={styles.etiqueta}>Número de cuotas</Text>
        <View style={styles.contadorFila}>
          <Pressable
            accessibilityLabel="Quitar una cuota"
            accessibilityRole="button"
            onPress={() => onCambiarNumeroCuotas(Math.max(1, numeroCuotas - 1))}
            style={styles.contadorBtn}
          >
            <Text style={styles.contadorSimbolo}>−</Text>
          </Pressable>
          <TextInput
            accessibilityLabel="Número de cuotas"
            keyboardType="number-pad"
            onChangeText={(v) => onCambiarNumeroCuotas(Number(v) || 0)}
            style={styles.contadorCampo}
            value={numeroCuotas ? String(numeroCuotas) : ''}
          />
          <Pressable
            accessibilityLabel="Agregar una cuota"
            accessibilityRole="button"
            onPress={() => onCambiarNumeroCuotas(Math.min(12, numeroCuotas + 1))}
            style={styles.contadorBtn}
          >
            <Text style={styles.contadorSimbolo}>+</Text>
          </Pressable>
        </View>
        {numeroCuotas < 1 || numeroCuotas > 12 ? (
          <Text style={styles.error}>Debe estar entre 1 y 12 cuotas.</Text>
        ) : null}

        {numeroCuotas >= 2 ? (
          <>
            <Text style={styles.etiqueta}>Frecuencia</Text>
            <View style={styles.opciones}>
              {(['semanal', 'quincenal', 'mensual'] as const).map((f) => {
                const activa = frecuencia === f;
                const label = f === 'semanal' ? 'Semanal' : f === 'quincenal' ? 'Cada 15 días' : 'Mensual';
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: activa }}
                    key={f}
                    onPress={() => onCambiarFrecuencia(f)}
                    style={[styles.opcion, activa && styles.opcionActiva]}
                  >
                    <Text style={[styles.opcionTxt, activa && styles.opcionTxtActiva]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        <Text style={styles.etiqueta}>
          {numeroCuotas === 1 ? 'Fecha de vencimiento' : 'Primer vencimiento'}
        </Text>
        <View style={styles.fechaFila}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMostrarFecha(true)}
            style={styles.fechaBoton}
          >
            <IconoLinea color={tema.primario} nombre="reloj" size={18} />
            <Text style={styles.fechaTexto}>{formatearFechaCorta(fechaPrimeraCuota)}</Text>
            {esHoy ? (
              <View style={styles.hoyBadge}>
                <Text style={styles.hoyBadgeTxt}>Hoy</Text>
              </View>
            ) : null}
          </Pressable>

          {!esHoy ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onCambiarFechaPrimeraCuota(hoyNegocio)}
              style={styles.usarHoyBtn}
            >
              <Text style={styles.usarHoyTxt}>Usar hoy</Text>
            </Pressable>
          ) : null}
        </View>

        {mostrarFecha ? (
          <DateTimePicker
            minimumDate={parseISO(hoyNegocio)}
            mode="date"
            onChange={(_, fecha) => {
              setMostrarFecha(Platform.OS === 'ios');
              if (fecha) onCambiarFechaPrimeraCuota(format(fecha, 'yyyy-MM-dd'));
            }}
            value={parseISO(fechaPrimeraCuota)}
          />
        ) : null}
      </View>

      {/* Grupo 3: Vista previa del cobro */}
      <View style={styles.saldoTarjeta}>
        <Text style={styles.saldoEtiqueta}>Quedan por cobrar</Text>
        <Text style={styles.saldoMonto}>{formatearDinero(saldoFinanciar)}</Text>
        <Text style={styles.saldoMeta}>{descripcionCuotas}</Text>
      </View>
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: { gap: espaciado.md },
    totalBarra: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    totalBarraLbl: { color: tema.textoSecundario, fontSize: 14, fontWeight: '700' },
    totalBarraVal: { color: tema.textoPrincipal, fontSize: 17, fontWeight: '800' },
    avisoAlerta: {
      backgroundColor: tema.advertenciaFondo,
      borderColor: tema.advertencia,
      borderRadius: radios.md,
      borderWidth: 1,
      padding: 12,
    },
    avisoAlertaTxt: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '700' },
    tarjeta: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 10,
      padding: 14,
    },
    tarjetaTitulo: { ...tipografia.subtitulo, color: tema.textoPrincipal, fontWeight: '800' },
    opciones: { flexDirection: 'row', gap: 8 },
    opcion: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 8,
    },
    opcionActiva: { backgroundColor: tema.exitoFondo, borderColor: tema.primario },
    opcionTxt: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700', textAlign: 'center' },
    opcionTxtActiva: { color: tema.primario },
    resumenInline: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    bloquePago: { gap: 8 },
    etiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700', marginTop: 2 },
    inputDinero: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 48,
      paddingHorizontal: 12,
    },
    simboloDinero: { color: tema.textoSecundario, fontSize: 16, fontWeight: '700', marginRight: 4 },
    inputDineroCampo: { color: tema.textoPrincipal, flex: 1, fontSize: 16 },
    input: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 15,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    errorBox: { gap: 6 },
    error: { color: tema.error, fontSize: 13, fontWeight: '600' },
    contadoBtn: {
      alignSelf: 'flex-start',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.md,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    contadoBtnTxt: { color: tema.primario, fontSize: 13, fontWeight: '700' },
    contadorFila: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    contadorBtn: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      height: 48,
      justifyContent: 'center',
      width: 52,
    },
    contadorSimbolo: { color: tema.textoPrincipal, fontSize: 20, fontWeight: '700' },
    contadorCampo: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 17,
      fontWeight: '800',
      minHeight: 48,
      textAlign: 'center',
    },
    fechaFila: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    fechaBoton: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    fechaTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 15, fontWeight: '700' },
    hoyBadge: {
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    hoyBadgeTxt: { color: tema.primario, fontSize: 12, fontWeight: '800' },
    usarHoyBtn: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.md,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 12,
    },
    usarHoyTxt: { color: tema.primario, fontSize: 13, fontWeight: '700' },
    saldoTarjeta: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 4,
      padding: 16,
    },
    saldoEtiqueta: { color: tema.primario, fontSize: 13, fontWeight: '700' },
    saldoMonto: { color: tema.primario, fontSize: 26, fontWeight: '800' },
    saldoMeta: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '600' },
  });
}
