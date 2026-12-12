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
import { Campo } from '@/shared/components/ui/Campo';
import { Halos } from '@/shared/components/ui/Fondo';
import { Segmentado } from '@/shared/components/ui/Segmentado';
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
          <Text style={s.seccion}>Tipo de egreso</Text>
          <Segmentado
            activo={vm.tipo}
            onCambiar={(clave) => vm.setTipo(clave as TipoEgreso)}
            opciones={OPCIONES_TIPO}
          />

          <View style={s.campoBloque}>
            <Campo
              accessibilityLabel="Concepto del egreso"
              error={vm.errores.concepto}
              etiqueta="Concepto"
              maxLength={160}
              onChangeText={vm.setConcepto}
              placeholder="Ej. Compra de mercadería, arriendo, luz"
              value={vm.concepto}
            />
          </View>

          <Text style={s.seccion}>Importe</Text>
          <View
            style={[
              s.inputDinero,
              {
                backgroundColor: tema.superficieElevada,
                borderColor: vm.errores.monto ? tema.error : tema.borde,
              },
            ]}
          >
            <Text style={s.simbolo}>$</Text>
            <TextInput
              accessibilityLabel="Importe del egreso en dólares"
              keyboardType="decimal-pad"
              onChangeText={(valor) => {
                setTextoMonto(valor);
                vm.setMonto(textoACentavos(valor) ?? 0);
              }}
              placeholder="0,00"
              placeholderTextColor={tema.textoPlaceholder}
              style={s.campoDinero}
              value={textoMonto}
            />
          </View>
          {vm.errores.monto ? (
            <Text accessibilityLiveRegion="assertive" style={s.error}>
              {vm.errores.monto}
            </Text>
          ) : null}

          <Text style={s.seccion}>Fecha</Text>
          <Pressable
            accessibilityLabel="Seleccionar fecha del egreso"
            accessibilityRole="button"
            onPress={() => setMostrarFecha(true)}
            style={[s.fechaBoton, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}
          >
            <Text style={s.fechaTexto}>{formatearFechaVisible(vm.fecha)}</Text>
            <Text style={s.fechaCambiar}>Cambiar</Text>
          </Pressable>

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
    seccion: {
      color: tema.textoPrincipal,
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
      marginBottom: 8,
      marginTop: espaciado.lg,
    },
    campoBloque: { marginTop: espaciado.lg },
    inputDinero: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 58,
      paddingHorizontal: 14,
    },
    simbolo: { color: tema.primario, fontSize: 20, fontWeight: '800', marginRight: 8 },
    campoDinero: { color: tema.textoPrincipal, flex: 1, fontSize: 20, fontWeight: '700' },
    fechaBoton: {
      alignItems: 'center',
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 52,
      paddingHorizontal: espaciado.lg,
    },
    fechaTexto: { color: tema.textoPrincipal, fontWeight: '700' },
    fechaCambiar: { color: tema.primario, fontWeight: '700' },
    error: { color: tema.error, fontWeight: '600', marginTop: 8 },
    pie: {
      backgroundColor: tema.fondo,
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      padding: espaciado.lg,
    },
  });
}
