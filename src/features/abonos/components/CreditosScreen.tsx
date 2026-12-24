import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useListaCreditosViewModel } from '@/features/abonos/hooks/useAbonosViewModel';
import { EstadoVacio, ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { formatearDinero } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

export function CreditosScreen() {
  const vm = useListaCreditosViewModel();
  const { tema } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <View style={s.cabecera}>
        <Pressable accessibilityLabel="Volver a ventas" onPress={() => router.back()} style={s.toque}>
          <Text style={s.enlace}>‹ Ventas</Text>
        </Pressable>
        <Text accessibilityRole="header" style={s.titulo}>
          Créditos y abonos
        </Text>
        <Text style={s.subtitulo}>Consulta saldos, cuotas y registra pagos.</Text>
      </View>
      <ScrollView
        contentContainerStyle={s.contenido}
        refreshControl={
          <RefreshControl
            onRefresh={() => void vm.cargar()}
            refreshing={vm.cargando}
            tintColor={tema.primario}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {vm.error ? (
          <Text accessibilityLiveRegion="assertive" style={s.error}>
            No pudimos cargar tus créditos.
          </Text>
        ) : null}
        {vm.cargando && vm.creditos.length === 0 ? (
          <ListaTarjetasEsqueleto cantidad={4} />
        ) : null}
        {!vm.cargando && !vm.error && vm.creditos.length === 0 ? (
          <EstadoVacio
            descripcion="Las ventas a crédito aparecerán aquí con su saldo."
            icono="abono"
            titulo="Aún no hay ventas a crédito."
          />
        ) : null}
        {vm.creditos.map((c) => (
          <Pressable
            accessibilityLabel={`${c.clienteNombre}, saldo ${formatearDinero(c.saldo)}, ${c.estado}`}
            accessibilityRole="button"
            key={c.id}
            onPress={() => empujarRutaUnica(router, `/abonos/${c.id}` as never)}
            style={({ pressed }) => [s.tarjeta, pressed && { backgroundColor: tema.superficieSecundaria }]}
          >
            <View style={s.fila}>
              <Text style={s.nombre}>{c.clienteNombre}</Text>
              <Text style={s.estado}>{c.estado}</Text>
            </View>
            <Text style={s.saldo}>{formatearDinero(c.saldo)}</Text>
            <Text style={s.meta}>
              {c.cuotas.filter((q) => q.estado !== 'pagada').length} cuotas pendientes · {c.estadoSync}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    cabecera: { padding: espaciado.xl, paddingBottom: espaciado.sm },
    toque: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
    enlace: { color: tema.primario, fontWeight: '700' },
    titulo: { color: tema.textoPrincipal, ...tipografia.tituloGrande, fontWeight: '800', letterSpacing: -0.6 },
    subtitulo: { color: tema.textoSecundario, marginTop: 5 },
    contenido: { padding: espaciado.xl, paddingTop: 10 },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: 17,
    },
    fila: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
    nombre: { color: tema.textoPrincipal, flex: 1, fontSize: 17, fontWeight: '800' },
    estado: { color: tema.primario, fontWeight: '700', textTransform: 'capitalize' },
    saldo: { color: tema.textoPrincipal, fontSize: 25, fontWeight: '800', marginTop: 14 },
    meta: { color: tema.textoSecundario, marginTop: 5 },
    error: { color: tema.error },
  });
}
