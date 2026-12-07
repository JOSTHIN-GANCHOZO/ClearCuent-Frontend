import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ClienteLocal } from '@/db/clientes.repository';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { inicialesNombre } from '@/shared/iniciales';
import { colores } from '@/shared/theme/colores';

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
}: Props) {
  return (
    <>
      <View style={styles.buscadorCaja}>
        <IconoLinea color={colores.textoSecundario} nombre="buscar" size={18} />
        <TextInput
          accessibilityLabel="Buscar cliente"
          onChangeText={onBuscar}
          placeholder="Buscar por nombre"
          placeholderTextColor={colores.textoApagado}
          style={styles.buscador}
          value={busqueda}
        />
      </View>
      {permitirCrear && onCrear ? (
        <Pressable accessibilityRole="button" onPress={onCrear} style={styles.secundario}>
          <IconoLinea color={colores.primario} nombre="mas" size={18} />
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

const styles = StyleSheet.create({
  buscadorCaja: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  buscador: { color: colores.textoPrincipal, flex: 1, fontSize: 16, paddingVertical: 12 },
  secundario: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 16,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginVertical: 12,
    minHeight: 50,
  },
  secundarioTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  estado: { color: colores.textoSecundario, fontSize: 13, marginBottom: 8 },
  vacio: { alignItems: 'center', padding: 24 },
  vacioTitulo: {
    color: colores.verdeProfundo,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  vacioTexto: { color: colores.textoSecundario, fontSize: 13, marginTop: 6, textAlign: 'center' },
  error: { color: colores.error, fontWeight: '600', textAlign: 'center' },
  reintentar: { justifyContent: 'center', marginTop: 12, minHeight: 44 },
  reintentarTexto: { color: colores.primario, fontWeight: '700' },
  cliente: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
    padding: 12,
  },
  clienteActivo: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.primario,
    borderWidth: 2,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  avatarTexto: { color: colores.primario, fontSize: 14, fontWeight: '800' },
  clienteDatos: { flex: 1 },
  clienteNombre: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '800' },
  clienteMeta: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  radio: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 999,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  radioActivo: { borderColor: colores.primario },
  radioPunto: { backgroundColor: colores.primario, borderRadius: 999, height: 11, width: 11 },
});
