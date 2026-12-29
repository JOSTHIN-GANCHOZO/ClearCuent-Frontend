import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useControlOperaciones } from '@/features/cuenta/hooks/useControlOperaciones';

export function BannerControlOperaciones() {
  const { estado, procesando, error, aceptarSolicitud, rechazarSolicitud, recuperarControl } =
    useControlOperaciones();

  if (!estado || (estado.estado === 'movil_activo' && !estado.bloqueadoEscritura && !error)) {
    return null;
  }

  let titulo = 'Operando desde el celular';
  let mensaje = '';

  if (estado.estado === 'solicitud_web_pendiente') {
    titulo = 'Transferencia pendiente';
    mensaje =
      'Cuando aceptes, podrás registrar movimientos desde esta computadora. Tu celular quedará en modo consulta.';
  } else if (estado.estado === 'cesion_en_curso' || estado.estado === 'devolucion_en_curso') {
    titulo = 'Transferencia pendiente';
    mensaje = 'Estamos sincronizando los movimientos de tu celular. Podrás continuar cuando terminen.';
  } else if (estado.estado === 'web_activo' || estado.bloqueadoEscritura) {
    titulo = 'Operando desde esta computadora';
    mensaje =
      'Estás operando desde la computadora. Para registrar movimientos en este celular, recupera el control.';
  } else if (estado.estado === 'recuperacion_pendiente') {
    titulo = 'Requiere revisión';
    mensaje = 'No pudimos comprobar qué dispositivo tiene el control. Revisa el estado antes de continuar.';
  }

  return (
    <View style={styles.contenedor} accessibilityRole="alert">
      <Text style={styles.titulo}>{titulo}</Text>
      {Boolean(mensaje) && <Text style={styles.mensaje}>{mensaje}</Text>}
      {Boolean(error) && <Text style={styles.error}>{error}</Text>}
      {estado.estado === 'solicitud_web_pendiente' && (
        <View style={styles.acciones}>
          <Pressable
            style={[styles.boton, styles.botonSecundario]}
            disabled={procesando}
            onPress={() => void rechazarSolicitud()}
          >
            <Text style={styles.textoSecundario}>Rechazar</Text>
          </Pressable>
          <Pressable
            style={[styles.boton, styles.botonPrimario]}
            disabled={procesando}
            onPress={() => void aceptarSolicitud()}
          >
            <Text style={styles.textoPrimario}>Continuar</Text>
          </Pressable>
        </View>
      )}
      {(estado.estado === 'web_activo' || estado.estado === 'devolucion_en_curso') && (
        <Pressable
          style={[styles.boton, styles.botonPrimario]}
          disabled={procesando}
          onPress={() => void recuperarControl()}
        >
          <Text style={styles.textoPrimario}>Volver a operar en el celular</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    marginHorizontal: 14,
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F9D6D',
    backgroundColor: '#0E241C',
    gap: 6,
  },
  titulo: { color: '#4BE3A3', fontWeight: '700', fontSize: 13 },
  mensaje: { color: '#E2F5EC', fontSize: 12, lineHeight: 17 },
  error: { color: '#FF9B9B', fontSize: 12 },
  acciones: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 4 },
  boton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  botonPrimario: { backgroundColor: '#1F9D6D' },
  botonSecundario: { borderWidth: 1, borderColor: '#3B6353' },
  textoPrimario: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  textoSecundario: { color: '#D3ECE0', fontWeight: '600', fontSize: 12 },
});
