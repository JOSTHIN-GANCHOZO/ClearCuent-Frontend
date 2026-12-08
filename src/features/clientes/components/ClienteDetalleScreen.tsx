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
import {
  ETIQUETA_ESTADO_CLIENTE,
  type ClasificacionCliente,
  type EstadoCliente,
} from '@/features/clientes/estadoCliente';
import { etiquetaActividad } from '@/shared/actividad';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { inicialesNombre } from '@/shared/iniciales';
import { colores } from '@/shared/theme/colores';

type IconoDato = 'telefono' | 'ubicacion' | 'nota';

// RF-13 CA1: colores semánticos por estado del cliente.
function estilosEstado(estado: EstadoCliente): { caja: object; texto: object } {
  switch (estado) {
    case 'en_mora':
      return { caja: styles.badgeMora, texto: styles.badgeTextoMora };
    case 'por_vencer':
      return { caja: styles.badgePorVencer, texto: styles.badgeTextoPorVencer };
    case 'pendiente_configuracion':
      return { caja: styles.badgeInformativo, texto: styles.badgeTextoInformativo };
    default:
      return { caja: styles.badgeAlDia, texto: styles.badgeTextoAlDia };
  }
}

// RF-12 CA2: etiqueta legible del movimiento del historial consolidado.
function tituloMovimiento(tipo: 'venta' | 'pago', tipoPago: string | null): string {
  if (tipo === 'venta') return 'Venta';
  if (tipoPago === 'contado') return 'Pago de contado';
  if (tipoPago === 'pago_inicial') return 'Pago inicial';
  return 'Abono';
}

export function ClienteDetalleScreen({ id }: { id: string }) {
  const { estado, cargar, cambiarRecordatorios } = useClienteViewModel(id);
  // RF-12/RF-13: valores por defecto defensivos para consumidores previos que no
  // aportan clasificación, créditos o historial (solo afectan a pruebas heredadas).
  const clasificacionCliente: ClasificacionCliente =
    estado.tipo === 'listo'
      ? estado.clasificacion ?? {
          estado: estado.resumen.saldoPendiente > 0 ? 'pendiente_configuracion' : 'al_dia',
          detalle: '',
        }
      : { estado: 'al_dia', detalle: '' };
  const creditos = estado.tipo === 'listo' ? estado.creditos ?? [] : [];
  const historial = estado.tipo === 'listo' ? estado.historial ?? [] : [];

  return (
    <SafeAreaView style={styles.segura}>
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <Pressable
          accessibilityLabel="Volver a clientes"
          onPress={() => router.back()}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Clientes</Text>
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
            <Pressable accessibilityRole="button" onPress={() => void cargar()} style={styles.boton}>
              <Text style={styles.botonTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {estado.tipo === 'listo' ? (
          <>
            <View style={styles.hero}>
              <View style={styles.avatar}>
                <Text style={styles.avatarTexto}>{inicialesNombre(estado.cliente.nombre)}</Text>
              </View>
              <Text accessibilityRole="header" style={styles.titulo}>
                {estado.cliente.nombre}
              </Text>
              <View style={styles.telefonoFila}>
                <IconoLinea color={colores.textoSecundario} nombre="telefono" size={15} />
                <Text style={styles.telefono}>{estado.cliente.telefono}</Text>
              </View>
              <View style={styles.badges}>
                <View
                  style={[
                    styles.badge,
                    estado.resumen.saldoPendiente > 0 ? styles.badgeDeuda : styles.badgeAlDia,
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeTexto,
                      estado.resumen.saldoPendiente > 0
                        ? styles.badgeTextoDeuda
                        : styles.badgeTextoAlDia,
                    ]}
                  >
                    {estado.resumen.saldoPendiente > 0 ? 'Con deuda' : 'Al día'}
                  </Text>
                </View>
                {/* RF-13 CA1: indicador de estado en el perfil, junto a los actuales. */}
                <View style={[styles.badge, estilosEstado(clasificacionCliente.estado).caja]}>
                  <Text style={[styles.badgeTexto, estilosEstado(clasificacionCliente.estado).texto]}>
                    {ETIQUETA_ESTADO_CLIENTE[clasificacionCliente.estado]}
                  </Text>
                </View>
                <View
                  style={[
                    styles.badge,
                    estado.cliente.estadoSync === 'error'
                      ? styles.badgeError
                      : estado.cliente.estadoSync === 'pendiente'
                        ? styles.badgePendiente
                        : styles.badgeAlDia,
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeTexto,
                      estado.cliente.estadoSync === 'error'
                        ? styles.badgeTextoDeuda
                        : estado.cliente.estadoSync === 'pendiente'
                          ? styles.badgeTextoPendiente
                          : styles.badgeTextoAlDia,
                    ]}
                  >
                    {estado.cliente.estadoSync === 'error'
                      ? 'Error de sincronización'
                      : estado.cliente.estadoSync === 'pendiente'
                        ? 'Pendiente de sincronizar'
                        : 'Sincronizado'}
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !estado.online }}
              disabled={!estado.online}
              onPress={() => router.push(`/clientes/${id}/editar`)}
              style={[styles.editar, !estado.online && styles.deshabilitado]}
            >
              <IconoLinea color={colores.primario} nombre="usuario" size={18} />
              <Text style={styles.editarTexto}>Editar datos</Text>
            </Pressable>

            {!estado.online ? (
              <View style={styles.aviso}>
                <Text style={styles.avisoTitulo}>Sin conexión</Text>
                <Text style={styles.avisoTexto}>
                  Puedes consultar este cliente, pero necesitas internet para editar sus datos o
                  cambiar sus recordatorios.
                </Text>
              </View>
            ) : null}

            <Text style={styles.seccion}>Resumen</Text>
            <View style={styles.resumenTarjeta}>
              <Text style={styles.resumenEtiqueta}>Saldo pendiente</Text>
              <Text style={styles.saldo}>{formatearDinero(estado.resumen.saldoPendiente)}</Text>
              <View style={styles.resumenFila}>
                <View style={styles.resumenBloque}>
                  <Text style={styles.resumenEtiqueta}>Créditos</Text>
                  <Text style={styles.resumenValor}>{estado.resumen.creditos}</Text>
                </View>
                <View style={styles.resumenBloque}>
                  <Text style={styles.resumenEtiqueta}>Última actividad</Text>
                  <Text style={styles.resumenValor}>{etiquetaActividad(estado.resumen.ultimaActividad)}</Text>
                </View>
              </View>
            </View>

            <Text style={styles.seccion}>Datos de contacto</Text>
            <View style={styles.tarjetaDatos}>
              <Dato icono="telefono" etiqueta="Teléfono" valor={estado.cliente.telefono} />
              <Dato
                icono="ubicacion"
                etiqueta="Dirección"
                valor={estado.cliente.direccion ?? 'No registrada'}
              />
              <Dato icono="nota" etiqueta="Notas" ultimo valor={estado.cliente.notas ?? 'Sin notas'} />
            </View>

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

            {/* RF-12 CA3: créditos activos con saldo y próxima cuota. */}
            <Text style={styles.seccion}>Créditos activos</Text>
            {creditos.length === 0 ? (
              <View style={styles.vacio}>
                <Text style={styles.vacioTexto}>Sin créditos activos</Text>
              </View>
            ) : (
              creditos.map((credito) => (
                <Pressable
                  accessibilityLabel={`Crédito del ${formatearFechaVisible(credito.fecha)}, saldo ${formatearDinero(credito.saldo)}, ${
                    credito.datosIncompletos || !credito.proximaCuota
                      ? 'datos incompletos'
                      : `próxima cuota ${formatearFechaVisible(credito.proximaCuota.fechaVencimiento)} por ${formatearDinero(credito.proximaCuota.pendiente)}`
                  }`}
                  accessibilityRole="button"
                  key={credito.ventaId}
                  onPress={() => router.push(`/ventas/${credito.ventaId}`)}
                  style={({ pressed }) => [styles.credito, pressed && styles.tarjetaPresionada]}
                >
                  <View style={styles.creditoCabecera}>
                    <Text style={styles.creditoTitulo}>
                      Crédito del {formatearFechaVisible(credito.fecha)}
                    </Text>
                    <IconoLinea color={colores.textoApagado} nombre="chevron" size={16} />
                  </View>
                  <Text style={styles.creditoSaldo}>{formatearDinero(credito.saldo)}</Text>
                  <Text style={styles.creditoDetalle}>
                    {credito.datosIncompletos || !credito.proximaCuota
                      ? 'Datos incompletos'
                      : `Próxima cuota #${credito.proximaCuota.numero} · ${formatearFechaVisible(credito.proximaCuota.fechaVencimiento)} · ${formatearDinero(credito.proximaCuota.pendiente)}`}
                  </Text>
                </Pressable>
              ))
            )}

            {/* RF-12 CA2: historial consolidado de ventas y pagos, anulados incluidos. */}
            <Text style={styles.seccion}>Historial</Text>
            {historial.length === 0 ? (
              <View style={styles.vacio}>
                <Text style={styles.vacioTexto}>Sin movimientos</Text>
              </View>
            ) : (
              <View style={styles.listaTarjeta}>
                {historial.map((evento, indice) => {
                  const titulo = tituloMovimiento(evento.tipo, evento.tipoPago);
                  const metodo =
                    evento.tipo === 'pago' && evento.metodoPago
                      ? evento.metodoPago === 'efectivo'
                        ? 'Efectivo'
                        : 'Transferencia'
                      : null;
                  const detalle = evento.esAnulado
                    ? `Anulado${evento.motivoAnulacion ? ` · ${evento.motivoAnulacion}` : ''}`
                    : metodo;
                  // RF-12 CA2: venta → detalle de venta; abono → su registro;
                  // contado e inicial forman parte de la venta.
                  const esAbono = evento.tipo === 'pago' && evento.tipoPago === 'abono';
                  return (
                    <Pressable
                      accessibilityLabel={`${titulo}, ${formatearFechaVisible(evento.fecha)}, ${formatearDinero(evento.importe)}${detalle ? `, ${detalle}` : ''}`}
                      accessibilityRole="button"
                      key={`${evento.tipo}-${evento.id}`}
                      onPress={() => {
                        if (esAbono) {
                          router.push(`/abonos/${evento.ventaId}`);
                        } else {
                          router.push(`/ventas/${evento.ventaId}`);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.movimiento,
                        indice < historial.length - 1 && styles.movimientoBorde,
                        pressed && styles.tarjetaPresionada,
                      ]}
                    >
                      <View style={styles.movimientoIcono}>
                        <IconoLinea
                          color={colores.primario}
                          nombre={evento.tipo === 'venta' ? 'venta' : 'abono'}
                          size={18}
                        />
                      </View>
                      <View style={styles.movimientoTexto}>
                        <Text style={styles.movimientoTitulo}>{titulo}</Text>
                        <Text style={styles.movimientoFecha}>
                          {formatearFechaVisible(evento.fecha)}
                          {detalle ? ` · ${detalle}` : ''}
                        </Text>
                      </View>
                      <Text
                        style={[styles.movimientoImporte, evento.esAnulado && styles.movimientoAnulado]}
                      >
                        {formatearDinero(evento.importe)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Dato({
  etiqueta,
  icono,
  ultimo = false,
  valor,
}: {
  etiqueta: string;
  icono: IconoDato;
  ultimo?: boolean;
  valor: string;
}) {
  return (
    <View style={[styles.dato, !ultimo && styles.datoBorde]}>
      <View style={styles.datoIcono}>
        <IconoLinea color={colores.primario} nombre={icono} size={18} />
      </View>
      <View style={styles.datoTexto}>
        <Text style={styles.etiqueta}>{etiqueta}</Text>
        <Text style={styles.valor}>{valor}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { padding: 20, paddingBottom: 40, paddingTop: 8 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  centro: { alignItems: 'center', justifyContent: 'center', minHeight: 420 },
  tituloEstado: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  boton: {
    backgroundColor: colores.primario,
    borderRadius: 16,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 52,
    paddingHorizontal: 24,
  },
  botonTexto: { color: colores.superficie, fontWeight: '700' },
  hero: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 22,
    borderWidth: 1,
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 24,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  avatarTexto: { color: colores.primario, fontSize: 26, fontWeight: '800' },
  titulo: { color: colores.verdeProfundo, fontSize: 26, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  telefonoFila: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 5 },
  telefono: { color: colores.textoSecundario, fontSize: 15 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 12 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeAlDia: { backgroundColor: colores.exitoFondo },
  badgeDeuda: { backgroundColor: colores.errorFondo },
  badgePendiente: { backgroundColor: colores.advertenciaFondo },
  badgeError: { backgroundColor: colores.errorFondo },
  badgeMora: { backgroundColor: colores.errorFondo },
  badgePorVencer: { backgroundColor: colores.advertenciaFondo },
  badgeInformativo: { backgroundColor: colores.informacionFondo },
  badgeTexto: { fontSize: 12, fontWeight: '700' },
  badgeTextoAlDia: { color: colores.exito },
  badgeTextoDeuda: { color: colores.error },
  badgeTextoPendiente: { color: colores.advertencia },
  badgeTextoMora: { color: colores.error },
  badgeTextoPorVencer: { color: colores.advertencia },
  badgeTextoInformativo: { color: colores.informacion },
  editar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  editarTexto: { color: colores.primario, fontSize: 15, fontWeight: '800' },
  deshabilitado: { opacity: 0.45 },
  aviso: {
    backgroundColor: colores.informacionFondo,
    borderLeftColor: colores.informacion,
    borderLeftWidth: 4,
    borderRadius: 14,
    marginTop: 14,
    padding: 12,
  },
  avisoTitulo: { color: colores.informacion, fontWeight: '700' },
  avisoTexto: { color: colores.textoPrincipal, marginTop: 3 },
  seccion: { color: colores.verdeProfundo, fontSize: 19, fontWeight: '800', marginBottom: 9, marginTop: 24 },
  resumenTarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  resumenEtiqueta: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600' },
  saldo: { color: colores.verdeProfundo, fontSize: 28, fontWeight: '800', marginTop: 2 },
  resumenFila: { borderTopColor: colores.borde, borderTopWidth: 1, flexDirection: 'row', gap: 16, marginTop: 14, paddingTop: 12 },
  resumenBloque: { flex: 1 },
  resumenValor: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '800', marginTop: 3 },
  tarjetaDatos: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  dato: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 14 },
  datoBorde: { borderBottomColor: colores.borde, borderBottomWidth: 1 },
  datoIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  datoTexto: { flex: 1 },
  etiqueta: { color: colores.textoSecundario, fontSize: 12, fontWeight: '600' },
  valor: { color: colores.textoPrincipal, fontSize: 15, marginTop: 2 },
  recordatorios: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 92,
    padding: 16,
  },
  recordatoriosTexto: { flex: 1, paddingRight: 16 },
  recordatoriosEstado: { color: colores.textoPrincipal, fontSize: 17, fontWeight: '800' },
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
  credito: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderLeftColor: colores.esmeralda,
    borderLeftWidth: 4,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 8,
    padding: 16,
  },
  tarjetaPresionada: { backgroundColor: colores.superficieSecundaria },
  creditoCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  creditoTitulo: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '700' },
  creditoSaldo: { color: colores.verdeProfundo, fontSize: 22, fontWeight: '800', marginTop: 6 },
  creditoDetalle: { color: colores.textoSecundario, fontSize: 13, marginTop: 4 },
  listaTarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  movimiento: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 13 },
  movimientoBorde: { borderBottomColor: colores.borde, borderBottomWidth: 1 },
  movimientoIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  movimientoTexto: { flex: 1 },
  movimientoTitulo: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '700' },
  movimientoFecha: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  movimientoImporte: { color: colores.textoPrincipal, fontSize: 15, fontWeight: '800' },
  movimientoAnulado: { color: colores.error, textDecorationLine: 'line-through' },
  vacio: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  vacioTexto: { color: colores.textoSecundario, fontSize: 14 },
});
