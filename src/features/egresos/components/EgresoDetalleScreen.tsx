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

import { useEgresoDetalleViewModel } from '@/features/egresos/hooks/useEgresoDetalleViewModel';
import type { TipoEgreso } from '@/features/egresos/schemas/egreso.schema';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { Campo } from '@/shared/components/ui/Campo';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { Segmentado } from '@/shared/components/ui/Segmentado';
import { Tarjeta, TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const OPCIONES_TIPO: { clave: TipoEgreso; etiqueta: string }[] = [
  { clave: 'gasto', etiqueta: 'Gasto' },
  { clave: 'inversion', etiqueta: 'Inversión' },
];

const textoDesdeCentavos = (centavos: number): string =>
  (centavos / 100).toFixed(2).replace('.', ',');

// RF-30 / RF-31: detalle, edición online y anulación con motivo obligatorio.
export function EgresoDetalleScreen({ id }: { id: string }) {
  const vm = useEgresoDetalleViewModel(id);
  const { tema, sombra } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);

  const [editando, setEditando] = useState(false);
  const [tipoEdit, setTipoEdit] = useState<TipoEgreso>('gasto');
  const [conceptoEdit, setConceptoEdit] = useState('');
  const [textoMontoEdit, setTextoMontoEdit] = useState('');
  const [montoEdit, setMontoEdit] = useState(0);
  const [fechaEdit, setFechaEdit] = useState('');
  const [mostrarFecha, setMostrarFecha] = useState(false);

  const [modalAnular, setModalAnular] = useState(false);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');

  if (vm.cargando && !vm.egreso) {
    return <CargaPantalla titulo="Cargando egreso" />;
  }

  if (vm.errorCarga || !vm.egreso) {
    return (
      <SafeAreaView style={s.segura}>
        <Halos />
        <View style={s.estadoCentro}>
          <Text style={s.errorTexto}>
            {vm.errorCarga ? 'No pudimos cargar el egreso.' : 'No encontramos este egreso.'}
          </Text>
          <Boton onPress={() => router.back()} titulo="Volver" variante="secundario" />
        </View>
      </SafeAreaView>
    );
  }

  const e = vm.egreso;
  const anulado = e.estado === 'anulado';

  const iniciarEdicion = () => {
    setTipoEdit(e.tipo);
    setConceptoEdit(e.concepto);
    setMontoEdit(e.monto);
    setTextoMontoEdit(textoDesdeCentavos(e.monto));
    setFechaEdit(e.fecha);
    vm.setErrorAccion(null);
    setEditando(true);
  };

  const confirmarEdicion = async () => {
    const ok = await vm.guardarEdicion({
      tipo: tipoEdit,
      concepto: conceptoEdit,
      monto: montoEdit,
      fecha: fechaEdit,
    });
    if (ok) setEditando(false);
  };

  const confirmarAnulacion = async () => {
    const ok = await vm.anular(motivoAnulacion);
    if (ok) {
      setModalAnular(false);
      setMotivoAnulacion('');
    }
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
            Detalle de egreso
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={s.contenido}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TarjetaHero estilo={s.hero}>
            <View style={s.heroCabecera}>
              <Text style={s.heroTipo}>{e.tipo === 'gasto' ? 'Gasto' : 'Inversión'}</Text>
              <View style={s.heroEstadoChip}>
                <Text style={s.heroEstadoTexto}>{anulado ? 'Anulado' : 'Vigente'}</Text>
              </View>
            </View>
            <Text style={s.heroMonto}>{formatearDinero(e.monto)}</Text>
            <Text style={s.heroConcepto}>{e.concepto}</Text>
          </TarjetaHero>

          {!vm.online && !anulado ? (
            <View
              style={[
                s.aviso,
                { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion },
              ]}
            >
              <Text style={[s.avisoTitulo, { color: tema.informacion }]}>Sin conexión</Text>
              <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
                La edición requiere conexión a internet. Puedes anular este egreso sin conexión.
              </Text>
            </View>
          ) : null}

          {anulado ? (
            <View style={[s.aviso, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}>
              <Text style={[s.avisoTitulo, { color: tema.error }]}>Egreso anulado</Text>
              <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
                Motivo: {e.motivoAnulacion ?? 'Sin motivo registrado'}
              </Text>
            </View>
          ) : null}

          {editando ? (
            <Tarjeta estilo={s.tarjetaForm}>
              <Text style={s.seccion}>Tipo</Text>
              <Segmentado
                activo={tipoEdit}
                onCambiar={(clave) => setTipoEdit(clave as TipoEgreso)}
                opciones={OPCIONES_TIPO}
              />

              <View style={s.espacioCampo}>
                <Campo
                  etiqueta="Concepto"
                  maxLength={160}
                  onChangeText={setConceptoEdit}
                  value={conceptoEdit}
                />
              </View>

              <Text style={s.seccion}>Importe</Text>
              <View
                style={[
                  s.inputDinero,
                  { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
                ]}
              >
                <Text style={s.simbolo}>$</Text>
                <TextInput
                  accessibilityLabel="Importe editado"
                  keyboardType="decimal-pad"
                  onChangeText={(valor) => {
                    setTextoMontoEdit(valor);
                    setMontoEdit(textoACentavos(valor) ?? 0);
                  }}
                  style={s.campoDinero}
                  value={textoMontoEdit}
                />
              </View>

              <Text style={s.seccion}>Fecha</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMostrarFecha(true)}
                style={[
                  s.fechaBoton,
                  { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
                ]}
              >
                <Text style={s.fechaTexto}>{formatearFechaVisible(fechaEdit)}</Text>
                <Text style={s.fechaCambiar}>Cambiar</Text>
              </Pressable>

              {mostrarFecha ? (
                <DateTimePicker
                  mode="date"
                  onChange={(_, seleccionada) => {
                    setMostrarFecha(Platform.OS === 'ios');
                    if (seleccionada) setFechaEdit(format(seleccionada, 'yyyy-MM-dd'));
                  }}
                  value={parseISO(fechaEdit)}
                />
              ) : null}

              {vm.errorAccion ? <Text style={s.errorTexto}>{vm.errorAccion}</Text> : null}

              <View style={s.filaAcciones}>
                <Boton
                  deshabilitado={vm.guardando}
                  estilo={s.flex}
                  onPress={() => setEditando(false)}
                  titulo="Cancelar"
                  variante="secundario"
                />
                <Boton
                  cargando={vm.guardando}
                  estilo={s.flex}
                  onPress={() => void confirmarEdicion()}
                  titulo="Guardar"
                />
              </View>
            </Tarjeta>
          ) : (
            <Tarjeta estilo={[s.tarjetaInfo, sombra.suave]}>
              <View style={s.datoFila}>
                <Text style={s.datoEtiqueta}>Fecha</Text>
                <Text style={s.datoValor}>{formatearFechaVisible(e.fecha)}</Text>
              </View>
              <View style={s.datoFila}>
                <Text style={s.datoEtiqueta}>Estado de sincronización</Text>
                <Text style={s.datoValor}>
                  {e.estadoSync === 'error'
                    ? 'Error'
                    : e.estadoSync === 'pendiente'
                      ? 'Pendiente'
                      : 'Sincronizado'}
                </Text>
              </View>
            </Tarjeta>
          )}
        </ScrollView>

        {!anulado && !editando ? (
          <View style={s.pie}>
            <View style={[s.filaAcciones, s.filaAccionesPie]}>
              <Boton
                deshabilitado={!vm.online}
                estilo={s.flex}
                onPress={iniciarEdicion}
                titulo="Editar"
                variante="secundario"
              />
              <Boton
                estilo={s.flex}
                onPress={() => {
                  vm.setErrorAccion(null);
                  setModalAnular(true);
                }}
                titulo="Anular"
                variante="peligro"
              />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <HojaInferior
        onCerrar={() => setModalAnular(false)}
        titulo="Anular egreso"
        visible={modalAnular}
      >
        <Text style={s.modalDescripcion}>
          El registro se conservará como anulado y dejará de sumar en tus totales.
        </Text>
        <Campo
          accessibilityLabel="Motivo de anulación"
          error={vm.errorAccion ?? undefined}
          etiqueta="Motivo obligatorio"
          maxLength={500}
          multiline
          onChangeText={setMotivoAnulacion}
          placeholder="Ej. Registro duplicado o monto incorrecto"
          value={motivoAnulacion}
        />
        <View style={s.modalAcciones}>
          <Boton
            cargando={vm.guardando}
            onPress={() => void confirmarAnulacion()}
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
    flex: { flex: 1 },
    estadoCentro: { alignItems: 'center', flex: 1, gap: espaciado.md, justifyContent: 'center', padding: espaciado.xl },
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
    contenido: { gap: espaciado.md, padding: espaciado.xl, paddingTop: espaciado.sm },
    hero: { padding: espaciado.lg },
    heroCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    heroTipo: { color: tema.heroTextoSuave, ...tipografia.etiqueta, fontWeight: '700', textTransform: 'uppercase' },
    heroEstadoChip: {
      backgroundColor: 'rgba(255, 255, 255, 0.22)',
      borderColor: 'rgba(255, 255, 255, 0.3)',
      borderRadius: radios.pill,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    heroEstadoTexto: { color: tema.heroTexto, fontSize: 12, fontWeight: '700' },
    heroMonto: { color: tema.heroTexto, ...tipografia.display, fontWeight: '800', marginTop: 8 },
    heroConcepto: { color: tema.heroTextoSuave, ...tipografia.cuerpoGrande, marginTop: 4 },
    aviso: { borderLeftWidth: 4, borderRadius: radios.md, padding: espaciado.md },
    avisoTitulo: { fontWeight: '700' },
    avisoTexto: { marginTop: 4 },
    tarjetaForm: { gap: espaciado.sm },
    espacioCampo: { marginTop: espaciado.sm },
    seccion: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '800', marginTop: espaciado.sm },
    inputDinero: { alignItems: 'center', borderRadius: radios.lg, borderWidth: 1, flexDirection: 'row', minHeight: 54, paddingHorizontal: 14 },
    simbolo: { color: tema.primario, fontSize: 18, fontWeight: '800', marginRight: 8 },
    campoDinero: { color: tema.textoPrincipal, flex: 1, fontSize: 18, fontWeight: '700' },
    fechaBoton: { alignItems: 'center', borderRadius: radios.lg, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 50, paddingHorizontal: espaciado.lg },
    fechaTexto: { color: tema.textoPrincipal, fontWeight: '700' },
    fechaCambiar: { color: tema.primario, fontWeight: '700' },
    tarjetaInfo: { paddingVertical: espaciado.md },
    datoFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, justifyContent: 'space-between', paddingVertical: 5 },
    datoEtiqueta: { color: tema.textoSecundario, flexShrink: 1, ...tipografia.cuerpo },
    datoValor: { color: tema.textoPrincipal, flexShrink: 1, fontWeight: '700', textAlign: 'right' },
    filaAcciones: { flexDirection: 'row', gap: espaciado.sm, marginTop: espaciado.md },
    filaAccionesPie: { marginTop: 0 },
    pie: {
      backgroundColor: tema.fondo,
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      paddingHorizontal: espaciado.xl,
      paddingBottom: espaciado.md,
      paddingTop: espaciado.sm,
    },
    errorTexto: { color: tema.error, fontWeight: '600', marginTop: 4 },
    modalDescripcion: { color: tema.textoSecundario, marginBottom: espaciado.md },
    modalAcciones: { marginTop: espaciado.md },
  });
}
