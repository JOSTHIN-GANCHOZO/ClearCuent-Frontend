import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  consultarEstadoControlServidor,
} from '@/services/controlOperaciones.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import {
  obtenerResumenPendientes,
  type OperacionPendienteItem,
  type ResumenOperacionesPendientes,
} from '@/sync/operacionesPendientes.service';
import { useTema } from '@/shared/theme/TemaContext';
import { type PaletaTema } from '@/shared/theme/tema';

type Props = {
  visible: boolean;
  onCerrar: () => void;
  onActualizado?: () => void | Promise<void>;
};

function formatearUltimaSync(iso: string | null): string {
  if (!iso) return 'Aún no registrada';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return 'Aún no registrada';
  return fecha.toLocaleString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ModalOperacionesPendientes({ visible, onCerrar, onActualizado }: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [resumen, setResumen] = useState<ResumenOperacionesPendientes | null>(null);
  const [cargando, setCargando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const datos = await obtenerResumenPendientes();
      setAviso(null);
      setResumen(datos);
    } catch {
      setAviso('No pudimos cargar los movimientos pendientes.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const t = setTimeout(() => {
      void cargar();
    }, 0);
    return () => clearTimeout(t);
  }, [visible, cargar]);

  const manejarSincronizarTodo = useCallback(async () => {
    if (procesando) return;
    setProcesando(true);
    setAviso(null);
    try {
      const res = await sincronizarCuenta();
      if (res.estado === 'sinConexion') {
        setAviso('Sin conexión. Tus movimientos siguen guardados en el celular.');
      } else if (res.estado === 'limite') {
        const segundos = res.reintentarEnSegundos;
        setAviso(
          typeof segundos === 'number' && segundos > 0
            ? `El servidor pidió esperar ${segundos} s antes de reanudar la sincronización.`
            : 'El servidor pidió esperar un momento antes de reanudar la sincronización.',
        );
      } else if (res.estado === 'sesion') {
        setAviso('Tu sesión requiere volver a iniciar sesión para continuar.');
      } else if (res.estado === 'error') {
        setAviso('No pudimos completar la sincronización. Tus movimientos siguen protegidos.');
      }
      await cargar();
      await onActualizado?.();
    } finally {
      setProcesando(false);
    }
  }, [procesando, cargar, onActualizado]);

  const manejarAccionItem = useCallback(
    async (item: OperacionPendienteItem) => {
      if (procesando) return;
      if (item.accion === 'ver_cliente' || item.accion === 'corregir_cliente') {
        if (!item.clienteId) return;
        onCerrar();
        router.push(
          item.accion === 'corregir_cliente'
            ? `/clientes/${item.clienteId}/editar`
            : `/clientes/${item.clienteId}`,
        );
        return;
      }
      if (item.accion === 'revisar_diferencia') {
        Alert.alert(
          'Diferencia detectada',
          `${item.titulo} (${item.datosResumen}). Este movimiento coincide con un identificador ya procesado con otros datos. No se ha marcado como sincronizado ni se ha generado otro cobro.`,
          [{ text: 'Entendido' }],
        );
        return;
      }
      if (item.accion === 'ver_control') {
        setProcesando(true);
        setAviso(null);
        try {
          const control = await consultarEstadoControlServidor();
          setAviso(
            control.titular === 'movil'
              ? 'Este celular recuperó el control. Ya puedes reintentar la sincronización.'
              : 'El control sigue en la computadora o en traspaso. Espera o devuélvelo antes de reintentar.',
          );
          await cargar();
          await onActualizado?.();
        } catch {
          setAviso('No pudimos consultar el control de operaciones. Revisa tu conexión.');
        } finally {
          setProcesando(false);
        }
        return;
      }
      await manejarSincronizarTodo();
    },
    [procesando, onCerrar, cargar, onActualizado, manejarSincronizarTodo],
  );

  return (
    <Modal
      animationType="fade"
      statusBarTranslucent
      transparent
      visible={visible}
      onRequestClose={() => {
        if (!procesando) onCerrar();
      }}
    >
      <View style={styles.fondo}>
        <View style={styles.caja}>
          <View style={styles.cabecera}>
            <Text style={styles.titulo}>Sincronización y pendientes</Text>
            <Pressable
              accessibilityRole="button"
              disabled={procesando}
              onPress={onCerrar}
              style={styles.cerrarBoton}
            >
              <Text style={styles.cerrarTexto}>Cerrar</Text>
            </Pressable>
          </View>

          <Text style={styles.ultimaSync}>
            Última sincronización completa: {formatearUltimaSync(resumen?.ultimaSincronizacion ?? null)}
          </Text>

          <View style={styles.resumenFila}>
            <View style={styles.resumenTarjeta}>
              <Text style={styles.resumenNumero}>{resumen?.pendientes ?? 0}</Text>
              <Text style={styles.resumenEtiqueta}>Pendientes</Text>
            </View>
            <View style={styles.resumenTarjeta}>
              <Text
                style={[
                  styles.resumenNumero,
                  (resumen?.requierenRevision ?? 0) > 0 && { color: tema.error },
                ]}
              >
                {resumen?.requierenRevision ?? 0}
              </Text>
              <Text style={styles.resumenEtiqueta}>Requieren revisión</Text>
            </View>
          </View>

          {Boolean(aviso) && <Text style={styles.aviso}>{aviso}</Text>}

          {cargando ? (
            <View style={styles.centro}>
              <ActivityIndicator color={tema.primario} size="small" />
            </View>
          ) : (resumen?.items.length ?? 0) === 0 ? (
            <View style={styles.vacio}>
              <Text style={styles.vacioTexto}>No tienes movimientos pendientes en esta cuenta.</Text>
            </View>
          ) : (
            <ScrollView style={styles.lista} contentContainerStyle={styles.listaContenido}>
              {resumen?.items.map((item) => (
                <View key={item.idOperacion} style={styles.itemTarjeta}>
                  <View style={styles.itemCabecera}>
                    <Text style={styles.itemTitulo}>{item.titulo}</Text>
                    <View
                      style={[
                        styles.estadoPill,
                        item.estado === 'error' ? styles.estadoError : styles.estadoPendiente,
                      ]}
                    >
                      <Text
                        style={[
                          styles.estadoTexto,
                          { color: item.estado === 'error' ? tema.error : tema.advertencia },
                        ]}
                      >
                        {item.estado === 'error' ? 'Requiere revisión' : 'Pendiente'}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.itemDetalle}>{item.detalle}</Text>
                  <Text style={styles.itemMotivo}>{item.motivoUsuario}</Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={procesando}
                    onPress={() => void manejarAccionItem(item)}
                    style={[styles.accionBoton, procesando && styles.deshabilitado]}
                  >
                    <Text style={styles.accionTexto}>{item.etiquetaAccion}</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={procesando}
            onPress={() => void manejarSincronizarTodo()}
            style={[styles.botonPrincipal, procesando && styles.deshabilitado]}
          >
            {procesando ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.botonPrincipalTexto}>Sincronizar ahora</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    fondo: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      padding: 18,
    },
    caja: {
      backgroundColor: tema.superficie,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: tema.borde,
      padding: 18,
      maxHeight: '85%',
      gap: 12,
    },
    cabecera: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 18,
      fontWeight: '700',
    },
    cerrarBoton: {
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    cerrarTexto: {
      color: tema.textoSecundario,
      fontSize: 14,
      fontWeight: '600',
    },
    ultimaSync: {
      color: tema.textoSecundario,
      fontSize: 13,
    },
    resumenFila: {
      flexDirection: 'row',
      gap: 10,
    },
    resumenTarjeta: {
      flex: 1,
      backgroundColor: tema.superficieSecundaria,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: tema.borde,
    },
    resumenNumero: {
      color: tema.textoPrincipal,
      fontSize: 20,
      fontWeight: '700',
    },
    resumenEtiqueta: {
      color: tema.textoSecundario,
      fontSize: 12,
      marginTop: 2,
    },
    aviso: {
      color: tema.advertencia,
      fontSize: 13,
      fontWeight: '600',
    },
    centro: {
      paddingVertical: 24,
      alignItems: 'center',
    },
    vacio: {
      paddingVertical: 20,
      alignItems: 'center',
    },
    vacioTexto: {
      color: tema.textoSecundario,
      fontSize: 14,
      textAlign: 'center',
    },
    lista: {
      maxHeight: 320,
    },
    listaContenido: {
      gap: 10,
    },
    itemTarjeta: {
      backgroundColor: tema.superficieSecundaria,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: tema.borde,
      padding: 12,
      gap: 6,
    },
    itemCabecera: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    itemTitulo: {
      color: tema.textoPrincipal,
      fontSize: 15,
      fontWeight: '700',
      flex: 1,
    },
    estadoPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    estadoPendiente: {
      backgroundColor: tema.advertenciaFondo,
    },
    estadoError: {
      backgroundColor: tema.errorFondo,
    },
    estadoTexto: {
      fontSize: 11,
      fontWeight: '700',
    },
    itemDetalle: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '600',
    },
    itemMotivo: {
      color: tema.textoSecundario,
      fontSize: 13,
      lineHeight: 18,
    },
    accionBoton: {
      alignSelf: 'flex-start',
      marginTop: 4,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: tema.primario,
    },
    accionTexto: {
      color: tema.primario,
      fontSize: 13,
      fontWeight: '700',
    },
    botonPrincipal: {
      backgroundColor: tema.primario,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    botonPrincipalTexto: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '700',
    },
    deshabilitado: {
      opacity: 0.6,
    },
  });
}
