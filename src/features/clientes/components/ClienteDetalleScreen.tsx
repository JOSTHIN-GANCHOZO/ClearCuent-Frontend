import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useClienteViewModel } from '@/features/clientes/hooks/useClienteViewModel';
import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import {
  ETIQUETA_ESTADO_CLIENTE,
  type ClasificacionCliente,
  type EstadoCliente,
} from '@/features/clientes/estadoCliente';
import { etiquetaActividad } from '@/shared/actividad';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { EstadoVacio } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero, TarjetaPresionable } from '@/shared/components/ui/Tarjeta';
import { formatearDinero } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { inicialesNombre } from '@/shared/iniciales';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

type IconoDato = 'telefono' | 'ubicacion' | 'nota';
type ApartadoCliente = 'resumen' | 'contacto' | 'recordatorios' | 'creditos' | 'historial';

const APARTADOS_CLIENTE: { id: ApartadoCliente; etiqueta: string }[] = [
  { id: 'resumen', etiqueta: 'Resumen' },
  { id: 'contacto', etiqueta: 'Contacto' },
  { id: 'recordatorios', etiqueta: 'Recordatorios' },
  { id: 'creditos', etiqueta: 'Créditos' },
  { id: 'historial', etiqueta: 'Historial' },
];

// RF-13 CA1: colores semánticos por estado del cliente.
function tonoEstado(estado: EstadoCliente, tema: PaletaTema): { fondo: string; texto: string } {
  switch (estado) {
    case 'en_mora':
      return { fondo: tema.errorFondo, texto: tema.error };
    case 'por_vencer':
      return { fondo: tema.advertenciaFondo, texto: tema.advertencia };
    case 'pendiente_configuracion':
      return { fondo: tema.informacionFondo, texto: tema.informacion };
    default:
      return { fondo: tema.exitoFondo, texto: tema.exito };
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
  const identidad = useIdentidadPanel();
  const { tema, movimientoReducido } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [apartadoActivo, setApartadoActivo] = useState<ApartadoCliente>('resumen');
  const indicePrevioRef = useRef(0);
  const direccionRef = useRef(1);
  const [opacidadContenido] = useState(() => new Animated.Value(1));
  const [desplazamientoContenido] = useState(() => new Animated.Value(0));
  const animContenidoRef = useRef<Animated.CompositeAnimation | null>(null);

  const seleccionarApartado = (nuevo: ApartadoCliente) => {
    if (nuevo === apartadoActivo) return;
    const nuevoIndice = APARTADOS_CLIENTE.findIndex((a) => a.id === nuevo);
    direccionRef.current = nuevoIndice >= indicePrevioRef.current ? 1 : -1;
    indicePrevioRef.current = nuevoIndice;
    setApartadoActivo(nuevo);
  };

  useEffect(() => {
    animContenidoRef.current?.stop();
    if (movimientoReducido) {
      opacidadContenido.setValue(1);
      desplazamientoContenido.setValue(0);
      return;
    }
    opacidadContenido.setValue(0);
    desplazamientoContenido.setValue(direccionRef.current * 10);
    const anim = Animated.parallel([
      Animated.timing(opacidadContenido, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(desplazamientoContenido, {
        toValue: 0,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    animContenidoRef.current = anim;
    anim.start();
    return () => anim.stop();
  }, [apartadoActivo, desplazamientoContenido, movimientoReducido, opacidadContenido]);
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

  if (estado.tipo === 'cargando') {
    return <CargaPantalla titulo="Cargando cliente" />;
  }

  return (
    <SafeAreaView style={styles.segura}>
      <Halos />
      <View style={styles.cabecera}>
        <Pressable
          accessibilityLabel="Volver a clientes"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <View style={styles.volverIcono}>
            <IconoLinea color={tema.primario} nombre="chevron" size={17} />
          </View>
          <Text style={styles.volverTexto}>Clientes</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>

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
                <IconoLinea color={tema.textoSecundario} nombre="telefono" size={15} />
                <Text style={styles.telefono}>{estado.cliente.telefono}</Text>
              </View>
              <View style={styles.badges}>
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor:
                        estado.resumen.saldoPendiente > 0 ? tema.errorFondo : tema.exitoFondo,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeTexto,
                      { color: estado.resumen.saldoPendiente > 0 ? tema.error : tema.exito },
                    ]}
                  >
                    {estado.resumen.saldoPendiente > 0 ? 'Con deuda' : 'Al día'}
                  </Text>
                </View>
                {/* RF-13 CA1: indicador de estado en el perfil; evita duplicar "Al día" cuando no hay deuda. */}
                {!(estado.resumen.saldoPendiente <= 0 && clasificacionCliente.estado === 'al_dia') ? (
                  <View style={[styles.badge, { backgroundColor: tonoEstado(clasificacionCliente.estado, tema).fondo }]}>
                    <Text style={[styles.badgeTexto, { color: tonoEstado(clasificacionCliente.estado, tema).texto }]}>
                      {ETIQUETA_ESTADO_CLIENTE[clasificacionCliente.estado]}
                    </Text>
                  </View>
                ) : null}
                {estado.comportamientoPago ? (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor:
                          estado.comportamientoPago === 'moroso'
                            ? tema.errorFondo
                            : estado.comportamientoPago === 'con_atrasos'
                              ? tema.advertenciaFondo
                              : estado.comportamientoPago === 'puntual'
                                ? tema.exitoFondo
                                : tema.superficieSecundaria,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeTexto,
                        {
                          color:
                            estado.comportamientoPago === 'moroso'
                              ? tema.error
                              : estado.comportamientoPago === 'con_atrasos'
                                ? tema.advertencia
                                : estado.comportamientoPago === 'puntual'
                                  ? tema.exito
                                  : tema.textoSecundario,
                        },
                      ]}
                    >
                      {estado.comportamientoPago === 'puntual'
                        ? 'Pago puntual'
                        : estado.comportamientoPago === 'con_atrasos'
                          ? 'Con atrasos'
                          : estado.comportamientoPago === 'moroso'
                            ? 'Moroso'
                            : 'Sin créditos'}
                    </Text>
                  </View>
                ) : null}
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor:
                        estado.cliente.estadoSync === 'error'
                          ? tema.errorFondo
                          : estado.cliente.estadoSync === 'pendiente'
                            ? tema.advertenciaFondo
                            : tema.exitoFondo,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeTexto,
                      {
                        color:
                          estado.cliente.estadoSync === 'error'
                            ? tema.error
                            : estado.cliente.estadoSync === 'pendiente'
                              ? tema.advertencia
                              : tema.exito,
                      },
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
              onPress={() => empujarRutaUnica(router, `/clientes/${id}/editar`)}
              style={({ pressed }) => [
                styles.editar,
                pressed && estado.online && { opacity: 0.8 },
                !estado.online && styles.deshabilitado,
              ]}
            >
              <IconoLinea color={tema.primario} nombre="usuario" size={18} />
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

            <ScrollView
              horizontal
              contentContainerStyle={styles.apartados}
              showsHorizontalScrollIndicator={false}
              style={styles.apartadosScroll}
            >
              {APARTADOS_CLIENTE.map((apartado) => {
                const activo = apartadoActivo === apartado.id;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: activo }}
                    key={apartado.id}
                    onPress={() => seleccionarApartado(apartado.id)}
                    style={({ pressed }) => [
                      styles.apartadoBoton,
                      activo && styles.apartadoBotonActivo,
                      pressed && styles.apartadoPresionado,
                    ]}
                  >
                    {apartado.id === 'historial' ? (
                      <IconoLinea
                        color={activo ? '#FFFFFF' : tema.textoSecundario}
                        nombre="reloj"
                        size={15}
                      />
                    ) : null}
                    <Text style={[styles.apartadoTexto, activo && styles.apartadoTextoActivo]}>
                      {apartado.etiqueta}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Animated.View
              style={{
                opacity: opacidadContenido,
                transform: [{ translateX: desplazamientoContenido }],
              }}
            >
            {apartadoActivo === 'resumen' ? (
              <>
                <Text style={styles.seccion}>Resumen</Text>
                <TarjetaHero estilo={styles.resumenTarjeta}>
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
                    {estado.cliente.limiteCredito !== null && estado.cliente.limiteCredito !== undefined ? (
                      <View style={styles.resumenBloque}>
                        <Text style={styles.resumenEtiqueta}>Límite</Text>
                        <Text style={styles.resumenValor}>
                          {formatearDinero(estado.cliente.limiteCredito)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </TarjetaHero>
                {estado.resumen.saldoPendiente > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const tel = estado.cliente.telefono.replace(/\D/g, '');
                      if (!tel) return;
                      const creditosActivos = estado.creditos ?? [];
                      const cuentas = estado.cuentasCobro ?? [];
                      const detalleCreditos =
                        creditosActivos.length > 0
                          ? '\n\n*Detalle de créditos pendientes:*\n' +
                            creditosActivos
                              .slice(0, 6)
                              .map(
                                (c) =>
                                  `• ${formatearFechaVisible(c.fecha)} · Saldo ${formatearDinero(c.saldo)}`,
                              )
                              .join('\n')
                          : '';
                      const detalleCuentas =
                        cuentas.length > 0
                          ? '\n\n*Cuentas para transferir:*\n' +
                            cuentas
                              .map(
                                (cta, i) =>
                                  `${i + 1}. ${cta.banco} (${cta.tipoCuenta}) - ${cta.numeroCuenta} · ${cta.titular}`,
                              )
                              .join('\n')
                          : '';
                      const nombreComercio =
                        identidad?.negocio?.trim() || identidad?.nombre?.trim() || 'ClearCuent';
                      const msg = `*${nombreComercio}*\n*Estado de cuenta*\n\nHola *${estado.cliente.nombre}*, te compartimos el resumen de tu cuenta:\n\n• *Total adeudado:* ${formatearDinero(estado.resumen.saldoPendiente)}${detalleCreditos}${detalleCuentas}\n\n¡Muchas gracias por tu preferencia!`;
                      void Linking.openURL(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`);
                    }}
                    style={styles.editar}
                  >
                    <IconoLinea color={tema.primario} nombre="venta" size={18} />
                    <Text style={styles.editarTexto}>Enviar estado de cuenta (WhatsApp)</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}

            {apartadoActivo === 'contacto' ? (
              <>
                <Text style={styles.seccion}>Datos de contacto</Text>
                <View style={styles.tarjetaDatos}>
                  <Dato estilos={styles} icono="telefono" etiqueta="Teléfono" valor={estado.cliente.telefono} />
                  <Dato
                    estilos={styles}
                    icono="ubicacion"
                    etiqueta="Dirección"
                    valor={estado.cliente.direccion ?? 'No registrada'}
                  />
                  <Dato estilos={styles} icono="nota" etiqueta="Notas" ultimo valor={estado.cliente.notas ?? 'Sin notas'} />
                </View>
              </>
            ) : null}

            {apartadoActivo === 'recordatorios' ? (
              <>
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
                      color={tema.primario}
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
                      thumbColor={tema.superficie}
                      trackColor={{ false: tema.textoApagado, true: tema.esmeralda }}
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

            {apartadoActivo === 'creditos' ? (
              <>
                {/* RF-12 CA3: créditos activos con saldo y próxima cuota. */}
                <Text style={styles.seccion}>Créditos activos</Text>
                {creditos.length === 0 ? (
                  <EstadoVacio descripcion="Los créditos activos aparecerán aquí." icono="abono" titulo="Sin créditos activos" />
                ) : (
                  creditos.map((credito) => (
                    <TarjetaPresionable
                      accessibilityLabel={`Crédito del ${formatearFechaVisible(credito.fecha)}, saldo ${formatearDinero(credito.saldo)}, ${
                        credito.datosIncompletos || !credito.proximaCuota
                          ? 'datos incompletos'
                          : `próxima cuota ${formatearFechaVisible(credito.proximaCuota.fechaVencimiento)} por ${formatearDinero(credito.proximaCuota.pendiente)}`
                      }`}
                      estilo={styles.credito}
                      key={credito.ventaId}
                      onPress={() => empujarRutaUnica(router, `/ventas/${credito.ventaId}`)}
                    >
                      <View style={styles.creditoCabecera}>
                        <View style={styles.creditoTituloFila}>
                          <View style={styles.datoIcono}>
                            <IconoLinea color={tema.primario} nombre="abono" size={18} />
                          </View>
                          <Text style={styles.creditoTitulo}>
                            Crédito del {formatearFechaVisible(credito.fecha)}
                          </Text>
                        </View>
                        <IconoLinea color={tema.textoApagado} nombre="chevron" size={16} />
                      </View>
                      <Text style={styles.creditoSaldo}>{formatearDinero(credito.saldo)}</Text>
                      <Text style={styles.creditoDetalle}>
                        {credito.datosIncompletos || !credito.proximaCuota
                          ? 'Datos incompletos'
                          : `Próxima cuota #${credito.proximaCuota.numero} · ${formatearFechaVisible(credito.proximaCuota.fechaVencimiento)} · ${formatearDinero(credito.proximaCuota.pendiente)}`}
                      </Text>
                    </TarjetaPresionable>
                  ))
                )}
              </>
            ) : null}

            {apartadoActivo === 'historial' ? (
              <>
                {/* RF-12 CA2: historial consolidado de ventas y pagos, anulados incluidos. */}
                <View style={styles.tituloHistorial}>
                  <IconoLinea color={tema.primario} nombre="reloj" size={19} />
                  <Text style={styles.seccion}>Historial</Text>
                </View>
                {historial.length === 0 ? (
                  <EstadoVacio descripcion="Ventas y abonos de este cliente." icono="reloj" titulo="Sin movimientos" />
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
                              empujarRutaUnica(router, `/abonos/${evento.ventaId}`);
                            } else {
                              empujarRutaUnica(router, `/ventas/${evento.ventaId}`);
                            }
                          }}
                          style={({ pressed }) => [
                            styles.movimiento,
                            indice < historial.length - 1 && styles.movimientoBorde,
                            pressed && { backgroundColor: tema.superficieSecundaria },
                          ]}
                        >
                          <View style={styles.movimientoIcono}>
                            <IconoLinea
                              color={tema.primario}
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
                            style={[
                              styles.movimientoImporte,
                              {
                                color: evento.esAnulado
                                  ? tema.textoSecundario
                                  : evento.tipo === 'pago'
                                    ? tema.exito
                                    : tema.textoPrincipal,
                              },
                              evento.esAnulado && styles.movimientoAnulado,
                            ]}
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
            </Animated.View>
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
  estilos,
}: {
  etiqueta: string;
  icono: IconoDato;
  ultimo?: boolean;
  valor: string;
  estilos: ReturnType<typeof crearEstilos>;
}) {
  const { tema } = useTema();
  return (
    <View style={[estilos.dato, !ultimo && estilos.datoBorde]}>
      <View style={estilos.datoIcono}>
        <IconoLinea color={tema.primario} nombre={icono} size={18} />
      </View>
      <View style={estilos.datoTexto}>
        <Text style={estilos.etiqueta}>{etiqueta}</Text>
        <Text style={estilos.valor}>{valor}</Text>
      </View>
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { padding: espaciado.xl, paddingBottom: espaciado.xxhuge, paddingTop: espaciado.sm },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 4,
      minHeight: 44,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.72 },
    volverIcono: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    centro: { alignItems: 'center', justifyContent: 'center', minHeight: 420 },
    tituloEstado: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '700', marginTop: 12, textAlign: 'center' },
    boton: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      marginTop: 18,
      minHeight: 52,
      paddingHorizontal: espaciado.xxl,
    },
    botonTexto: { color: '#FFFFFF', fontWeight: '700' },
    hero: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.vidrioBorde,
      borderRadius: radios.xxl,
      borderWidth: 1,
      marginTop: espaciado.sm,
      paddingHorizontal: 18,
      paddingVertical: espaciado.xxl,
    },
    avatar: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 70,
      justifyContent: 'center',
      width: 70,
    },
    avatarTexto: { color: tema.primario, fontSize: 24, fontWeight: '800' },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5, marginTop: 12, textAlign: 'center' },
    telefonoFila: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 5 },
    telefono: { color: tema.textoSecundario, fontSize: 15 },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 12 },
    badge: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    badgeTexto: { fontSize: 12, fontWeight: '700' },
    editar: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'center',
      marginTop: 12,
      minHeight: 48,
      paddingHorizontal: espaciado.md,
    },
    editarTexto: { color: tema.primario, fontSize: 15, fontWeight: '800' },
    deshabilitado: { opacity: 0.45 },
    aviso: {
      backgroundColor: tema.informacionFondo,
      borderLeftColor: tema.informacion,
      borderLeftWidth: 4,
      borderRadius: radios.md,
      marginTop: 14,
      padding: espaciado.md,
    },
    avisoTitulo: { color: tema.informacion, fontWeight: '700' },
    avisoTexto: { color: tema.textoPrincipal, marginTop: 3 },
    apartadosScroll: { flexGrow: 0, marginTop: espaciado.md },
    apartados: { alignItems: 'center', gap: 8, paddingRight: espaciado.md, paddingVertical: 4 },
    apartadoBoton: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 14,
    },
    apartadoBotonActivo: { backgroundColor: tema.primario, borderColor: tema.primario },
    apartadoPresionado: { opacity: 0.78 },
    apartadoTexto: { color: tema.textoSecundario, ...tipografia.cuerpo, fontWeight: '700' },
    apartadoTextoActivo: { color: '#FFFFFF' },
    tituloHistorial: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
    seccion: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800', marginBottom: 9, marginTop: espaciado.xxl },
    resumenTarjeta: { padding: espaciado.lg },
    resumenEtiqueta: { color: tema.heroTextoSuave, fontSize: 12, fontWeight: '600' },
    saldo: { color: tema.heroTexto, ...tipografia.tituloGrande, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 },
    resumenFila: {
      borderTopColor: 'rgba(255,255,255,0.22)',
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: espaciado.lg,
      marginTop: 14,
      paddingTop: 12,
    },
    resumenBloque: { flex: 1 },
    resumenValor: { color: tema.heroTexto, ...tipografia.cuerpoGrande, fontWeight: '800', marginTop: 3 },
    tarjetaDatos: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      paddingHorizontal: espaciado.lg,
    },
    dato: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, paddingVertical: 14 },
    datoBorde: { borderBottomColor: tema.bordeSuave, borderBottomWidth: 1 },
    datoIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 38,
      justifyContent: 'center',
      width: 38,
    },
    datoTexto: { flex: 1 },
    etiqueta: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600' },
    valor: { color: tema.textoPrincipal, fontSize: 15, marginTop: 2 },
    recordatorios: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 92,
      padding: espaciado.lg,
    },
    recordatoriosTexto: { flex: 1, paddingRight: espaciado.lg },
    recordatoriosEstado: { color: tema.textoPrincipal, fontSize: 17, fontWeight: '800' },
    recordatoriosDetalle: { color: tema.textoSecundario, fontSize: 14, marginTop: 5 },
    errorRecordatorios: {
      backgroundColor: tema.errorFondo,
      borderLeftColor: tema.error,
      borderLeftWidth: 4,
      borderRadius: radios.md,
      marginTop: espaciado.md,
      padding: espaciado.md,
    },
    errorRecordatoriosTexto: { color: tema.textoPrincipal },
    reintentarRecordatorios: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
    reintentarRecordatoriosTexto: { color: tema.error, fontWeight: '700' },
    credito: {
      marginBottom: espaciado.sm,
    },
    creditoCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    creditoTituloFila: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: espaciado.sm },
    creditoTitulo: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    creditoSaldo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', marginTop: 6 },
    creditoDetalle: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 4 },
    listaTarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      paddingHorizontal: 14,
    },
    movimiento: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, paddingVertical: 13 },
    movimientoBorde: { borderBottomColor: tema.bordeSuave, borderBottomWidth: 1 },
    movimientoIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    movimientoTexto: { flex: 1 },
    movimientoTitulo: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    movimientoFecha: { color: tema.textoSecundario, fontSize: 12, marginTop: 2 },
    movimientoImporte: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '800' },
    movimientoAnulado: { textDecorationLine: 'line-through' },
  });
}
