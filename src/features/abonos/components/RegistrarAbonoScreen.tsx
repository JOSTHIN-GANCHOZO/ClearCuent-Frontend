import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useRegistrarAbonoViewModel } from '@/features/abonos/hooks/useRegistrarAbonoViewModel';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { colores } from '@/shared/theme/colores';

const textoDesdeCentavos = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

export function RegistrarAbonoScreen({ ventaId }: { ventaId: string }) {
  const vm = useRegistrarAbonoViewModel(ventaId);
  const [texto, setTexto] = useState('');
  const [confirmando, setConfirmando] = useState(false);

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
          <View style={s.estadoVacio}>
            <ActivityIndicator color={colores.primario} />
            <Text style={s.cargando}>Cargando crédito…</Text>
          </View>
        )}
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
      <ScrollView
        contentContainerStyle={s.contenido}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.cabecera}>
          <Pressable accessibilityLabel="Volver al detalle del crédito" onPress={() => router.back()} style={s.toque}>
            <Text style={s.enlace}>‹ Detalle</Text>
          </Pressable>
          <View style={s.tituloGrupo}>
            <View style={s.riel} />
            <View style={s.tituloTexto}>
              <Text accessibilityRole="header" style={s.titulo}>
                Registrar abono
              </Text>
              <Text style={s.subtitulo}>{c.clienteNombre}</Text>
            </View>
          </View>
        </View>

        <View style={s.hero}>
          <Text style={s.heroEtiqueta}>Saldo pendiente</Text>
          <Text style={s.heroMonto}>{formatearDinero(c.saldo)}</Text>
          <View style={s.heroFila}>
            <Text style={s.heroMeta}>Pagado {formatearDinero(c.pagado)}</Text>
            <Text style={s.heroMeta}>Total {formatearDinero(c.total)}</Text>
          </View>
          <View style={s.heroProgreso}>
            <View style={[s.heroBarra, { width: `${porcentaje}%` }]} />
          </View>
        </View>

        <Text style={s.seccion}>Monto del abono</Text>
        <View style={[s.inputDinero, confirmando && s.inputBloqueado]}>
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
            placeholderTextColor={colores.textoApagado}
            style={s.campo}
            value={texto}
          />
        </View>
        <View style={s.chips}>
          <Pressable
            accessibilityRole="button"
            onPress={usarSaldoTotal}
            style={({ pressed }) => [s.chip, pressed && s.chipPresionado]}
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
                style={[s.opcion, activo && s.opcionActiva]}
              >
                <Text style={[s.opcionTitulo, activo && s.opcionTituloActiva]}>
                  {metodo === 'efectivo' ? 'Efectivo' : 'Transferencia'}
                </Text>
                <Text style={[s.opcionMeta, activo && s.opcionMetaActiva]}>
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
              placeholderTextColor={colores.textoApagado}
              style={s.input}
              value={vm.referencia}
            />
          </>
        ) : null}

        <Text style={s.seccion}>Fecha</Text>
        <View style={s.lecturaFila}>
          <Text style={s.lecturaTexto}>{vm.fecha}</Text>
          <Text style={s.lecturaEtiqueta}>hoy</Text>
        </View>

        <View style={s.nota}>
          <Text style={s.notaTexto}>
            El abono se aplica primero a la cuota más antigua. Si sobra, pasa a las siguientes.
          </Text>
        </View>

        {confirmando ? (
          <View style={s.confirmacion}>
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
              style={s.secundario}
            >
              <Text style={s.secundarioTexto}>Editar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={vm.guardando}
              onPress={() => void alConfirmar()}
              style={[s.principal, s.principalCrece, vm.guardando && s.deshabilitado]}
            >
              <Text style={s.principalTexto}>{vm.guardando ? 'Guardando…' : 'Confirmar abono'}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!vm.valido}
            onPress={() => setConfirmando(true)}
            style={[s.principal, !vm.valido && s.deshabilitado]}
          >
            <Text style={s.principalTexto}>Revisar abono</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  cargando: { color: colores.textoSecundario },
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
  hero: {
    backgroundColor: colores.verdeProfundo,
    borderRadius: 18,
    padding: 18,
  },
  heroEtiqueta: { color: colores.mentaClaro, fontSize: 13, fontWeight: '700' },
  heroMonto: { color: colores.superficie, fontSize: 34, fontWeight: '800', marginTop: 4 },
  heroFila: { flexDirection: 'row', gap: 16, justifyContent: 'space-between', marginTop: 12 },
  heroMeta: { color: colores.mentaClaro, fontSize: 13, fontWeight: '600' },
  heroProgreso: {
    backgroundColor: colores.esmeralda,
    borderRadius: 999,
    height: 8,
    marginTop: 12,
    overflow: 'hidden',
  },
  heroBarra: { backgroundColor: colores.menta, borderRadius: 999, height: 8 },
  seccion: {
    color: colores.verdeProfundo,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
    marginTop: 20,
  },
  inputDinero: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 14,
  },
  inputBloqueado: { backgroundColor: colores.superficieSecundaria },
  simbolo: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '800', marginRight: 8 },
  campo: { color: colores.textoPrincipal, flex: 1, fontSize: 20, fontWeight: '700' },
  chips: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  chip: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.mentaClaro,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 36,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipPresionado: { opacity: 0.7 },
  chipTexto: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  meta: { color: colores.textoSecundario, fontSize: 13 },
  fila: { flexDirection: 'row', gap: 10 },
  opcion: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    gap: 3,
    justifyContent: 'center',
    minHeight: 64,
    paddingHorizontal: 14,
  },
  opcionActiva: { backgroundColor: colores.fondoSuave, borderColor: colores.primario, borderWidth: 2 },
  opcionTitulo: { color: colores.textoPrincipal, fontWeight: '800' },
  opcionTituloActiva: { color: colores.primario },
  opcionMeta: { color: colores.textoSecundario, fontSize: 12 },
  opcionMetaActiva: { color: colores.primario },
  input: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    color: colores.textoPrincipal,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  lecturaFila: {
    alignItems: 'center',
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  lecturaTexto: { color: colores.textoPrincipal, fontWeight: '700' },
  lecturaEtiqueta: { color: colores.textoSecundario, fontSize: 13 },
  nota: {
    backgroundColor: colores.superficieSecundaria,
    borderLeftColor: colores.informacion,
    borderLeftWidth: 4,
    borderRadius: 12,
    marginTop: 18,
    padding: 12,
  },
  notaTexto: { color: colores.textoSecundario, fontSize: 13 },
  confirmacion: {
    backgroundColor: colores.superficie,
    borderColor: colores.primario,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 20,
    padding: 16,
  },
  confirmarTitulo: { color: colores.verdeProfundo, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  confirmarFila: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  confirmarEtiqueta: { color: colores.textoSecundario, fontSize: 13 },
  confirmarValor: { color: colores.textoPrincipal, fontWeight: '800', textTransform: 'capitalize' },
  error: { color: colores.error, fontWeight: '600', marginTop: 10 },
  pie: {
    backgroundColor: colores.fondo,
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    padding: 16,
  },
  pieFila: { flexDirection: 'row', gap: 10 },
  principal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 18,
  },
  principalCrece: { flex: 1 },
  principalTexto: { color: colores.superficie, fontWeight: '800' },
  secundario: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 18,
  },
  secundarioTexto: { color: colores.textoPrincipal, fontWeight: '700' },
  deshabilitado: { opacity: 0.5 },
  reintentar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8 },
  reintentarTexto: { color: colores.primario, fontWeight: '700' },
});
