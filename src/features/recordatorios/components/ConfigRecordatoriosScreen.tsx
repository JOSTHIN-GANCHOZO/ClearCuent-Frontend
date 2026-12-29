import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useIdentidadPanel } from '@/features/panel/hooks/useIdentidadPanel';
import { useConfigRecordatoriosViewModel } from '@/features/recordatorios/hooks/useConfigRecordatoriosViewModel';
import {
  previsualizarPlantillaRecordatorio,
  TONOS_RECORDATORIO,
} from '@/features/recordatorios/tonosRecordatorio';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Boton } from '@/shared/components/ui/Boton';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { Tarjeta } from '@/shared/components/ui/Tarjeta';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

function renderizarVistaPrevia(texto: string, estiloNegrita: object) {
  const partes = texto.split(/(\*[^*\n]+\*)/g);
  return partes.map((parte, indice) => {
    if (parte.length >= 3 && parte.startsWith('*') && parte.endsWith('*')) {
      return (
        <Text key={indice} style={estiloNegrita}>
          {parte.slice(1, -1)}
        </Text>
      );
    }
    return <Fragment key={indice}>{parte}</Fragment>;
  });
}

function Stepper({
  etiqueta,
  valor,
  min,
  max,
  unidad,
  deshabilitado,
  onCambiar,
  s,
}: {
  etiqueta: string;
  valor: number;
  min: number;
  max: number;
  unidad: string;
  deshabilitado: boolean;
  onCambiar: (nuevo: number) => void;
  s: ReturnType<typeof crearEstilos>;
}) {
  const { movimientoReducido } = useTema();
  return (
    <View style={s.filaStepper}>
      <View style={s.stepperTexto}>
        <Text style={s.stepperEtiqueta}>{etiqueta}</Text>
        <Text style={s.stepperValor}>
          {valor} {unidad}
        </Text>
      </View>
      <View style={s.stepperControles}>
        <Pressable
          accessibilityLabel={`Disminuir ${etiqueta}`}
          accessibilityRole="button"
          disabled={deshabilitado || valor <= min}
          onPress={() => onCambiar(Math.max(min, valor - 1))}
          style={({ pressed }) => [
            s.stepperBoton,
            (deshabilitado || valor <= min) && s.deshabilitado,
            pressed && !movimientoReducido && { transform: [{ scale: 0.96 }] },
          ]}
        >
          <Text style={s.stepperSimbolo}>−</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Aumentar ${etiqueta}`}
          accessibilityRole="button"
          disabled={deshabilitado || valor >= max}
          onPress={() => onCambiar(Math.min(max, valor + 1))}
          style={({ pressed }) => [
            s.stepperBoton,
            (deshabilitado || valor >= max) && s.deshabilitado,
            pressed && !movimientoReducido && { transform: [{ scale: 0.96 }] },
          ]}
        >
          <Text style={s.stepperSimbolo}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const horaADate = (hhmm: string): Date => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 9, m ?? 0, 0, 0);
  return d;
};

// RF-40 CA1-CA4: configuración de recordatorios en Ajustes → Recordatorios.
export function ConfigRecordatoriosScreen() {
  const vm = useConfigRecordatoriosViewModel();
  const identidad = useIdentidadPanel();
  const { tema, sombra, movimientoReducido } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [mostrarHora, setMostrarHora] = useState(false);
  const [opacidadPrevia] = useState(() => new Animated.Value(1));
  const animPreviaRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    animPreviaRef.current?.stop();
    if (movimientoReducido) {
      opacidadPrevia.setValue(1);
      return;
    }
    opacidadPrevia.setValue(0.6);
    const anim = Animated.timing(opacidadPrevia, {
      toValue: 1,
      duration: 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animPreviaRef.current = anim;
    anim.start();
    return () => anim.stop();
  }, [movimientoReducido, opacidadPrevia, vm.plantillaMensaje]);

  if (vm.cargando) {
    return <CargaPantalla titulo="Cargando recordatorios" />;
  }

  return (
    <SafeAreaView style={s.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={s.flex}
      >
        <View style={s.cabecera}>
          <Pressable
            accessibilityLabel="Volver a perfil"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [s.volver, pressed && s.volverPresionado]}
          >
            <View style={s.volverIcono}>
              <IconoLinea color={tema.primario} nombre="chevron" size={17} />
            </View>
            <Text style={s.volverTexto}>Perfil</Text>
          </Pressable>
          <Text accessibilityRole="header" style={s.titulo}>
            Recordatorios
          </Text>
          <Text style={s.subtitulo}>Configura cuándo y cómo se envían los avisos de cobro.</Text>
        </View>

        <ScrollView
          contentContainerStyle={s.contenido}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {!vm.online ? (
            <View
              style={[
                s.aviso,
                { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion },
              ]}
            >
              <Text style={[s.avisoTitulo, { color: tema.informacion }]}>Sin conexión</Text>
              <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
                Necesitas internet para modificar la configuración de recordatorios.
              </Text>
            </View>
          ) : null}

          {vm.guardadoOk ? (
            <View
              accessibilityLiveRegion="polite"
              style={[s.aviso, { backgroundColor: tema.exitoFondo, borderLeftColor: tema.exito }]}
            >
              <Text style={[s.avisoTitulo, { color: tema.exito }]}>Configuración guardada</Text>
            </View>
          ) : null}

          {vm.error ? (
            <View
              accessibilityLiveRegion="assertive"
              style={[s.aviso, { backgroundColor: tema.errorFondo, borderLeftColor: tema.error }]}
            >
              <Text style={[s.avisoTitulo, { color: tema.error }]}>{vm.error}</Text>
            </View>
          ) : null}

          <Tarjeta estilo={s.tarjeta}>
            <Stepper
              deshabilitado={!vm.online}
              etiqueta="Días de anticipación"
              max={7}
              min={1}
              onCambiar={vm.setDiasAntes}
              s={s}
              unidad={vm.diasAntes === 1 ? 'día' : 'días'}
              valor={vm.diasAntes}
            />

            <View style={s.divisor} />

            <View style={s.filaSwitch}>
              <View style={s.stepperTexto}>
                <Text style={s.stepperEtiqueta}>Aviso el día del vencimiento</Text>
                <Text style={s.meta}>Notificar también el mismo día que vence la cuota.</Text>
              </View>
              <Switch
                accessibilityLabel="Aviso el día del vencimiento"
                disabled={!vm.online}
                onValueChange={vm.setAvisoDiaVencimiento}
                thumbColor={tema.superficie}
                trackColor={{ false: tema.borde, true: tema.primario }}
                value={vm.avisoDiaVencimiento}
              />
            </View>

            <View style={s.divisor} />

            <Stepper
              deshabilitado={!vm.online}
              etiqueta="Frecuencia en mora"
              max={7}
              min={1}
              onCambiar={vm.setFrecuenciaMora}
              s={s}
              unidad={vm.frecuenciaMora === 1 ? 'día' : 'días'}
              valor={vm.frecuenciaMora}
            />

            <View style={s.divisor} />

            <Stepper
              deshabilitado={!vm.online}
              etiqueta="Máximo de avisos por cuota"
              max={10}
              min={1}
              onCambiar={vm.setMaxRecordatorios}
              s={s}
              unidad={vm.maxRecordatorios === 1 ? 'aviso' : 'avisos'}
              valor={vm.maxRecordatorios}
            />

            <View style={s.divisor} />

            <View style={s.filaSwitch}>
              <View style={s.stepperTexto}>
                <Text style={s.stepperEtiqueta}>Hora de envío</Text>
                <Text style={s.meta}>Horario permitido: {'08:00\u00A0a\u00A020:00'}</Text>
              </View>
              <Pressable
                accessibilityLabel="Seleccionar hora de envío"
                accessibilityRole="button"
                disabled={!vm.online}
                onPress={() => setMostrarHora(true)}
                style={[s.horaBoton, !vm.online && s.deshabilitado]}
              >
                <Text style={s.horaTexto}>{vm.horaEnvio}</Text>
              </Pressable>
            </View>

            {mostrarHora ? (
              <DateTimePicker
                is24Hour
                mode="time"
                onChange={(_, fecha) => {
                  setMostrarHora(Platform.OS === 'ios');
                  if (fecha) {
                    const hh = String(fecha.getHours()).padStart(2, '0');
                    const mm = String(fecha.getMinutes()).padStart(2, '0');
                    vm.setHoraEnvio(`${hh}:${mm}`);
                  }
                }}
                value={horaADate(vm.horaEnvio)}
              />
            ) : null}
          </Tarjeta>

          <Tarjeta estilo={s.tarjeta}>
            <View>
              <Text style={s.stepperEtiqueta}>Estilo del mensaje (WhatsApp)</Text>
              <Text style={s.meta}>
                Elige el tono; ClearCuent completa negocio, cliente, monto, fecha y cuentas automáticamente.
              </Text>
            </View>

            <View style={s.listaTonos}>
              {TONOS_RECORDATORIO.map((tono) => {
                const activo = vm.plantillaMensaje.trim() === tono.plantilla.trim();
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: activo, disabled: !vm.online }}
                    disabled={!vm.online}
                    key={tono.clave}
                    onPress={() => vm.setPlantillaMensaje(tono.plantilla)}
                    style={[
                      s.tonoOpcion,
                      activo && s.tonoOpcionActiva,
                      !vm.online && s.deshabilitado,
                    ]}
                  >
                    <View style={s.tonoTexto}>
                      <Text style={s.tonoTitulo}>{tono.titulo}</Text>
                      <Text style={s.tonoDescripcion}>{tono.descripcion}</Text>
                    </View>
                    <View style={[s.tonoRadio, activo && s.tonoRadioActivo]}>
                      {activo ? <IconoLinea color="#FFFFFF" nombre="check" size={12} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Animated.View style={[s.vistaPreviaCaja, { opacity: opacidadPrevia }]}>
              <Text style={s.vistaPreviaEtiqueta}>Vista previa del mensaje</Text>
              <Text style={s.vistaPreviaTexto}>
                {renderizarVistaPrevia(
                  previsualizarPlantillaRecordatorio(
                    vm.plantillaMensaje,
                    identidad?.negocio?.trim() || identidad?.nombre?.trim() || 'Mi Negocio',
                  ),
                  s.vistaPreviaNegrita,
                )}
              </Text>
            </Animated.View>
          </Tarjeta>
        </ScrollView>

        <View style={[s.pie, sombra.suave]}>
          <Boton
            cargando={vm.guardando}
            deshabilitado={!vm.online}
            onPress={() => void vm.guardar()}
            titulo="Guardar configuración"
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
    contenido: { gap: espaciado.lg, padding: espaciado.xl, paddingBottom: espaciado.xxl, paddingTop: espaciado.md },
    aviso: { borderLeftWidth: 4, borderRadius: radios.md, padding: espaciado.md },
    avisoTitulo: { fontWeight: '700' },
    avisoTexto: { marginTop: 4 },
    tarjeta: { gap: espaciado.md },
    filaStepper: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, justifyContent: 'space-between', minHeight: 44 },
    stepperTexto: { flex: 1 },
    stepperEtiqueta: { color: tema.textoPrincipal, fontWeight: '700', ...tipografia.cuerpoGrande },
    stepperValor: { color: tema.primario, fontWeight: '800', marginTop: 2 },
    stepperControles: { flexDirection: 'row', gap: espaciado.sm, justifyContent: 'flex-end', width: 88 },
    stepperBoton: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    stepperSimbolo: { color: tema.textoPrincipal, fontSize: 18, fontWeight: '800' },
    divisor: { backgroundColor: tema.bordeSuave, height: 1 },
    filaSwitch: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md, justifyContent: 'space-between', minHeight: 44 },
    meta: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    horaBoton: {
      backgroundColor: tema.superficieTerciaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    horaTexto: { color: tema.primario, fontWeight: '800', fontSize: 16 },
    listaTonos: { gap: espaciado.sm },
    tonoOpcion: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: espaciado.md,
      justifyContent: 'space-between',
      padding: espaciado.md,
    },
    tonoOpcionActiva: {
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
    },
    tonoTexto: { flex: 1 },
    tonoTitulo: { color: tema.textoPrincipal, fontWeight: '800', ...tipografia.cuerpoGrande },
    tonoDescripcion: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    tonoRadio: {
      alignItems: 'center',
      borderColor: tema.textoSecundario,
      borderRadius: radios.pill,
      borderWidth: 1.5,
      height: 22,
      justifyContent: 'center',
      width: 22,
    },
    tonoRadioActivo: {
      backgroundColor: tema.primario,
      borderColor: tema.primario,
    },
    vistaPreviaCaja: {
      backgroundColor: tema.superficieTerciaria,
      borderColor: tema.bordeSuave,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 6,
      padding: espaciado.md,
    },
    vistaPreviaEtiqueta: {
      color: tema.primario,
      fontSize: 12,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    vistaPreviaTexto: {
      color: tema.textoPrincipal,
      ...tipografia.cuerpo,
      lineHeight: 20,
    },
    vistaPreviaNegrita: {
      color: tema.textoPrincipal,
      fontWeight: '800',
    },
    deshabilitado: { opacity: 0.45 },
    pie: { backgroundColor: tema.fondo, borderTopColor: tema.borde, borderTopWidth: 1, padding: espaciado.lg },
  });
}
