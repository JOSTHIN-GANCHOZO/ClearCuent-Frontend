import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNuevoEgresoViewModel } from '@/features/egresos/hooks/useNuevoEgresoViewModel';
import type { TipoEgreso } from '@/features/egresos/schemas/egreso.schema';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { Halos } from '@/shared/components/ui/Fondo';
import { textoACentavos } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const OPCIONES_TIPO: { clave: TipoEgreso; etiqueta: string }[] = [
  { clave: 'gasto', etiqueta: 'Gasto' },
  { clave: 'inversion', etiqueta: 'Inversión' },
];

// RF-28 CA1-CA4: formulario para registrar gasto o inversión offline-first.
export function NuevoEgresoScreen() {
  const vm = useNuevoEgresoViewModel();
  const { tema } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [textoMonto, setTextoMonto] = useState('');
  const [mostrarFecha, setMostrarFecha] = useState(false);

  const alGuardar = async () => {
    const ok = await vm.guardar();
    if (ok) router.back();
  };

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={s.flex}
      >
        <View style={s.cabecera}>
          <Pressable
            accessibilityLabel="Volver a egresos"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [s.volver, pressed && s.volverPresionado]}
          >
            <View style={s.volverIcono}>
              <IconoLinea color={tema.primario} nombre="chevron" size={17} />
            </View>
            <Text style={s.volverTexto}>Egresos</Text>
          </Pressable>
          <Text accessibilityRole="header" style={s.titulo}>
            Nuevo egreso
          </Text>
          <Text style={s.subtitulo}>
            {vm.online
              ? 'Se guarda en el dispositivo y se sincroniza.'
              : 'Sin conexión · se guardará para sincronizar.'}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={s.contenido}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.grupo}>
            <Text style={s.etiqueta}>Tipo de egreso</Text>
            <View style={s.chipsFila}>
              {OPCIONES_TIPO.map(({ clave, etiqueta }) => {
                const activo = vm.tipo === clave;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: activo }}
                    key={clave}
                    onPress={() => vm.setTipo(clave)}
                    style={({ pressed }) => [
                      s.chip,
                      {
                        backgroundColor: activo ? tema.primario : tema.vidrio,
                        borderColor: activo ? 'transparent' : tema.vidrioBorde,
                      },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={[s.chipTexto, { color: activo ? '#FFFFFF' : tema.textoPrincipal }]}
                    >
                      {etiqueta}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={s.grupo}>
            <Text style={s.etiqueta}>Concepto</Text>
            <View
              style={[
                s.entradaContenedor,
                {
                  backgroundColor: tema.superficieElevada,
                  borderColor: vm.errores.concepto ? tema.error : tema.borde,
                },
              ]}
            >
              <View style={s.iconoCaja}>
                <IconoLinea
                  color={vm.errores.concepto ? tema.error : tema.primario}
                  nombre="nota"
                  size={18}
                />
              </View>
              <TextInput
                accessibilityLabel="Concepto del egreso"
                maxLength={160}
                onBlur={() => vm.marcarTocado('concepto')}
                onChangeText={vm.setConcepto}
                placeholder="Ej. Compra de mercadería, arriendo, luz"
                placeholderTextColor={tema.textoPlaceholder}
                style={s.entradaTexto}
                value={vm.concepto}
              />
            </View>
            {vm.errores.concepto ? (
              <Text accessibilityLiveRegion="assertive" style={s.error}>
                {vm.errores.concepto}
              </Text>
            ) : null}
          </View>

          <View style={s.grupo}>
            <Text style={s.etiqueta}>Importe</Text>
            <View
              style={[
                s.entradaContenedor,
                {
                  backgroundColor: tema.superficieElevada,
                  borderColor: vm.errores.monto ? tema.error : tema.borde,
                },
              ]}
            >
              <View style={s.iconoCaja}>
                <Text style={[s.simbolo, { color: vm.errores.monto ? tema.error : tema.primario }]}>
                  $
                </Text>
              </View>
              <TextInput
                accessibilityLabel="Importe del egreso en dólares"
                keyboardType="decimal-pad"
                onBlur={() => vm.marcarTocado('monto')}
                onChangeText={(valor) => {
                  setTextoMonto(valor);
                  vm.setMonto(textoACentavos(valor) ?? 0);
                }}
                placeholder="0,00"
                placeholderTextColor={tema.textoPlaceholder}
                style={[s.entradaTexto, s.campoDinero]}
                value={textoMonto}
              />
            </View>
            {vm.errores.monto ? (
              <Text accessibilityLiveRegion="assertive" style={s.error}>
                {vm.errores.monto}
              </Text>
            ) : null}
          </View>

          <View style={s.grupo}>
            <Text style={s.etiqueta}>Fecha</Text>
            <Pressable
              accessibilityLabel="Seleccionar fecha del egreso"
              accessibilityRole="button"
              onPress={() => setMostrarFecha(true)}
              style={[s.fechaBoton, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}
            >
              <View style={s.fechaIzquierda}>
                <View style={s.iconoCaja}>
                  <IconoLinea color={tema.primario} nombre="calendario" size={18} />
                </View>
                <Text style={s.fechaTexto}>{formatearFechaVisible(vm.fecha)}</Text>
              </View>
              <Text style={s.fechaCambiar}>Cambiar</Text>
            </Pressable>
          </View>

          {mostrarFecha ? (
            <DateTimePicker
              mode="date"
              onChange={(_, fechaSeleccionada) => {
                setMostrarFecha(Platform.OS === 'ios');
                if (fechaSeleccionada) {
                  vm.setFecha(format(fechaSeleccionada, 'yyyy-MM-dd'));
                }
              }}
              value={parseISO(vm.fecha)}
            />
          ) : null}

          {vm.errorGuardar ? (
            <Text accessibilityLiveRegion="assertive" style={s.error}>
              No pudimos guardar el egreso. Inténtalo de nuevo.
            </Text>
          ) : null}
        </ScrollView>

        <View style={s.pie}>
          <Boton
            cargando={vm.guardando}
            onPress={() => void alGuardar()}
            titulo={vm.tipo === 'gasto' ? 'Registrar gasto' : 'Registrar inversión'}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    flex: { flex: 1 },
    cabecera: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm, paddingBottom: espaciado.sm },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 4,
      marginBottom: espaciado.sm,
      minHeight: 44,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.72 },
    volverIcono: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '700' },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 4 },
    contenido: { padding: espaciado.xl, paddingTop: espaciado.md },
    grupo: { marginBottom: espaciado.lg },
    chipsFila: { flexDirection: 'row', gap: espaciado.sm },
    chip: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 38,
      minWidth: 0,
      paddingHorizontal: 14,
    },
    chipTexto: { ...tipografia.cuerpo, fontSize: 12, fontWeight: '700' },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 14,
      fontWeight: '700',
      marginBottom: 7,
    },
    entradaContenedor: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 54,
      paddingLeft: 8,
    },
    iconoCaja: {
      alignItems: 'center',
      borderRadius: 10,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    entradaTexto: {
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 16,
      minHeight: 52,
      paddingHorizontal: 10,
    },
    simbolo: { fontSize: 17, fontWeight: '800' },
    campoDinero: { fontWeight: '700' },
    fechaBoton: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 54,
      paddingLeft: 8,
      paddingRight: espaciado.lg,
    },
    fechaIzquierda: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    fechaTexto: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '600' },
    fechaCambiar: { color: tema.primario, fontSize: 14, fontWeight: '700' },
    error: { color: tema.error, ...tipografia.cuerpo, marginTop: 6 },
    pie: {
      backgroundColor: tema.fondo,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      padding: espaciado.lg,
    },
  });
}
