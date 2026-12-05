import { router } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';
import { colores } from '@/shared/theme/colores';

export function ClienteDetalleScreen({ id }: { id: string }) {
  const { estado, cargar, cambiarRecordatorios } = useClienteViewModel(id);

  return (
    <SafeAreaView style={styles.segura}>
      <ScrollView contentContainerStyle={styles.contenido}>
        <Pressable onPress={() => router.back()} style={styles.volver}>
          <Text style={styles.volverTexto}>‹ Volver</Text>
        </Pressable>

        {estado.tipo === 'cargando' ? (
          <View style={styles.centro}>
            <ActivityIndicator color={colores.primario} />
            <Text style={styles.tituloEstado}>Cargando cliente</Text>
          </View>
        ) : null}

        {estado.tipo === 'error' ? (
          <View style={styles.centro}>
            <Text style={styles.tituloEstado}>No pudimos mostrar este cliente</Text>
            <Pressable onPress={() => void cargar()} style={styles.boton}>
              <Text style={styles.botonTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {estado.tipo === 'listo' ? (
          <>
            <View style={styles.cabecera}>
              <View>
                <Text style={styles.contexto}>Cliente</Text>
                <Text accessibilityRole="header" style={styles.titulo}>
                  {estado.cliente.nombre}
                </Text>
              </View>
              <Pressable
                accessibilityState={{ disabled: !estado.online }}
                disabled={!estado.online}
                onPress={() => router.push(`/clientes/${id}/editar`)}
                style={[styles.editar, !estado.online && styles.deshabilitado]}
              >
                <Text style={styles.editarTexto}>Editar datos</Text>
              </Pressable>
            </View>

            {!estado.online ? (
              <View style={styles.aviso}>
                <Text style={styles.avisoTitulo}>Sin conexión</Text>
                <Text style={styles.avisoTexto}>
                  Puedes consultar este cliente, pero necesitas internet para editar sus datos o
                  cambiar sus recordatorios.
                </Text>
              </View>
            ) : null}

            <View style={styles.identidad}>
              <Text style={styles.nombre}>{estado.cliente.nombre}</Text>
              <Text style={styles.telefono}>{estado.cliente.telefono}</Text>
              <Text style={styles.sync}>
                {estado.cliente.estadoSync === 'pendiente'
                  ? 'Pendiente'
                  : estado.cliente.estadoSync === 'error'
                    ? 'Error de sincronización'
                    : 'Sincronizado'}
              </Text>
            </View>

            <Text style={styles.seccion}>Datos de contacto</Text>
            <Dato etiqueta="Teléfono" valor={estado.cliente.telefono} />
            <Dato etiqueta="Dirección" valor={estado.cliente.direccion ?? 'No registrada'} />
            <Dato etiqueta="Notas" valor={estado.cliente.notas ?? 'Sin notas'} />

            <Text style={styles.seccion}>Recordatorios de cobro</Text>
            <View style={styles.recordatorios}>
              <View style={styles.recordatoriosTexto}>
                <Text style={styles.recordatoriosEstado}>
                  {estado.cliente.recordatoriosActivos ? 'Activos' : 'Pausados'}
                </Text>
                <Text style={styles.recordatoriosDetalle}>
                  {estado.cliente.recordatoriosActivos
                    ? 'Recibirás avisos para las cuotas de este cliente.'
                    : 'No se generarán avisos para este cliente.'}
                </Text>
              </View>
              {estado.guardandoRecordatorios ? (
                <ActivityIndicator
                  accessibilityLabel="Guardando recordatorios"
                  color={colores.primario}
                />
              ) : (
                <Switch
                  accessibilityLabel="Recordatorios de cobro"
                  accessibilityState={{
                    checked: estado.cliente.recordatoriosActivos,
                    disabled: !estado.online,
                  }}
                  accessibilityHint={
                    estado.online
                      ? 'Activa o pausa los recordatorios de este cliente'
                      : 'Necesitas conexión para cambiar los recordatorios'
                  }
                  disabled={!estado.online}
                  onValueChange={(activos) => void cambiarRecordatorios(activos)}
                  thumbColor={colores.superficie}
                  trackColor={{ false: colores.textoApagado, true: colores.esmeralda }}
                  value={estado.cliente.recordatoriosActivos}
                />
              )}
            </View>

            {estado.errorRecordatorios ? (
              <View accessibilityLiveRegion="polite" style={styles.errorRecordatorios}>
                <Text style={styles.errorRecordatoriosTexto}>{estado.errorRecordatorios}</Text>
                {estado.online ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void cambiarRecordatorios(!estado.cliente.recordatoriosActivos)
                    }
                    style={styles.reintentarRecordatorios}
                  >
                    <Text style={styles.reintentarRecordatoriosTexto}>Reintentar</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={styles.dato}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <Text style={styles.valor}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { padding: 22, paddingBottom: 42 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48 },
  volverTexto: { color: colores.primario, fontSize: 17, fontWeight: '700' },
  centro: { alignItems: 'center', justifyContent: 'center', minHeight: 500 },
  tituloEstado: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginTop: 12 },
  boton: {
    backgroundColor: colores.primario,
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 52,
    paddingHorizontal: 24,
  },
  botonTexto: { color: colores.superficie, fontWeight: '700' },
  cabecera: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 10,
  },
  contexto: { color: colores.textoSecundario },
  titulo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800', maxWidth: 230 },
  editar: {
    backgroundColor: colores.fondoSuave,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 14,
  },
  deshabilitado: { opacity: 0.45 },
  editarTexto: { color: colores.primario, fontWeight: '700' },
  aviso: {
    backgroundColor: colores.informacionFondo,
    borderLeftColor: colores.informacion,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginVertical: 14,
    padding: 12,
  },
  avisoTitulo: { color: colores.informacion, fontWeight: '700' },
  avisoTexto: { color: colores.textoPrincipal, marginTop: 3 },
  identidad: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderLeftColor: colores.esmeralda,
    borderLeftWidth: 5,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 16,
    padding: 18,
  },
  nombre: { color: colores.textoPrincipal, fontSize: 20, fontWeight: '700' },
  telefono: { color: colores.textoSecundario, fontSize: 16, marginTop: 6 },
  sync: { color: colores.primario, fontSize: 14, fontWeight: '600', marginTop: 8 },
  seccion: { color: colores.verdeProfundo, fontSize: 21, fontWeight: '700', marginTop: 28 },
  dato: { borderBottomColor: colores.borde, borderBottomWidth: 1, paddingVertical: 15 },
  etiqueta: { color: colores.textoSecundario, fontSize: 13 },
  valor: { color: colores.textoPrincipal, fontSize: 16, marginTop: 4 },
  recordatorios: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 12,
    minHeight: 92,
    padding: 16,
  },
  recordatoriosTexto: { flex: 1, paddingRight: 16 },
  recordatoriosEstado: { color: colores.textoPrincipal, fontSize: 17, fontWeight: '700' },
  recordatoriosDetalle: { color: colores.textoSecundario, fontSize: 14, marginTop: 5 },
  errorRecordatorios: {
    backgroundColor: colores.errorFondo,
    borderLeftColor: colores.error,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginTop: 12,
    padding: 12,
  },
  errorRecordatoriosTexto: { color: colores.textoPrincipal },
  reintentarRecordatorios: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  reintentarRecordatoriosTexto: { color: colores.error, fontWeight: '700' },
});
