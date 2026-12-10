import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

export type ItemVentaManual = { concepto: string; cantidad: number; precioUnitario: number };

type Props = {
  items: readonly ItemVentaManual[];
  total: number;
  onActualizar: (indice: number, cambio: Partial<ItemVentaManual>) => void;
  onQuitar: (indice: number) => void;
  onAgregar: () => void;
};

// RF-15 CA1-CA3: editor de ítems manuales compartido por venta al contado y a crédito.
// Mantiene las etiquetas y el comportamiento del asistente de crédito.
export function EditorItemsVenta({ items, total, onActualizar, onQuitar, onAgregar }: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <>
      {items.map((item, indice) => (
        <View key={indice} style={styles.tarjeta}>
          <View style={styles.tarjetaCabecera}>
            <View style={styles.indiceChip}>
              <Text style={styles.indiceTexto}>Ítem {indice + 1}</Text>
            </View>
            {items.length > 1 ? (
              <Pressable accessibilityRole="button" onPress={() => onQuitar(indice)}>
                <Text style={styles.eliminar}>Quitar</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.etiqueta}>Descripción</Text>
          <TextInput
            accessibilityLabel={`Descripción del ítem ${indice + 1}`}
            maxLength={160}
            placeholder="Ej. Camiseta deportiva"
            placeholderTextColor={tema.textoPlaceholder}
            onChangeText={(concepto) => onActualizar(indice, { concepto })}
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
                placeholderTextColor={tema.textoPlaceholder}
                onChangeText={(v) => onActualizar(indice, { cantidad: Number(v) || 0 })}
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
                  onChangeText={(v) => onActualizar(indice, { precioUnitario: textoACentavos(v) ?? 0 })}
                  placeholder="0,00"
                  placeholderTextColor={tema.textoPlaceholder}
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
              Subtotal{' '}
              {Number.isSafeInteger(item.cantidad * item.precioUnitario)
                ? formatearDinero(item.cantidad * item.precioUnitario)
                : '—'}
            </Text>
          ) : null}
        </View>
      ))}

      <Pressable accessibilityRole="button" onPress={onAgregar} style={styles.agregar}>
        <IconoLinea color={tema.primario} nombre="mas" size={18} />
        <Text style={styles.secundarioTexto}>Agregar ítem</Text>
      </Pressable>

      <View style={styles.totalTarjeta}>
        <Text style={styles.totalEtiqueta}>Total de la venta</Text>
        <Text accessibilityLiveRegion="polite" style={styles.totalMonto}>
          {formatearDinero(total)}
        </Text>
      </View>
    </>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: 14,
    },
    tarjetaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    indiceChip: {
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    indiceTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 6,
      marginTop: 14,
    },
    input: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    inputDinero: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    simboloDinero: { color: tema.primario, fontSize: 18, fontWeight: '800', marginRight: 6 },
    inputDineroCampo: {
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 16,
      minHeight: 48,
      paddingVertical: 0,
    },
    fila: { flexDirection: 'row', gap: 10 },
    mitad: { flex: 1 },
    error: { color: tema.error, fontSize: 13, marginTop: 6 },
    eliminar: { color: tema.error, fontSize: 13, fontWeight: '700' },
    subtotal: {
      color: tema.textoSecundario,
      fontSize: 13,
      fontWeight: '600',
      marginTop: espaciado.md,
      textAlign: 'right',
    },
    agregar: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderStyle: 'dashed',
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'center',
      marginBottom: espaciado.md,
      minHeight: 50,
    },
    secundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    totalTarjeta: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      padding: espaciado.lg,
    },
    totalEtiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    totalMonto: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800' },
  });
}
