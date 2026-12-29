import { useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ClienteLocal } from '@/db/clientes.repository';
import { TarjetaBordeRotatorio } from '@/features/ventas/components/TarjetaBordeRotatorio';
import type { MetodoPago } from '@/features/ventas/hooks/useVentaContadoViewModel';
import type { ItemCarritoCredito } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { SelectorImagenComprobante } from '@/shared/components/SelectorImagenComprobante';
import { SelectorMetodoPago } from '@/shared/components/SelectorMetodoPago';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  cliente: ClienteLocal | undefined;
  items: readonly ItemCarritoCredito[];
  total: number;
  metodoPago: MetodoPago | undefined;
  dineroRecibido: number;
  usoExacto: boolean;
  cambioEfectivo: number;
  faltanteEfectivo: number;
  referencia: string;
  comprobanteUri: string | null;
  reducirMovimiento?: boolean;
  onEditarCliente: () => void;
  onEditarProductos: () => void;
  onCambiarMetodo: (metodo: MetodoPago) => void;
  onCambiarDineroRecibido: (centavos: number) => void;
  onAplicarExacto: () => void;
  onCambiarReferencia: (texto: string) => void;
  onCambiarComprobanteUri: (uri: string | null) => void;
};

const BILLETES_RAPIDOS = [500, 1000, 2000, 5000] as const;

// RF-16: Paso 3 de Venta al Contado (Total, Cliente, Productos, Método y Calculadora de cambio).
export function PasoCobroContado({
  cliente,
  items,
  total,
  metodoPago,
  dineroRecibido,
  usoExacto,
  cambioEfectivo,
  faltanteEfectivo,
  referencia,
  comprobanteUri,
  reducirMovimiento = false,
  onEditarCliente,
  onEditarProductos,
  onCambiarMetodo,
  onCambiarDineroRecibido,
  onAplicarExacto,
  onCambiarReferencia,
  onCambiarComprobanteUri,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [verTodosProductos, setVerTodosProductos] = useState(false);
  const [recibidoTexto, setRecibidoTexto] = useState('');
  const [enFocoRecibido, setEnFocoRecibido] = useState(false);

  const valorRecibido = enFocoRecibido
    ? recibidoTexto
    : dineroRecibido > 0
      ? (dineroRecibido / 100).toFixed(2).replace('.', ',')
      : '';

  const productosVisibles =
    items.length > 5 && !verTodosProductos ? items.slice(0, 3) : items;

  return (
    <View style={styles.contenedor}>
      {/* 1. Tarjeta verde ClearCuent con Total a cobrar */}
      <TarjetaHero estilo={styles.hero}>
        <Text style={styles.heroEtiqueta}>Total a cobrar</Text>
        <Text style={styles.heroMonto}>{formatearDinero(total)}</Text>
        <Text style={styles.heroMeta}>
          {items.length} {items.length === 1 ? 'producto' : 'productos'} · Pago de contado
        </Text>
      </TarjetaHero>

      {/* 2. Cliente con borde dinámico */}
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

      {/* 3. Resumen de productos */}
      <View style={styles.tarjeta}>
        <View style={styles.cabeceraBloque}>
          <Text style={styles.bloqueTitulo}>Productos ({items.length})</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onEditarProductos}
            style={styles.editarPill}
          >
            <Text style={styles.editarTxt}>Editar productos</Text>
          </Pressable>
        </View>

        {productosVisibles.map((item, idx) => (
          <View key={item.lineaId ?? `c-rev-${idx}`} style={styles.productoFila}>
            <View style={styles.productoIzq}>
              <Text numberOfLines={1} style={styles.productoNombre}>
                {item.concepto}
              </Text>
              <Text style={styles.productoDetalle}>
                {item.cantidad} × {formatearDinero(item.precioUnitario)}
              </Text>
            </View>
            <Text style={styles.productoSubtotal}>
              {formatearDinero(item.cantidad * item.precioUnitario)}
            </Text>
          </View>
        ))}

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

      {/* 4. Método de cobro */}
      <View style={styles.tarjeta}>
        <Text style={styles.tarjetaTitulo}>¿Cómo paga el cliente?</Text>
        <SelectorMetodoPago
          obtenerAccessibilityLabel={(m) =>
            m === 'efectivo' ? 'Cobrar en efectivo' : 'Cobrar por transferencia'
          }
          onSeleccionar={(m) => {
            Keyboard.dismiss();
            onCambiarMetodo(m);
          }}
          valor={metodoPago}
        />
        {!metodoPago ? (
          <Text style={styles.ayudaNeutral}>Elige efectivo o transferencia para continuar.</Text>
        ) : null}

        {metodoPago === 'efectivo' ? (
          <View style={styles.bloqueMetodo}>
            <Text style={styles.etiqueta}>Dinero recibido</Text>
            <View style={styles.inputDinero}>
              <Text style={styles.simboloDinero}>$</Text>
              <TextInput
                accessibilityLabel="Dinero recibido en dólares"
                keyboardType="decimal-pad"
                onBlur={() => setEnFocoRecibido(false)}
                onChangeText={(texto) => {
                  setRecibidoTexto(texto);
                  onCambiarDineroRecibido(textoACentavos(texto) ?? 0);
                }}
                onFocus={() => {
                  setRecibidoTexto(
                    dineroRecibido > 0 ? (dineroRecibido / 100).toFixed(2).replace('.', ',') : '',
                  );
                  setEnFocoRecibido(true);
                }}
                onSubmitEditing={Keyboard.dismiss}
                placeholder="0,00"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="done"
                style={styles.inputDineroCampo}
                value={valorRecibido}
              />
            </View>

            <View style={styles.rapidosFila}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  Keyboard.dismiss();
                  onAplicarExacto();
                  setRecibidoTexto((total / 100).toFixed(2).replace('.', ','));
                }}
                style={[styles.rapidoChip, usoExacto && styles.rapidoChipActivo]}
              >
                <Text style={[styles.rapidoTxt, usoExacto && styles.rapidoTxtActivo]}>Exacto</Text>
              </Pressable>
              {BILLETES_RAPIDOS.map((billete) => {
                const activo = !usoExacto && dineroRecibido === billete;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={billete}
                    onPress={() => {
                      Keyboard.dismiss();
                      onCambiarDineroRecibido(billete);
                      setRecibidoTexto((billete / 100).toFixed(2).replace('.', ','));
                    }}
                    style={[styles.rapidoChip, activo && styles.rapidoChipActivo]}
                  >
                    <Text style={[styles.rapidoTxt, activo && styles.rapidoTxtActivo]}>
                      ${billete / 100}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {dineroRecibido === 0 ? (
              <Text style={styles.ayudaNeutral}>Ingresa lo recibido o elige Exacto.</Text>
            ) : faltanteEfectivo > 0 ? (
              <View style={styles.avisoFaltante}>
                <Text accessibilityLiveRegion="assertive" style={styles.avisoFaltanteTxt}>
                  Faltan {formatearDinero(faltanteEfectivo)}
                </Text>
              </View>
            ) : cambioEfectivo === 0 ? (
              <View style={styles.avisoCambio}>
                <Text accessibilityLiveRegion="polite" style={styles.avisoCambioTxt}>
                  Pago exacto
                </Text>
              </View>
            ) : (
              <View style={styles.avisoCambio}>
                <Text accessibilityLiveRegion="polite" style={styles.avisoCambioTxt}>
                  Entregar {formatearDinero(cambioEfectivo)} de cambio
                </Text>
              </View>
            )}
          </View>
        ) : null}

        {metodoPago === 'transferencia' ? (
          <View style={styles.bloqueMetodo}>
            <View style={styles.avisoTransferencia}>
              <Text style={styles.avisoTransferenciaTxt}>
                Verifica que recibiste la transferencia antes de registrar la venta.
              </Text>
            </View>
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
            <SelectorImagenComprobante onCambiar={onCambiarComprobanteUri} uri={comprobanteUri} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: { gap: espaciado.md },
    hero: { gap: 4, padding: 18 },
    heroEtiqueta: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, fontSize: 30, fontWeight: '800' },
    heroMeta: { color: tema.heroTextoSuave, fontSize: 13, fontWeight: '600' },
    tarjeta: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 10,
      padding: 14,
    },
    tarjetaTitulo: { ...tipografia.subtitulo, color: tema.textoPrincipal, fontWeight: '800' },
    cabeceraBloque: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    bloqueTitulo: {
      color: tema.textoSecundario,
      fontSize: 12.5,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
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
    ayudaNeutral: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    bloqueMetodo: { gap: 10, marginTop: 4 },
    etiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700' },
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
    inputDineroCampo: { color: tema.textoPrincipal, flex: 1, fontSize: 16, fontWeight: '700' },
    rapidosFila: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    rapidoChip: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: 999,
      borderWidth: 1,
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 14,
    },
    rapidoChipActivo: { backgroundColor: tema.exitoFondo, borderColor: tema.primario },
    rapidoTxt: { color: tema.textoPrincipal, fontSize: 13.5, fontWeight: '700' },
    rapidoTxtActivo: { color: tema.primario, fontWeight: '800' },
    avisoFaltante: {
      backgroundColor: tema.errorFondo,
      borderRadius: radios.md,
      padding: 12,
    },
    avisoFaltanteTxt: { color: tema.error, fontSize: 14, fontWeight: '800' },
    avisoCambio: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.md,
      borderWidth: 1,
      padding: 12,
    },
    avisoCambioTxt: { color: tema.primario, fontSize: 15, fontWeight: '800' },
    avisoTransferencia: {
      backgroundColor: tema.advertenciaFondo,
      borderColor: tema.advertencia,
      borderRadius: radios.md,
      borderWidth: 1,
      padding: 12,
    },
    avisoTransferenciaTxt: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '700' },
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
  });
}
