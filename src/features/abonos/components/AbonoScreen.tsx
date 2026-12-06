import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuotaDetalle } from '@/db/abonos.repository';
import { useAbonoViewModel } from '@/features/abonos/hooks/useAbonosViewModel';
import { formatearDinero } from '@/shared/dinero';
import { colores } from '@/shared/theme/colores';

const ESTADOS_CUOTA: Record<
  CuotaDetalle['estado'],
  { texto: string; color: string; fondo: string }
> = {
  pendiente: { texto: 'pendiente', color: colores.advertencia, fondo: colores.advertenciaFondo },
  parcial: { texto: 'parcial', color: colores.informacion, fondo: colores.informacionFondo },
  pagada: { texto: 'pagada', color: colores.exito, fondo: colores.exitoFondo },
  vencida: { texto: 'vencida', color: colores.error, fondo: colores.errorFondo },
};

const ESTADOS_VENTA: Record<string, { texto: string; color: string; fondo: string }> = {
  pagada: { texto: 'Pagada', color: colores.exito, fondo: colores.exitoFondo },
  abonada: { texto: 'Abonada', color: colores.informacion, fondo: colores.informacionFondo },
  pendiente: { texto: 'Pendiente', color: colores.advertencia, fondo: colores.advertenciaFondo },
  vencida: { texto: 'Vencida', color: colores.error, fondo: colores.errorFondo },
  anulada: {
    texto: 'Anulada',
    color: colores.textoSecundario,
    fondo: colores.superficieSecundaria,
  },
};

const etiquetaSync = (estado: string): string =>
  estado === 'error' ? 'error de sincronización' : estado === 'pendiente' ? 'pendiente' : 'sincronizado';

export function AbonoScreen({ ventaId }: { ventaId: string }) {
  const vm = useAbonoViewModel(ventaId);

  if (!vm.credito) {
    return (
      <SafeAreaView style={s.segura}>
        {vm.errorCarga && !vm.cargando ? (
          <View style={s.estadoVacio}>
            <Text accessibilityLiveRegion="assertive" style={s.error}>
              No pudimos cargar el crédito.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={s.reintentar}>
              <Text style={s.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={s.cargando}>Cargando crédito…</Text>
        )}
      </SafeAreaView>
    );
  }

  const c = vm.credito;
  const estadoVenta = ESTADOS_VENTA[c.estado] ?? ESTADOS_VENTA.pendiente!;
  const pagado = c.pagado ?? Math.max(0, c.total - c.saldo);
  const totalCuotas = c.cuotas.reduce((suma, q) => suma + q.monto, 0);
  const pagadoCuotas = c.cuotas.reduce((suma, q) => suma + q.montoPagado, 0);
  const porcentaje = totalCuotas > 0 ? Math.min(100, Math.round((pagadoCuotas / totalCuotas) * 100)) : 0;
  const cuotasPagadas = c.cuotas.filter((q) => q.estado === 'pagada').length;
  const saldado = c.saldo <= 0;
  const puedeAbonar = !saldado && c.estado !== 'anulada';

  return (
    <SafeAreaView style={s.segura}>
      <ScrollView contentContainerStyle={s.contenido}>
        <View style={s.cabecera}>
          <Pressable accessibilityLabel="Volver a ventas" onPress={() => router.back()} style={s.toque}>
            <Text style={s.enlace}>‹ Ventas</Text>
          </Pressable>
          <View style={s.tituloGrupo}>
            <View style={s.riel} />
            <View style={s.tituloTexto}>
              <Text accessibilityRole="header" style={s.titulo}>
                {c.clienteNombre}
              </Text>
              <Text style={s.subtitulo}>Detalle del crédito y abonos</Text>
            </View>
            <View style={[s.estadoChip, { backgroundColor: estadoVenta.fondo }]}>
              <Text style={[s.estadoTexto, { color: estadoVenta.color }]}>{estadoVenta.texto}</Text>
            </View>
          </View>
        </View>

        {vm.avisoAbono ? (
          <View accessibilityLiveRegion="polite" style={s.avisoExito}>
            <Text style={s.avisoExitoTitulo}>Abono registrado</Text>
            <Text style={s.avisoTexto}>El saldo y las cuotas ya están actualizados.</Text>
          </View>
        ) : null}

        {!vm.online ? (
          <View style={s.aviso}>
            <Text style={s.avisoTitulo}>Estás sin conexión</Text>
            <Text style={s.avisoTexto}>
              Puedes registrar abonos; se sincronizarán al recuperar internet.
            </Text>
          </View>
        ) : null}

        {vm.online && vm.errorSync ? (
          <View style={s.avisoError}>
            <View style={s.avisoErrorTexto}>
              <Text style={s.avisoErrorTitulo}>No pudimos sincronizar</Text>
              <Text style={s.avisoTexto}>Tus cambios siguen guardados en el dispositivo.</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => void vm.sincronizar()} style={s.toque}>
              <Text style={s.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {vm.sincronizando ? (
          <View style={s.syncFila}>
            <ActivityIndicator color={colores.primario} size="small" />
            <Text style={s.meta}>Sincronizando cambios…</Text>
          </View>
        ) : vm.sincronizado ? (
          <Text style={s.syncOk}>Datos al día</Text>
        ) : null}

        <View style={s.resumen}>
          <View style={s.resumenFila}>
            <View style={s.resumenBloque}>
              <Text style={s.resumenEtiqueta}>Saldo pendiente</Text>
              <Text style={s.saldo}>{formatearDinero(c.saldo)}</Text>
            </View>
            <View style={s.resumenBloque}>
              <Text style={s.resumenEtiqueta}>Pagado</Text>
              <Text style={s.pagado}>{formatearDinero(pagado)}</Text>
            </View>
          </View>
          <View style={s.progreso}>
            <View style={[s.progresoBarra, { width: `${porcentaje}%` }]} />
          </View>
          <Text style={s.meta}>
            Total {formatearDinero(c.total)} · {cuotasPagadas} de {c.cuotas.length} cuotas pagadas
          </Text>
        </View>

        <Text style={s.seccion}>Cuotas</Text>
        {c.cuotas.map((q) => {
          const estado = ESTADOS_CUOTA[q.estado];
          return (
            <View key={q.id} style={s.cuota}>
              <View style={s.cuotaCabecera}>
                <Text style={s.cuotaTitulo}>Cuota {q.numero}</Text>
                <View style={[s.estadoChip, { backgroundColor: estado.fondo }]}>
                  <Text style={[s.estadoTexto, { color: estado.color }]}>{estado.texto}</Text>
                </View>
              </View>
              <Text style={s.meta}>Vence {q.fechaVencimiento}</Text>
              <View style={s.cuotaFila}>
                <Text style={s.cuotaPendiente}>
                  {formatearDinero(Math.max(0, q.monto - q.montoPagado))} pendiente
                </Text>
                <Text style={s.meta}>{formatearDinero(q.montoPagado)} pagado</Text>
              </View>
            </View>
          );
        })}

        <Text style={s.seccion}>Historial</Text>
        {c.historial.length === 0 ? (
          <Text style={s.meta}>Todavía no hay abonos.</Text>
        ) : (
          c.historial.map((a) => (
            <View key={a.id} style={s.item}>
              <View style={s.itemDatos}>
                <Text style={s.itemTitulo}>
                  {a.fecha} · {a.metodoPago}
                </Text>
                <Text style={s.meta}>{etiquetaSync(a.estadoSync)}</Text>
              </View>
              <Text style={s.itemMonto}>{formatearDinero(a.monto)}</Text>
            </View>
          ))
        )}
      </ScrollView>

      <View style={s.pie}>
        <Pressable
          accessibilityRole="button"
          disabled={!puedeAbonar}
          onPress={() => router.push(`/abonos/${c.id}/registrar` as never)}
          style={[s.principal, !puedeAbonar && s.deshabilitado]}
        >
          <Text style={s.principalTexto}>{saldado ? 'Crédito pagado' : 'Registrar abono'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  cargando: { color: colores.textoSecundario, padding: 24 },
  estadoVacio: { alignItems: 'center', gap: 12, padding: 32 },
  contenido: { padding: 22, paddingBottom: 24, paddingTop: 10 },
  cabecera: { marginBottom: 16 },
  toque: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  enlace: { color: colores.primario, fontWeight: '700' },
  tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
  riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 44, width: 5 },
  tituloTexto: { flex: 1 },
  titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  estadoChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  estadoTexto: { fontSize: 12, fontWeight: '700' },
  aviso: {
    backgroundColor: colores.informacionFondo,
    borderLeftColor: colores.informacion,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginBottom: 12,
    padding: 12,
  },
  avisoTitulo: { color: colores.informacion, fontWeight: '700' },
  avisoTexto: { color: colores.textoPrincipal, marginTop: 3 },
  avisoExito: {
    backgroundColor: colores.exitoFondo,
    borderLeftColor: colores.exito,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginBottom: 12,
    padding: 12,
  },
  avisoExitoTitulo: { color: colores.exito, fontWeight: '700' },
  avisoError: {
    alignItems: 'center',
    backgroundColor: colores.errorFondo,
    borderLeftColor: colores.error,
    borderLeftWidth: 4,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 12,
    padding: 12,
  },
  avisoErrorTexto: { flex: 1 },
  avisoErrorTitulo: { color: colores.error, fontWeight: '700' },
  reintentar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
  reintentarTexto: { color: colores.error, fontWeight: '700' },
  syncFila: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 10 },
  syncOk: { color: colores.exito, fontSize: 13, fontWeight: '700', marginBottom: 10 },
  resumen: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  resumenFila: { flexDirection: 'row', gap: 16, justifyContent: 'space-between' },
  resumenBloque: { flex: 1 },
  resumenEtiqueta: { color: colores.textoSecundario, fontSize: 13, fontWeight: '600' },
  saldo: { color: colores.verdeProfundo, fontSize: 24, fontWeight: '800', marginTop: 4 },
  pagado: { color: colores.exito, fontSize: 24, fontWeight: '800', marginTop: 4 },
  progreso: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 999,
    height: 8,
    marginTop: 14,
    overflow: 'hidden',
  },
  progresoBarra: { backgroundColor: colores.esmeralda, borderRadius: 999, height: 8 },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 9,
    marginTop: 20,
  },
  cuota: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    padding: 14,
  },
  cuotaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  cuotaTitulo: { color: colores.textoPrincipal, fontWeight: '700' },
  cuotaFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  cuotaPendiente: { color: colores.textoPrincipal, fontWeight: '800' },
  meta: { color: colores.textoSecundario, fontSize: 13, marginTop: 3 },
  item: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 8,
    padding: 14,
  },
  itemDatos: { flex: 1 },
  itemTitulo: { color: colores.textoPrincipal, fontWeight: '700', textTransform: 'capitalize' },
  itemMonto: { color: colores.textoPrincipal, fontWeight: '800' },
  pie: {
    backgroundColor: colores.fondo,
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    padding: 16,
  },
  principal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 18,
  },
  principalTexto: { color: colores.superficie, fontWeight: '800' },
  deshabilitado: { opacity: 0.5 },
  error: { color: colores.error, fontWeight: '600' },
});
