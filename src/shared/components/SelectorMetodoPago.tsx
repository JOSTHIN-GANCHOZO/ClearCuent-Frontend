import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radios, type PaletaTema } from '@/shared/theme/tema';
import { useTema } from '@/shared/theme/TemaContext';

export type MetodoPago = 'efectivo' | 'transferencia';

type Props = {
  valor?: MetodoPago | null;
  onSeleccionar: (metodo: MetodoPago) => void;
  obtenerAccessibilityLabel?: (metodo: MetodoPago) => string;
};

const OPCIONES: readonly { id: MetodoPago; titulo: string; meta: string }[] = [
  { id: 'efectivo', titulo: 'Efectivo', meta: 'Pago en mano' },
  { id: 'transferencia', titulo: 'Transferencia', meta: 'Banco o app' },
];

/** Selector de método de pago reutilizable con el diseño de tarjetas de abonos. */
export function SelectorMetodoPago({
  valor,
  onSeleccionar,
  obtenerAccessibilityLabel,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <View style={styles.fila}>
      {OPCIONES.map((opcion) => {
        const activo = valor === opcion.id;
        return (
          <Pressable
            accessibilityLabel={obtenerAccessibilityLabel?.(opcion.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: activo }}
            key={opcion.id}
            onPress={() => onSeleccionar(opcion.id)}
            style={({ pressed }) => [
              styles.opcion,
              activo && styles.opcionActiva,
              pressed && styles.opcionPresionada,
            ]}
          >
            <Text style={[styles.opcionTitulo, activo && styles.textoActivo]}>
              {opcion.titulo}
            </Text>
            <Text style={[styles.opcionMeta, activo && styles.textoActivo]}>
              {opcion.meta}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    fila: { flexDirection: 'row', gap: 10 },
    opcion: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      gap: 3,
      justifyContent: 'center',
      minHeight: 64,
      paddingHorizontal: 14,
    },
    opcionActiva: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderWidth: 2,
    },
    opcionPresionada: { opacity: 0.76 },
    opcionTitulo: { color: tema.textoPrincipal, fontWeight: '800' },
    opcionMeta: { color: tema.textoSecundario, fontSize: 12 },
    textoActivo: { color: tema.primario },
  });
}
