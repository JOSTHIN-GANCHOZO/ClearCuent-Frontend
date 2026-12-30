import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuotaDetalle } from '@/db/abonos.repository';
import { useAbonoViewModel } from '@/features/abonos/hooks/useAbonosViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { Campo } from '@/shared/components/ui/Campo';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { Halos } from '@/shared/components/ui/Fondo';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { formatearDinero } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

const etiquetaSync = (estado: string): string =>
  estado === 'error' ? 'error de sincronización' : estado === 'pendiente' ? 'pendiente' : 'sincronizado';

function tonosCuota(estado: CuotaDetalle['estado'], tema: PaletaTema) {
  const mapa: Record<CuotaDetalle['estado'], { texto: string; color: string; fondo: string }> = {
    pendiente: { texto: 'pendiente', color: tema.advertencia, fondo: tema.advertenciaFondo },
    parcial: { texto: 'parcial', color: tema.informacion, fondo: tema.informacionFondo },
    pagada: { texto: 'pagada', color: tema.exito, fondo: tema.exitoFondo },
    vencida: { texto: 'vencida', color: tema.error, fondo: tema.errorFondo },
  };
  return mapa[estado];
}

function tonosVenta(estado: string, tema: PaletaTema) {
  const mapa: Record<string, { texto: string; color: string; fondo: string }> = {
    pagada: { texto: 'Pagada', color: tema.exito, fondo: tema.exitoFondo },
    abonada: { texto: 'Abonada', color: tema.informacion, fondo: tema.informacionFondo },
    pendiente: { texto: 'Pendiente', color: tema.advertencia, fondo: tema.advertenciaFondo },
    vencida: { texto: 'Vencida', color: tema.error, fondo: tema.errorFondo },
    anulada: { texto: 'Anulada', color: tema.textoSecundario, fondo: tema.superficieSecundaria },
  };
  return mapa[estado] ?? mapa.pendiente!;
}

export function AbonoScreen({ ventaId }: { ventaId: string }) {
  const vm = useAbonoViewModel(ventaId);
  const { tema } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [abonoAAnularId, setAbonoAAnularId] = useState<string | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');

  if (!vm.credito) {
    if (!vm.errorCarga || vm.cargando) {
      return <CargaPantalla titulo="Cargando crédito" />;
    }
    return (
      <SafeAreaView style={s.segura}>
        <Halos />
        <View style={s.estadoVacio}>
          <Text accessibilityLiveRegion="assertive" style={s.error}>
            No pudimos cargar el crédito.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void vm.cargar()} style={s.reintentar}>
            <Text style={s.reintentarTexto}>Reintentar</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const c = vm.credito;
  const estadoVenta = tonosVenta(c.estado, tema);
  const pagado = c.pagado ?? Math.max(0, c.total - c.saldo);
  const totalCuotas = c.cuotas.reduce((suma, q) => suma + q.monto, 0);
  const pagadoCuotas = c.cuotas.reduce((suma, q) => suma + q.montoPagado, 0);
  const porcentaje = totalCuotas > 0 ? Math.min(100, Math.round((pagadoCuotas / totalCuotas) * 100)) : 0;
  const cuotasPagadas = c.cuotas.filter((q) => q.estado === 'pagada').length;
  const saldado = c.saldo <= 0;
  const puedeAbonar = !saldado && c.estado !== 'anulada';
  const codigoCredito = c.codigoComprobante ?? c.codigoProvisional;
  const esProvisional = !c.codigoComprobante && Boolean(c.codigoProvisional);

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <ScrollView contentContainerStyle={s.contenido} showsVerticalScrollIndicator={false}>
        <View style={s.cabecera}>
          <Pressable
            accessibilityLabel="Volver a ventas"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [s.volver, pressed && s.volverPresionado]}
          >
            <View style={s.volverIcono}>
              <View style={s.volverChevron}>
                <IconoLinea color={tema.primario} nombre="chevron" size={16} />
              </View>
            </View>
            <Text style={s.volverTexto}>Ventas</Text>
          </Pressable>
          <View style={s.tituloGrupo}>
            <View style={s.tituloTexto}>
              <Text accessibilityRole="header" style={s.titulo}>
                {c.clienteNombre}
              </Text>
              <Text style={s.subtitulo}>
                {codigoCredito
                  ? esProvisional
                    ? `Crédito provisional ${codigoCredito}`
                    : `Crédito #${codigoCredito}`
                  : 'Detalle del crédito y abonos'}
              </Text>
            </View>
            <View style={[s.estadoChip, { backgroundColor: estadoVenta.fondo }]}>
              <Text style={[s.estadoTexto, { color: estadoVenta.color }]}>{estadoVenta.texto}</Text>
            </View>
          </View>
        </View>

        {c.revisar ? (
          <View style={[s.avisoError, { backgroundColor: tema.advertenciaFondo, borderLeftColor: tema.advertencia }]}>
            <View style={s.avisoErrorTexto}>
              <Text style={[s.avisoErrorTitulo, { color: tema.advertencia }]}>Abono por revisar (RF-51)</Text>
              <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
                Existe un sobrepago sin saldo a favor. Regularízalo anulando el abono sobrante con motivo.
              </Text>
            </View>
          </View>
        ) : null}

        {vm.avisoAbono ? (
          <View accessibilityLiveRegion="polite" style={[s.avisoExito, { backgroundColor: tema.exitoFondo, borderLeftColor: tema.exito }]}>
            <Text style={[s.avisoExitoTitulo, { color: tema.exito }]}>Abono registrado</Text>
            <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>El saldo y las cuotas ya están actualizados.</Text>
          </View>
        ) : null}

        {!vm.online ? (
          <View style={[s.aviso, { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion }]}>
            <Text style={[s.avisoTitulo, { color: tema.informacion }]}>Estás sin conexión</Text>
            <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
              Puedes registrar abonos; se sincronizarán al recuperar internet.
            </Text>
          </View>
        ) : null}

        {vm.online && vm.errorSync ? (
          <View style={[s.avisoError, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
            <View style={s.avisoErrorTexto}>
              <Text style={[s.avisoErrorTitulo, { color: tema.error }]}>No pudimos sincronizar</Text>
              <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
                Tus cambios siguen guardados en el dispositivo.
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => void vm.sincronizar()} style={s.toque}>
              <Text style={[s.reintentarTexto, { color: tema.error }]}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {vm.sincronizando ? (
          <View style={s.syncFila}>
            <ActivityIndicator color={tema.primario} size="small" />
            <Text style={[s.meta, { color: tema.textoSecundario }]}>Sincronizando cambios…</Text>
          </View>
        ) : vm.sincronizado ? (
          <Text style={[s.syncOk, { color: tema.exito }]}>Datos al día</Text>
        ) : null}

        <TarjetaHero estilo={s.resumen}>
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
          <Text style={s.metaHero}>
            Total {formatearDinero(c.total)} · {cuotasPagadas} de {c.cuotas.length} cuotas pagadas
          </Text>
          {c.items && c.items.length > 0 ? (
            <Text numberOfLines={2} style={s.metaHeroProductos}>
              Productos:{' '}
              {c.items
                .map((it) => (it.cantidad > 1 ? `${it.cantidad}× ${it.concepto}` : it.concepto))
                .join(' · ')}
            </Text>
          ) : null}
        </TarjetaHero>

        <Text style={s.seccion}>Cuotas</Text>
        {c.cuotas.map((q) => {
          const estado = tonosCuota(q.estado, tema);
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
          c.historial.map((a) => {
            const anulado = a.estado === 'anulado';
            const puedeAnular = a.tipo === 'abono' && !anulado && c.estado !== 'anulada';
            return (
              <View key={a.id} style={s.item}>
                <View style={s.itemDatos}>
                  <Text style={s.itemTitulo}>
                    {a.fecha} · {a.metodoPago}
                  </Text>
                  <Text style={s.meta}>
                    {anulado
                      ? `Anulado${a.motivoAnulacion ? ` · ${a.motivoAnulacion}` : ''}`
                      : etiquetaSync(a.estadoSync)}
                  </Text>
                </View>
                <View style={s.itemDerecha}>
                  <Text style={[s.itemMonto, anulado && { color: tema.textoSecundario, textDecorationLine: 'line-through' }]}>
                    {formatearDinero(a.monto)}
                  </Text>
                  {a.tipo === 'abono' && !anulado ? (
                    <Pressable
                      accessibilityLabel={`Comprobante de abono por ${formatearDinero(a.monto)}`}
                      accessibilityRole="button"
                      onPress={() => empujarRutaUnica(router, `/abonos/comprobante/${a.id}` as never)}
                      style={[s.anularChip, { backgroundColor: tema.exitoFondo }]}
                    >
                      <Text style={[s.anularChipTexto, { color: tema.exito }]}>Comprobante</Text>
                    </Pressable>
                  ) : null}
                  {puedeAnular ? (
                    <Pressable
                      accessibilityLabel={`Anular abono de ${formatearDinero(a.monto)}`}
                      accessibilityRole="button"
                      onPress={() => {
                        vm.setErrorAnular(null);
                        setAbonoAAnularId(a.id);
                      }}
                      style={[s.anularChip, { backgroundColor: tema.errorFondo }]}
                    >
                      <Text style={[s.anularChipTexto, { color: tema.error }]}>Anular</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <View style={s.pie}>
        <Pressable
          accessibilityRole="button"
          disabled={!puedeAbonar}
          onPress={() => empujarRutaUnica(router, `/abonos/${c.id}/registrar` as never)}
          style={({ pressed }) => [
            s.principal,
            pressed && puedeAbonar && { backgroundColor: tema.primarioFuerte },
            !puedeAbonar && s.deshabilitado,
          ]}
        >
          <Text style={s.principalTexto}>{saldado ? 'Crédito pagado' : 'Registrar abono'}</Text>
        </Pressable>
      </View>

      <HojaInferior
        onCerrar={() => setAbonoAAnularId(null)}
        titulo="Anular abono"
        visible={abonoAAnularId !== null}
      >
        <Text style={s.meta}>
          El abono se conservará como anulado y se recalcularán el saldo y las cuotas.
        </Text>
        <View style={{ marginTop: espaciado.md }}>
          <Campo
            accessibilityLabel="Motivo de anulación del abono"
            error={vm.errorAnular ?? undefined}
            etiqueta="Motivo obligatorio"
            maxLength={500}
            multiline
            onChangeText={setMotivoAnulacion}
            placeholder="Ej. Monto equivocado o pago revertido"
            value={motivoAnulacion}
          />
        </View>
        <View style={{ marginTop: espaciado.md }}>
          <Boton
            cargando={vm.anulando}
            onPress={() => {
              if (!abonoAAnularId) return;
              void vm.anularAbono(abonoAAnularId, motivoAnulacion).then((ok) => {
                if (ok) {
                  setAbonoAAnularId(null);
                  setMotivoAnulacion('');
                }
              });
            }}
            titulo="Confirmar anulación"
            variante="peligro"
          />
        </View>
      </HojaInferior>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cargando: { color: tema.textoSecundario, padding: espaciado.xxl },
    estadoVacio: { alignItems: 'center', gap: espaciado.md, padding: espaciado.xxhuge },
    contenido: { padding: espaciado.xl, paddingBottom: espaciado.xxl, paddingTop: 10 },
    cabecera: { marginBottom: espaciado.lg },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
    volverIcono: { alignItems: 'center', height: 20, justifyContent: 'center', width: 20 },
    volverChevron: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpoGrande, fontWeight: '700' },
    toque: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
    metaHeroProductos: {
      color: tema.heroTexto,
      fontSize: 13,
      fontWeight: '600',
      marginTop: 6,
      opacity: 0.92,
    },
    tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
    tituloTexto: { flex: 1 },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    estadoChip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    estadoTexto: { fontSize: 12, fontWeight: '700' },
    aviso: {
      borderRadius: radios.md,
      borderLeftWidth: 4,
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    avisoTitulo: { fontWeight: '700' },
    avisoTexto: { marginTop: 3 },
    avisoExito: {
      borderRadius: radios.md,
      borderLeftWidth: 4,
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    avisoExitoTitulo: { fontWeight: '700' },
    avisoError: {
      alignItems: 'center',
      borderRadius: radios.md,
      borderLeftWidth: 4,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    avisoErrorTexto: { flex: 1 },
    avisoErrorTitulo: { fontWeight: '700' },
    reintentar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: espaciado.sm },
    reintentarTexto: { fontWeight: '700' },
    syncFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm, marginBottom: 10 },
    syncOk: { ...tipografia.cuerpo, fontWeight: '700', marginBottom: 10 },
    resumen: { marginTop: espaciado.sm, padding: espaciado.lg },
    resumenFila: { flexDirection: 'row', gap: espaciado.lg, justifyContent: 'space-between' },
    resumenBloque: { flex: 1 },
    resumenEtiqueta: { color: tema.heroTextoSuave, ...tipografia.etiqueta, fontWeight: '700' },
    saldo: { color: tema.heroTexto, ...tipografia.titulo, fontWeight: '800', marginTop: 4 },
    pagado: { color: '#BDF3D4', ...tipografia.titulo, fontWeight: '800', marginTop: 4 },
    progreso: {
      backgroundColor: 'rgba(255,255,255,0.20)',
      borderRadius: 999,
      height: 8,
      marginTop: 14,
      overflow: 'hidden',
    },
    progresoBarra: { backgroundColor: tema.menta, borderRadius: 999, height: 8 },
    meta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 3 },
    metaHero: { color: tema.heroTextoSuave, ...tipografia.cuerpo, marginTop: 3 },
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      marginBottom: 9,
      marginTop: espaciado.xl,
    },
    cuota: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      marginBottom: espaciado.sm,
      padding: 14,
    },
    cuotaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    cuotaTitulo: { color: tema.textoPrincipal, fontWeight: '700' },
    cuotaFila: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
    cuotaPendiente: { color: tema.textoPrincipal, fontWeight: '800' },
    item: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.md,
      justifyContent: 'space-between',
      marginBottom: espaciado.sm,
      padding: 14,
    },
    itemDatos: { flex: 1 },
    itemDerecha: { alignItems: 'flex-end', gap: 6 },
    itemTitulo: { color: tema.textoPrincipal, fontWeight: '700', textTransform: 'capitalize' },
    itemMonto: { color: tema.textoPrincipal, fontWeight: '800' },
    anularChip: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    anularChipTexto: { fontSize: 12, fontWeight: '700' },
    pie: {
      backgroundColor: tema.fondo,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      padding: espaciado.lg,
    },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
      paddingHorizontal: 18,
    },
    principalTexto: { color: '#FFFFFF', fontWeight: '800', ...tipografia.cuerpoGrande },
    deshabilitado: { opacity: 0.5 },
    error: { color: tema.error, fontWeight: '600' },
  });
}
