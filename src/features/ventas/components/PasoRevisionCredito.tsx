import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ClienteLocal } from '@/db/clientes.repository';
import { TarjetaBordeRotatorio } from '@/features/ventas/components/TarjetaBordeRotatorio';
import type { ItemCarritoCredito } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import type { CuotaCalculada, Frecuencia } from '@/features/ventas/utils/cronogramaCuotas';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaCorta } from '@/shared/fechas';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  cliente: ClienteLocal | undefined;
  items: readonly ItemCarritoCredito[];
  total: number;
  pagoInicial: number;
  metodoPago: 'efectivo' | 'transferencia' | undefined;
  numeroCuotas: number;
  frecuencia: Frecuencia;
  cronograma: readonly CuotaCalculada[];
  reducirMovimiento?: boolean;
  onEditarCliente: () => void;
  onEditarProductos: () => void;
  onEditarCredito: () => void;
};

// RF-17 CA6: revisión en orden Cliente -> Resumen económico -> Productos -> Plan de cobro.
export function PasoRevisionCredito({
  cliente,
  items,
  total,
  pagoInicial,
  metodoPago,
  numeroCuotas,
  frecuencia,
  cronograma,
  reducirMovimiento = false,
  onEditarCliente,
  onEditarProductos,
  onEditarCredito,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [verTodosProductos, setVerTodosProductos] = useState(false);
  const [verTodoCronograma, setVerTodoCronograma] = useState(false);

  const saldoPorCobrar = Math.max(0, total - pagoInicial);
  const productosVisibles =
    items.length > 5 && !verTodosProductos ? items.slice(0, 3) : items;

  const saldoClienteActual =
    cliente && 'saldoPendiente' in cliente
      ? Number((cliente as { saldoPendiente?: number }).saldoPendiente ?? 0)
      : 0;
  const superaLimite =
    cliente &&
    cliente.limiteCredito !== null &&
    cliente.limiteCredito !== undefined &&
    saldoClienteActual + total > cliente.limiteCredito;

  return (
    <View style={styles.contenedor}>
      {/* 1. Cliente con borde dinámico y diseño profesional */}
      <TarjetaBordeRotatorio
        activo={!reducirMovimiento}
        colorBase={tema.borde}
        colorBrillo={tema.menta}
      >
        <View style={styles.clienteTarjeta}>
          <View style={styles.cabeceraBloque}>
            <Text style={styles.bloqueTitulo}>Cliente</Text>
            <Pressable
              accessibilityRole="button"
              onPress={onEditarCliente}
              style={styles.editarPill}
            >
              <Text style={styles.editarTxt}>Editar cliente</Text>
            </Pressable>
          </View>
          <View style={styles.clienteFila}>
            <View style={styles.clienteAvatar}>
              <Text style={styles.clienteAvatarTxt}>
                {inicialesNombre(cliente?.nombre ?? 'Cliente')}
              </Text>
            </View>
            <View style={styles.clienteInfo}>
              <Text numberOfLines={1} style={styles.clienteNombre}>
                {cliente?.nombre ?? 'Cliente seleccionado'}
              </Text>
              {cliente?.telefono ? (
                <Text numberOfLines={1} style={styles.clienteDato}>
                  {cliente.telefono}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </TarjetaBordeRotatorio>

      {/* 2. Resumen económico con degradado verde ClearCuent */}
      <TarjetaHero estilo={styles.hero}>
        <Text style={styles.heroEtiqueta}>Saldo por cobrar</Text>
        <Text style={styles.heroMonto}>{formatearDinero(saldoPorCobrar)}</Text>

        <View style={styles.heroSeparador} />

        <View style={styles.heroFila}>
          <Text style={styles.heroLbl}>Total de la venta</Text>
          <Text style={styles.heroVal}>{formatearDinero(total)}</Text>
        </View>
        <View style={styles.heroFila}>
          <Text style={styles.heroLbl}>Recibido hoy</Text>
          <Text style={styles.heroVal}>
            {formatearDinero(pagoInicial)}
            {pagoInicial > 0 && metodoPago
              ? ` (${metodoPago === 'efectivo' ? 'efectivo' : 'transferencia'})`
              : ''}
          </Text>
        </View>
      </TarjetaHero>

      {/* 3. Productos */}
      <View style={styles.tarjeta}>
        <View style={styles.cabeceraBloque}>
          <Text style={styles.bloqueTitulo}>Productos ({items.length})</Text>
          <Pressable accessibilityRole="button" onPress={onEditarProductos}>
            <Text style={styles.editarTxt}>Editar productos</Text>
          </Pressable>
        </View>

        {productosVisibles.map((item, idx) => {
          const subtotal = item.cantidad * item.precioUnitario;
          return (
            <View key={item.lineaId ?? `rev-${idx}`} style={styles.productoFila}>
              <View style={styles.productoIzq}>
                <Text numberOfLines={1} style={styles.productoNombre}>
                  {item.concepto}
                </Text>
                <Text style={styles.productoDetalle}>
                  {item.cantidad} × {formatearDinero(item.precioUnitario)}
                </Text>
              </View>
              <Text style={styles.productoSubtotal}>{formatearDinero(subtotal)}</Text>
            </View>
          );
        })}

        {items.length > 5 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setVerTodosProductos((v) => !v)}
            style={styles.toggleLista}
          >
            <Text style={styles.toggleListaTxt}>
              {verTodosProductos ? 'Ver menos productos' : `Ver los ${items.length} productos`}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* 4. Plan de cobro */}
      <View style={styles.tarjeta}>
        <View style={styles.cabeceraBloque}>
          <Text style={styles.bloqueTitulo}>Plan de cobro</Text>
          <Pressable accessibilityRole="button" onPress={onEditarCredito}>
            <Text style={styles.editarTxt}>Editar crédito</Text>
          </Pressable>
        </View>

        <Text style={styles.planMeta}>
          {numeroCuotas === 1
            ? 'Pago único · Sin intereses'
            : `${numeroCuotas} cuotas · ${
                frecuencia === 'quincenal'
                  ? 'Cada 15 días'
                  : frecuencia === 'semanal'
                    ? 'Semanal'
                    : 'Mensual'
              } · Sin intereses`}
        </Text>

        {cronograma.length > 4 && !verTodoCronograma ? (
          <>
            <View style={styles.cuotaFila}>
              <Text style={styles.cuotaTxt}>
                Cuota 1 · {formatearFechaCorta(cronograma[0].fechaVencimiento)}
              </Text>
              <Text style={styles.cuotaMonto}>{formatearDinero(cronograma[0].monto)}</Text>
            </View>
            <View style={styles.cuotaFila}>
              <Text style={styles.cuotaTxt}>
                Cuota {cronograma.length} ·{' '}
                {formatearFechaCorta(cronograma[cronograma.length - 1].fechaVencimiento)}
              </Text>
              <Text style={styles.cuotaMonto}>
                {formatearDinero(cronograma[cronograma.length - 1].monto)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setVerTodoCronograma(true)}
              style={styles.toggleLista}
            >
              <Text style={styles.toggleListaTxt}>
                Ver las {cronograma.length} cuotas
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            {cronograma.map((cuota) => (
              <View key={cuota.numero} style={styles.cuotaFila}>
                <Text style={styles.cuotaTxt}>
                  {numeroCuotas === 1 ? 'Vencimiento' : `Cuota ${cuota.numero}`} ·{' '}
                  {formatearFechaCorta(cuota.fechaVencimiento)}
                </Text>
                <Text style={styles.cuotaMonto}>{formatearDinero(cuota.monto)}</Text>
              </View>
            ))}
            {cronograma.length > 4 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setVerTodoCronograma(false)}
                style={styles.toggleLista}
              >
                <Text style={styles.toggleListaTxt}>Ocultar cronograma</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      {superaLimite && cliente?.limiteCredito ? (
        <View style={styles.avisoLimite}>
          <Text style={styles.avisoLimiteTitulo}>Límite de crédito superado</Text>
          <Text style={styles.avisoLimiteTxt}>
            Límite configurado: {formatearDinero(cliente.limiteCredito)}. Con esta venta la deuda
            sería {formatearDinero(saldoClienteActual + total)}. Puedes continuar bajo tu
            autorización.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: { gap: espaciado.md },
    tarjeta: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 8,
      padding: 14,
    },
    cabeceraBloque: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    bloqueTitulo: { color: tema.textoSecundario, fontSize: 12.5, fontWeight: '800', textTransform: 'uppercase' },
    editarPill: {
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    editarTxt: { color: tema.primario, fontSize: 12.5, fontWeight: '800' },
    clienteTarjeta: {
      backgroundColor: tema.superficie,
      borderRadius: radios.md,
      gap: 10,
      padding: 14,
    },
    clienteFila: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    clienteAvatar: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.menta,
      borderRadius: 999,
      borderWidth: 1,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    clienteAvatarTxt: { color: tema.primario, fontSize: 15, fontWeight: '800' },
    clienteInfo: { flex: 1, gap: 2 },
    clienteNombre: { ...tipografia.subtitulo, color: tema.textoPrincipal, fontWeight: '800' },
    clienteDato: { color: tema.textoSecundario, fontSize: 13.5, fontWeight: '600' },
    hero: { gap: 8, padding: 18 },
    heroEtiqueta: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, fontSize: 30, fontWeight: '800' },
    heroSeparador: { backgroundColor: tema.heroBorde, height: 1, marginVertical: 4 },
    heroFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    heroLbl: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '600' },
    heroVal: { color: tema.heroTexto, fontSize: 14, fontWeight: '700' },
    productoFila: {
      alignItems: 'center',
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: 8,
    },
    productoIzq: { flex: 1, paddingRight: 8 },
    productoNombre: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700' },
    productoDetalle: { color: tema.textoSecundario, fontSize: 13 },
    productoSubtotal: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800' },
    toggleLista: { alignItems: 'center', paddingTop: 6 },
    toggleListaTxt: { color: tema.primario, fontSize: 13, fontWeight: '800' },
    planMeta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    cuotaFila: {
      alignItems: 'center',
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: 8,
    },
    cuotaTxt: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '600' },
    cuotaMonto: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800' },
    avisoLimite: {
      backgroundColor: tema.advertenciaFondo,
      borderColor: tema.advertencia,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 4,
      padding: 14,
    },
    avisoLimiteTitulo: { color: tema.advertencia, fontSize: 14, fontWeight: '800' },
    avisoLimiteTxt: { color: tema.textoPrincipal, fontSize: 13, lineHeight: 18 },
  });
}
