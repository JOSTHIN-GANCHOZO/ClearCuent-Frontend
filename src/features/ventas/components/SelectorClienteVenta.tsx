import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ClienteLocal } from '@/db/clientes.repository';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  clientes: readonly ClienteLocal[];
  busqueda: string;
  onBuscar: (texto: string) => void;
  clienteId: string;
  onSeleccionar: (id: string) => void;
  onCrear?: () => void;
  permitirCrear?: boolean;
  cargando?: boolean;
  error?: boolean;
  onReintentar?: () => void;
  onFocusBusqueda?: () => void;
  onBlurBusqueda?: () => void;
};

// RF-16 CA2: selector real de clientes existentes compartido por contado y crédito.
// La lectura es local; el estado de carga/error solo se muestra si el contenedor lo provee.
export function SelectorClienteVenta({
  clientes,
  busqueda,
  onBuscar,
  clienteId,
  onSeleccionar,
  onCrear,
  permitirCrear = true,
  cargando = false,
  error = false,
  onReintentar,
  onFocusBusqueda,
  onBlurBusqueda,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <>
      <View style={[styles.buscadorCaja, (!permitirCrear || !onCrear) && styles.buscadorCajaSinCrear]}>
        <IconoLinea color={tema.textoSecundario} nombre="buscar" size={18} />
        <TextInput
          accessibilityLabel="Buscar cliente"
          onBlur={onBlurBusqueda}
          onChangeText={onBuscar}
          onFocus={onFocusBusqueda}
          placeholder="Buscar por nombre"
          placeholderTextColor={tema.textoPlaceholder}
          style={styles.buscador}
          value={busqueda}
        />
      </View>
      {permitirCrear && onCrear ? (
        <Pressable accessibilityRole="button" onPress={onCrear} style={styles.secundario}>
          <IconoLinea color={tema.primario} nombre="mas" size={18} />
          <Text style={styles.secundarioTexto}>Crear cliente</Text>
        </Pressable>
      ) : null}

      {cargando ? (
        <Text accessibilityLiveRegion="polite" style={styles.estado}>
          Cargando clientes…
        </Text>
      ) : null}

      {error ? (
        <View style={styles.vacio}>
          <Text accessibilityLiveRegion="assertive" style={styles.error}>
            No pudimos cargar los clientes.
          </Text>
          {onReintentar ? (
            <Pressable accessibilityRole="button" onPress={onReintentar} style={styles.reintentar}>
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!cargando && !error && clientes.length === 0 ? (
        <View style={styles.vacio}>
          <Text style={styles.vacioTitulo}>No encontramos clientes</Text>
          <Text style={styles.vacioTexto}>Prueba con otro nombre o crea uno nuevo.</Text>
        </View>
      ) : null}

      {clientes.map((cliente) => {
        const activo = clienteId === cliente.id;
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: activo }}
            key={cliente.id}
            onPress={() => onSeleccionar(cliente.id)}
            style={[styles.cliente, activo && styles.clienteActivo]}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarTexto}>{inicialesNombre(cliente.nombre)}</Text>
            </View>
            <View style={styles.clienteDatos}>
              <Text numberOfLines={1} style={styles.clienteNombre}>
                {cliente.nombre}
              </Text>
              <Text numberOfLines={1} style={styles.clienteMeta}>
                {cliente.telefono}
              </Text>
            </View>
            <View style={[styles.radio, activo && styles.radioActivo]}>
              {activo ? <View style={styles.radioPunto} /> : null}
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    buscadorCaja: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      minHeight: 52,
      paddingHorizontal: 14,
    },
    buscadorCajaSinCrear: { marginBottom: espaciado.md },
    buscador: { color: tema.textoPrincipal, flex: 1, fontSize: 16, paddingVertical: 12 },
    secundario: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderStyle: 'dashed',
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'center',
      marginVertical: espaciado.md,
      minHeight: 50,
    },
    secundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    estado: { color: tema.textoSecundario, ...tipografia.cuerpo, marginBottom: espaciado.sm },
    vacio: { alignItems: 'center', padding: espaciado.xxl },
    vacioTitulo: {
      color: tema.textoPrincipal,
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
    },
    vacioTexto: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 6, textAlign: 'center' },
    error: { color: tema.error, fontWeight: '600', textAlign: 'center' },
    reintentar: { justifyContent: 'center', marginTop: espaciado.md, minHeight: 44 },
    reintentarTexto: { color: tema.primario, fontWeight: '700' },
    cliente: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      marginBottom: espaciado.sm,
      padding: espaciado.md,
    },
    clienteActivo: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderWidth: 2,
    },
    avatar: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    avatarTexto: { color: tema.primario, fontSize: 14, fontWeight: '800' },
    clienteDatos: { flex: 1 },
    clienteNombre: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    clienteMeta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    radio: {
      alignItems: 'center',
      borderColor: tema.borde,
      borderRadius: 999,
      borderWidth: 2,
      height: 22,
      justifyContent: 'center',
      width: 22,
    },
    radioActivo: { borderColor: tema.primario },
    radioPunto: { backgroundColor: tema.primario, borderRadius: 999, height: 11, width: 11 },
  });
}
