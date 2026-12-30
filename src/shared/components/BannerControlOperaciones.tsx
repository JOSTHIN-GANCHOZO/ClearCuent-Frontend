import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useControlOperaciones } from '@/features/cuenta/hooks/useControlOperaciones';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { ModalOperacionesPendientes } from '@/shared/components/ModalOperacionesPendientes';
import { type PaletaTema } from '@/shared/theme/tema';
import { useTema } from '@/shared/theme/TemaContext';

export function BannerControlOperaciones() {
  const { tema } = useTema();
  const insets = useSafeAreaInsets();
  const { altura } = useBarraInferior();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const {
    estado,
    procesando,
    error,
    recargar,
    aceptarSolicitud,
    rechazarSolicitud,
    recuperarControl,
    enviarPendientesAConciliacion,
    enviarPendientesConGoogle,
  } = useControlOperaciones();
  const [modalPendientes, setModalPendientes] = useState(false);
  const [modalEnvioConciliacion, setModalEnvioConciliacion] = useState(false);
  const [contrasenaConc, setContrasenaConc] = useState('');
  const [avisoConciliacion, setAvisoConciliacion] = useState<string | null>(null);

  if (!estado || (estado.estado === 'movil_activo' && !estado.bloqueadoEscritura && !error)) {
    return null;
  }

  const esSolicitudPendiente = estado.estado === 'solicitud_web_pendiente';

  let titulo = 'Operando desde el celular';
  let mensaje = '';

  if (estado.estado === 'cesion_en_curso' || estado.estado === 'devolucion_en_curso') {
    titulo = 'Transferencia en progreso';
    mensaje = 'Estamos sincronizando los movimientos de tu celular. Podrás continuar cuando terminen.';
  } else if (estado.estado === 'web_activo' || estado.bloqueadoEscritura) {
    titulo = 'Operando desde la computadora';
    mensaje =
      'Tu celular está en modo consulta para evitar movimientos duplicados. Cuando termines en la PC, recupera el control aquí.';
  } else if (estado.estado === 'recuperacion_pendiente') {
    titulo = 'Requiere revisión';
    mensaje = 'No pudimos comprobar qué dispositivo tiene el control. Revisa el estado antes de continuar.';
  }

  return (
    <>
      <Modal
        animationType="fade"
        statusBarTranslucent
        transparent
        visible={esSolicitudPendiente}
        onRequestClose={() => {
          if (!procesando) void rechazarSolicitud();
        }}
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalCaja} accessibilityRole="alert">
            <View style={styles.etiquetaCaja}>
              <Text style={styles.etiquetaTexto}>Solicitud desde computadora</Text>
            </View>
            <Text style={styles.modalTitulo}>¿Quieres operar desde tu computadora?</Text>
            <Text style={styles.modalSubtitulo}>
              Para cuidar tus saldos e inventario y evitar cobros duplicados:
            </Text>
            <View style={styles.listaPasos}>
              <Text style={styles.paso}>
                1. Subiremos primero lo que registraste sin conexión en este celular.
              </Text>
              <Text style={styles.paso}>
                2. Este celular pasará a modo solo consulta mientras trabajas en la computadora.
              </Text>
              <Text style={styles.paso}>
                3. Podrás volver a operar desde aquí en cualquier momento.
              </Text>
            </View>

            {Boolean(error) && (
              <View style={{ gap: 8 }}>
                <Text style={styles.error}>{error}</Text>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.boton, styles.botonSecundario, { alignSelf: 'flex-start' }]}
                  onPress={() => setModalPendientes(true)}
                >
                  <Text style={styles.textoSecundario}>Ver pendientes</Text>
                </Pressable>
              </View>
            )}

            {procesando ? (
              <View style={styles.cargandoFila}>
                <ActivityIndicator color={tema.primario} size="small" />
                <Text style={styles.cargandoTexto}>Sincronizando y transfiriendo control...</Text>
              </View>
            ) : (
              <View style={styles.modalAcciones}>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.boton, styles.botonSecundario]}
                  onPress={() => void rechazarSolicitud()}
                >
                  <Text style={styles.textoSecundario}>Seguir en celular</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.boton, styles.botonPrimario]}
                  onPress={() => void aceptarSolicitud()}
                >
                  <Text style={styles.textoPrimario}>Sincronizar y continuar</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {!esSolicitudPendiente && (
        <View
          style={[
            styles.contenedor,
            { bottom: Math.max(altura, insets.bottom + 72) + 10 },
          ]}
          accessibilityRole="alert"
        >
          <View style={styles.filaCompacta}>
            <View style={styles.textoCompacto}>
              <Text style={styles.titulo} numberOfLines={1}>
                {titulo}
              </Text>
              {Boolean(error) ? (
                <Text style={styles.error} numberOfLines={2}>
                  {error}
                </Text>
              ) : Boolean(mensaje) ? (
                <Text style={styles.mensaje} numberOfLines={1}>
                  {mensaje}
                </Text>
              ) : null}
            </View>
            {(estado.estado === 'web_activo' || estado.estado === 'devolucion_en_curso') && (
              <Pressable
                accessibilityRole="button"
                style={[styles.botonCompacto, styles.botonPrimario]}
                disabled={procesando}
                onPress={() => void recuperarControl()}
              >
                <Text style={styles.textoCompactoBoton}>
                  {procesando ? 'Sincronizando...' : 'Recuperar'}
                </Text>
              </Pressable>
            )}
            {estado.estado === 'recuperacion_pendiente' && (
              <Pressable
                accessibilityRole="button"
                style={[styles.botonCompacto, styles.botonPrimario]}
                disabled={procesando}
                onPress={() => {
                  setAvisoConciliacion(null);
                  setContrasenaConc('');
                  setModalEnvioConciliacion(true);
                }}
              >
                <Text style={styles.textoCompactoBoton}>Enviar pendientes</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
      <Modal
        animationType="fade"
        statusBarTranslucent
        transparent
        visible={modalEnvioConciliacion}
        onRequestClose={() => {
          if (!procesando) setModalEnvioConciliacion(false);
        }}
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalCaja}>
            <Text style={styles.modalTitulo}>Enviar pendientes a conciliación</Text>
            <Text style={styles.modalSubtitulo}>
              Este dispositivo perdió el permiso de escritura. Confirma tu contraseña o verifica con Google para transferir tus movimientos pendientes únicamente para revisión web, sin reactivar la escritura local.
            </Text>
            <TextInput
              secureTextEntry
              value={contrasenaConc}
              onChangeText={setContrasenaConc}
              placeholder="Ingresa tu contraseña"
              placeholderTextColor={tema.textoSecundario}
              style={{
                borderWidth: 1,
                borderColor: tema.borde,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                color: tema.textoPrincipal,
                marginVertical: 10,
              }}
            />
            {Boolean(avisoConciliacion) && <Text style={styles.error}>{avisoConciliacion}</Text>}
            <View style={styles.modalAcciones}>
              <Pressable
                accessibilityRole="button"
                style={[styles.boton, styles.botonSecundario]}
                disabled={procesando}
                onPress={() => setModalEnvioConciliacion(false)}
              >
                <Text style={styles.textoSecundario}>Cerrar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[styles.boton, styles.botonPrimario]}
                disabled={procesando || !contrasenaConc.trim()}
                onPress={() => {
                  void enviarPendientesAConciliacion(contrasenaConc).then((res) => {
                    if (res.ok) {
                      setAvisoConciliacion(
                        res.enviados > 0
                          ? `Se enviaron ${res.enviados} movimiento(s) a conciliación web.`
                          : 'No hay movimientos pendientes por enviar.',
                      );
                      setContrasenaConc('');
                    } else if (res.mensaje) {
                      setAvisoConciliacion(res.mensaje);
                    }
                  });
                }}
              >
                <Text style={styles.textoPrimario}>
                  {procesando ? 'Enviando...' : 'Confirmar envío'}
                </Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              style={[styles.boton, styles.botonSecundario, { marginTop: 8 }]}
              disabled={procesando}
              onPress={() => {
                void enviarPendientesConGoogle().then((res) => {
                  if (res.ok) {
                    setAvisoConciliacion(
                      res.enviados > 0
                        ? `Se enviaron ${res.enviados} movimiento(s) a conciliación web.`
                        : 'No hay movimientos pendientes por enviar.',
                    );
                    setContrasenaConc('');
                  } else if (res.mensaje) {
                    setAvisoConciliacion(res.mensaje);
                  }
                });
              }}
            >
              <Text style={styles.textoSecundario}>Confirmar con Google</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <ModalOperacionesPendientes
        visible={modalPendientes}
        onCerrar={() => setModalPendientes(false)}
        onActualizado={() => void recargar()}
      />
    </>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: {
      position: 'absolute',
      left: 14,
      right: 14,
      zIndex: 25,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: tema.primario,
      backgroundColor: tema.superficie,
      elevation: 6,
    },
    filaCompacta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    textoCompacto: { flex: 1, gap: 2 },
    botonCompacto: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      alignItems: 'center',
    },
    textoCompactoBoton: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
    titulo: { color: tema.primario, fontWeight: '700', fontSize: 12 },
    mensaje: { color: tema.textoSecundario, fontSize: 11 },
    error: { color: tema.error, fontSize: 12, fontWeight: '600' },
    modalFondo: {
      flex: 1,
      backgroundColor: 'rgba(6, 20, 15, 0.62)',
      justifyContent: 'center',
      padding: 20,
    },
    modalCaja: {
      backgroundColor: tema.superficie,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: tema.borde,
      padding: 20,
      gap: 12,
    },
    etiquetaCaja: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: tema.superficieElevada,
      borderWidth: 1,
      borderColor: tema.primario,
    },
    etiquetaTexto: { color: tema.primario, fontSize: 11, fontWeight: '700' },
    modalTitulo: { color: tema.textoPrincipal, fontSize: 18, fontWeight: '800' },
    modalSubtitulo: { color: tema.textoSecundario, fontSize: 13, lineHeight: 19 },
    listaPasos: { gap: 6, paddingVertical: 4 },
    paso: { color: tema.textoPrincipal, fontSize: 13, lineHeight: 18 },
    cargandoFila: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    cargandoTexto: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    modalAcciones: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 4 },
    boton: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
    botonPrimario: { backgroundColor: tema.primario },
    botonSecundario: { borderWidth: 1, borderColor: tema.borde },
    textoPrimario: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
    textoSecundario: { color: tema.textoPrincipal, fontWeight: '600', fontSize: 13 },
  });
}
