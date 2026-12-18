import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useRegistrarAbonoViewModel } from '@/features/abonos/hooks/useRegistrarAbonoViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { SelectorImagenComprobante } from '@/shared/components/SelectorImagenComprobante';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const textoDesdeCentavos = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

export function RegistrarAbonoScreen({ ventaId }: { ventaId: string }) {
  const vm = useRegistrarAbonoViewModel(ventaId);
  const { tema, sombra } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [texto, setTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);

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
  const totalCuotas = c.cuotas.reduce((suma, q) => suma + q.monto, 0);
  const pagadoCuotas = c.cuotas.reduce((suma, q) => suma + q.montoPagado, 0);
  const porcentaje = totalCuotas > 0 ? Math.min(100, Math.round((pagadoCuotas / totalCuotas) * 100)) : 0;

  const usarSaldoTotal = () => {
    setTexto(textoDesdeCentavos(c.saldo));
    vm.setMonto(c.saldo);
    setConfirmando(false);
  };

  const alConfirmar = async () => {
    const guardado = await vm.confirmar();
    if (guardado) router.back();
  };

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <ScrollView
        contentContainerStyle={s.contenido}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.cabecera}>
          <Pressable
            accessibilityLabel="Volver al detalle del crédito"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [s.volver, pressed && s.volverPresionado]}
          >
            <View style={s.volverIcono}>
              <View style={s.volverChevron}>
                <IconoLinea color={tema.primario} nombre="chevron" size={16} />
              </View>
            </View>
            <Text style={s.volverTexto}>Detalle</Text>
          </Pressable>
          <View style={s.tituloGrupo}>
            <View style={s.tituloTexto}>
              <Text accessibilityRole="header" style={s.titulo}>
                Registrar abono
              </Text>
              <Text style={s.subtitulo}>{c.clienteNombre}</Text>
            </View>
          </View>
        </View>

        <TarjetaHero estilo={s.hero}>
          <Text style={s.heroEtiqueta}>Saldo pendiente</Text>
          <Text style={s.heroMonto}>{formatearDinero(c.saldo)}</Text>
          <View style={s.heroFila}>
            <Text style={s.heroMeta}>Pagado {formatearDinero(c.pagado)}</Text>
            <Text style={s.heroMeta}>Total {formatearDinero(c.total)}</Text>
          </View>
          <View style={s.heroProgreso}>
            <View style={[s.heroBarra, { width: `${porcentaje}%` }]} />
          </View>
        </TarjetaHero>

        <Text style={s.seccion}>Monto del abono</Text>
        <View
          style={[
            s.inputDinero,
            { backgroundColor: tema.superficieElevada, borderColor: confirmando ? tema.borde : tema.primario },
            confirmando && { backgroundColor: tema.superficieSecundaria },
          ]}
        >
          <Text style={s.simbolo}>$</Text>
          <TextInput
            accessibilityLabel="Monto del abono en dólares"
            editable={!confirmando}
            keyboardType="decimal-pad"
            onChangeText={(valor) => {
              setTexto(valor);
              vm.setMonto(textoACentavos(valor) ?? 0);
              setConfirmando(false);
            }}
            placeholder="0,00"
            placeholderTextColor={tema.textoPlaceholder}
            style={s.campo}
            value={texto}
          />
        </View>
        <View style={s.chips}>
          <Pressable
            accessibilityRole="button"
            onPress={usarSaldoTotal}
            style={({ pressed }) => [s.chip, pressed && { opacity: 0.7 }]}
          >
            <Text style={s.chipTexto}>Usar saldo total</Text>
          </Pressable>
          <Text style={s.meta}>Máximo {formatearDinero(c.saldo)}</Text>
        </View>
        {vm.errorMonto && texto ? (
          <Text accessibilityLiveRegion="assertive" style={s.error}>
            {vm.errorMonto}
          </Text>
        ) : null}

        <Text style={s.seccion}>Método de pago</Text>
        <View style={s.fila}>
          {(['efectivo', 'transferencia'] as const).map((metodo) => {
            const activo = vm.metodoPago === metodo;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: activo }}
                key={metodo}
                onPress={() => {
                  vm.setMetodoPago(metodo);
                  setConfirmando(false);
                }}
                style={[
                  s.opcion,
                  { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
                  activo && { backgroundColor: tema.exitoFondo, borderColor: tema.primario, borderWidth: 2 },
                ]}
              >
                <Text style={[s.opcionTitulo, activo && { color: tema.primario }]}>
                  {metodo === 'efectivo' ? 'Efectivo' : 'Transferencia'}
                </Text>
                <Text style={[s.opcionMeta, activo && { color: tema.primario }]}>
                  {metodo === 'efectivo' ? 'Pago en mano' : 'Banco o app'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {vm.metodoPago === 'transferencia' ? (
          <>
            <Text style={s.seccion}>Referencia opcional</Text>
            <TextInput
              accessibilityLabel="Referencia de transferencia opcional"
              editable={!confirmando}
              maxLength={120}
              onChangeText={vm.setReferencia}
              placeholder="Ej. comprobante 1234"
              placeholderTextColor={tema.textoPlaceholder}
              style={[s.input, { backgroundColor: tema.superficieElevada, borderColor: tema.borde, color: tema.textoPrincipal }]}
              value={vm.referencia}
            />
            <SelectorImagenComprobante
              deshabilitado={confirmando}
              onCambiar={vm.setComprobanteUri}
              uri={vm.comprobanteUri}
            />
          </>
        ) : null}

        <Text style={s.seccion}>Fecha</Text>
        <View style={[s.lecturaFila, { backgroundColor: tema.superficieSecundaria }]}>
          <Text style={s.lecturaTexto}>{vm.fecha}</Text>
          <Text style={s.lecturaEtiqueta}>hoy</Text>
        </View>

        <View style={[s.nota, { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion }]}>
          <Text style={[s.notaTexto, { color: tema.textoSecundario }]}>
            El abono se aplica primero a la cuota más antigua. Si sobra, pasa a las siguientes.
          </Text>
        </View>

        {confirmando ? (
          <View style={[s.confirmacion, { backgroundColor: tema.superficieElevada, borderColor: tema.primario }]}>
            <Text style={s.confirmarTitulo}>Revisa antes de confirmar</Text>
            <View style={s.confirmarFila}>
              <Text style={s.confirmarEtiqueta}>Monto</Text>
              <Text style={s.confirmarValor}>{formatearDinero(vm.monto)}</Text>
            </View>
            <View style={s.confirmarFila}>
              <Text style={s.confirmarEtiqueta}>Método</Text>
              <Text style={s.confirmarValor}>{vm.metodoPago}</Text>
            </View>
            <View style={s.confirmarFila}>
              <Text style={s.confirmarEtiqueta}>Fecha</Text>
              <Text style={s.confirmarValor}>{vm.fecha}</Text>
            </View>
            <View style={s.confirmarFila}>
              <Text style={s.confirmarEtiqueta}>Saldo después</Text>
              <Text style={s.confirmarValor}>{formatearDinero(Math.max(0, c.saldo - vm.monto))}</Text>
            </View>
            <Text style={s.meta}>Se guarda en el dispositivo y queda pendiente de sincronizar.</Text>
          </View>
        ) : null}

        {vm.resultado === 'error' ? (
          <Text accessibilityLiveRegion="assertive" style={s.error}>
            No se guardó el abono. Revisa el saldo e inténtalo otra vez.
          </Text>
        ) : null}
      </ScrollView>

      <View style={s.pie}>
        {confirmando ? (
          <View style={s.pieFila}>
            <Pressable
              accessibilityRole="button"
              disabled={vm.guardando}
              onPress={() => setConfirmando(false)}
              style={[s.secundario, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}
            >
              <Text style={s.secundarioTexto}>Editar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={vm.guardando}
              onPress={() => void alConfirmar()}
              style={({ pressed }) => [
                s.principal,
                s.principalCrece,
                sombra.media,
                pressed && { backgroundColor: tema.primarioFuerte },
                vm.guardando && s.deshabilitado,
              ]}
            >
              <Text style={s.principalTexto}>{vm.guardando ? 'Guardando…' : 'Confirmar abono'}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!vm.valido}
            onPress={() => setConfirmando(true)}
            style={({ pressed }) => [
              s.principal,
              sombra.media,
              pressed && { backgroundColor: tema.primarioFuerte },
              !vm.valido && s.deshabilitado,
            ]}
          >
            <Text style={s.principalTexto}>Revisar abono</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cargando: { color: tema.textoSecundario },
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
    tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
    tituloTexto: { flex: 1 },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    hero: { padding: espaciado.lg },
    heroEtiqueta: { color: tema.heroTextoSuave, ...tipografia.cuerpo, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, ...tipografia.display, fontWeight: '800', letterSpacing: -0.6, marginTop: 4 },
    heroFila: { flexDirection: 'row', gap: espaciado.lg, justifyContent: 'space-between', marginTop: 12 },
    heroMeta: { color: tema.heroTextoSuave, ...tipografia.cuerpo, fontWeight: '600' },
    heroProgreso: {
      backgroundColor: 'rgba(255,255,255,0.20)',
      borderRadius: 999,
      height: 8,
      marginTop: 12,
      overflow: 'hidden',
    },
    heroBarra: { backgroundColor: tema.menta, borderRadius: 999, height: 8 },
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      marginBottom: 8,
      marginTop: espaciado.xl,
    },
    inputDinero: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 58,
      paddingHorizontal: 14,
    },
    simbolo: { color: tema.primario, fontSize: 20, fontWeight: '800', marginRight: 8 },
    campo: { flex: 1, fontSize: 20, fontWeight: '700', color: tema.textoPrincipal },
    chips: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
    chip: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.mentaClaro,
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 36,
      paddingHorizontal: 14,
    },
    chipTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    meta: { color: tema.textoSecundario, ...tipografia.cuerpo },
    fila: { flexDirection: 'row', gap: 10 },
    opcion: {
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      gap: 3,
      justifyContent: 'center',
      minHeight: 64,
      paddingHorizontal: 14,
    },
    opcionTitulo: { color: tema.textoPrincipal, fontWeight: '800' },
    opcionMeta: { color: tema.textoSecundario, fontSize: 12 },
    input: {
      borderRadius: radios.lg,
      borderWidth: 1,
      minHeight: 52,
      paddingHorizontal: 14,
    },
    lecturaFila: {
      alignItems: 'center',
      borderRadius: radios.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: espaciado.lg,
      paddingVertical: 14,
    },
    lecturaTexto: { color: tema.textoPrincipal, fontWeight: '700' },
    lecturaEtiqueta: { color: tema.textoSecundario, ...tipografia.cuerpo },
    nota: {
      borderRadius: radios.md,
      borderLeftWidth: 4,
      marginTop: espaciado.xl,
      padding: espaciado.md,
    },
    notaTexto: { ...tipografia.cuerpo },
    confirmacion: {
      borderRadius: radios.lg,
      borderWidth: 1,
      marginTop: espaciado.xl,
      padding: espaciado.lg,
    },
    confirmarTitulo: {
      color: tema.textoPrincipal,
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      marginBottom: 10,
    },
    confirmarFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 7,
    },
    confirmarEtiqueta: { color: tema.textoSecundario, ...tipografia.cuerpo },
    confirmarValor: { color: tema.textoPrincipal, fontWeight: '800', textTransform: 'capitalize' },
    error: { color: tema.error, fontWeight: '600', marginTop: 10 },
    pie: {
      backgroundColor: tema.fondo,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      padding: espaciado.lg,
    },
    pieFila: { flexDirection: 'row', gap: 10 },
    principal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 54,
      paddingHorizontal: 18,
    },
    principalCrece: { flex: 1 },
    principalTexto: { color: '#FFFFFF', fontWeight: '800', ...tipografia.cuerpoGrande },
    secundario: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 54,
      paddingHorizontal: 18,
    },
    secundarioTexto: { color: tema.textoPrincipal, fontWeight: '700' },
    deshabilitado: { opacity: 0.5 },
    reintentar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: espaciado.sm },
    reintentarTexto: { color: tema.primario, fontWeight: '700' },
  });
}
