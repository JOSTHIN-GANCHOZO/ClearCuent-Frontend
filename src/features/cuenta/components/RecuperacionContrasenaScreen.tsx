import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, type Control, type FieldErrors } from 'react-hook-form';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  REQUISITOS_CONTRASENA_RECUPERACION,
  type RestablecimientoContrasenaForm,
} from '@/features/cuenta/schemas/recuperacionContrasena.schema';
import {
  type EstadoRecuperacionUi,
  useCodigoRecuperacionViewModel,
  useCorreoRecuperacionViewModel,
  useNuevaContrasenaViewModel,
} from '@/features/cuenta/hooks/useRecuperacionContrasenaViewModel';
import { IconoCandado } from '@/shared/components/IconoCandado';
import { IconoCorreo } from '@/shared/components/IconoCorreo';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { Degradado } from '@/shared/components/ui/Degradado';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type EstilosRecuperacion = ReturnType<typeof crearEstilos>;
type EtapaRecuperacion = 'correo' | 'codigo' | 'nueva';

const ETAPAS_RECUPERACION: { id: EtapaRecuperacion; etiqueta: string }[] = [
  { id: 'correo', etiqueta: 'Correo' },
  { id: 'codigo', etiqueta: 'Código' },
  { id: 'nueva', etiqueta: 'Nueva contraseña' },
];

function textoEspera(segundos?: number): string | undefined {
  return segundos === undefined ? undefined : `Inténtalo de nuevo en ${segundos} segundos.`;
}

function MensajeEstado({
  estado,
  espera,
  estilos,
}: {
  estado: EstadoRecuperacionUi;
  espera?: number;
  estilos: EstilosRecuperacion;
}) {
  const contenido =
    estado === 'sinConexion'
      ? ['Necesitas conexión', 'Conéctate a internet y vuelve a intentarlo.']
      : estado === 'limiteSolicitudes'
        ? ['Espera para intentarlo de nuevo', textoEspera(espera) ?? 'Vuelve a intentarlo más tarde.']
        : estado === 'codigoInvalidoOVencido'
          ? ['Código inválido o vencido', 'Revisa los 6 dígitos o solicita un código nuevo.']
          : estado === 'comprobanteInvalidoOVencido'
            ? ['La confirmación venció', 'Solicita un código nuevo para continuar.']
            : estado === 'datosInvalidos'
              ? ['Revisa los campos', 'Corrige los datos indicados.']
              : estado === 'errorTecnico'
                ? ['No pudimos completar la acción', 'Vuelve a intentarlo.']
                : undefined;
  if (!contenido) return null;
  return (
    <View accessibilityLiveRegion="polite" style={estilos.mensaje}>
      <Text style={estilos.mensajeTitulo}>{contenido[0]}</Text>
      <Text style={estilos.mensajeDetalle}>{contenido[1]}</Text>
    </View>
  );
}

function Marco({
  children,
  titulo,
  etapa,
  estilos,
}: {
  children: React.ReactNode;
  titulo: string;
  etapa: EtapaRecuperacion;
  estilos: EstilosRecuperacion;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [altoTeclado, setAltoTeclado] = useState(0);

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const alMostrar = Keyboard.addListener('keyboardDidShow', (evento) => {
      setAltoTeclado(evento.endCoordinates.height);
      // RF-03: al abrir el teclado, deja visible la acción principal de correo o código.
      if (etapa === 'correo' || etapa === 'codigo') {
        if (temporizador) clearTimeout(temporizador);
        temporizador = setTimeout(() => {
          scrollRef.current?.scrollToEnd({ animated: true });
        }, 140);
      }
    });
    const alOcultar = Keyboard.addListener('keyboardDidHide', () => {
      setAltoTeclado(0);
      if (temporizador) clearTimeout(temporizador);
    });

    return () => {
      alMostrar.remove();
      alOcultar.remove();
      if (temporizador) clearTimeout(temporizador);
    };
  }, [etapa]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={estilos.seguro}>
      <Halos />
      <OndasFondo animada />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={estilos.flex}>
        <ScrollView
          contentContainerStyle={[
            estilos.contenido,
            Platform.OS === 'android' && { paddingBottom: 140 + altoTeclado },
          ]}
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
        >
          <Text accessibilityRole="header" style={estilos.titulo}>{titulo}</Text>
          <ProgresoRecuperacion etapaActual={etapa} estilos={estilos} />
          <View style={estilos.tarjeta}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ProgresoRecuperacion({
  etapaActual,
  estilos,
}: {
  etapaActual: EtapaRecuperacion;
  estilos: EstilosRecuperacion;
}) {
  const { tema } = useTema();
  const indiceActual = ETAPAS_RECUPERACION.findIndex((etapa) => etapa.id === etapaActual);
  const progreso = indiceActual / (ETAPAS_RECUPERACION.length - 1);
  const etiquetaActual = ETAPAS_RECUPERACION[indiceActual]?.etiqueta ?? '';

  return (
    <View
      accessible
      accessibilityLabel={`Paso ${indiceActual + 1} de 3, ${etiquetaActual}`}
      style={estilos.progreso}
    >
      <View style={estilos.timeline}>
        <View style={estilos.timelineTrack}>
          <View style={[estilos.timelineFill, { width: `${progreso * 100}%` }]} />
        </View>
        <View style={estilos.timelinePuntos}>
          {ETAPAS_RECUPERACION.map((etapa, indice) => {
            const completada = indice < indiceActual;
            const actual = indice === indiceActual;

            return (
              <View key={etapa.id} style={estilos.timelinePaso}>
                <View
                  style={[
                    estilos.punto,
                    completada && estilos.puntoCompletado,
                    actual && estilos.puntoActual,
                  ]}
                >
                  {completada ? (
                    <IconoLinea color={tema.heroTexto} nombre="check" size={10} />
                  ) : null}
                </View>
                <Text
                  style={[
                    estilos.progresoTexto,
                    completada && estilos.progresoTextoCompletado,
                    actual && estilos.progresoTextoActual,
                  ]}
                >
                  {etapa.etiqueta}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
      <Text style={estilos.progresoDetalle}>Paso {indiceActual + 1} de 3</Text>
    </View>
  );
}

export function CorreoRecuperacionScreen({ onCodigo, onLogin }: { onCodigo: () => void; onLogin: () => void }) {
  const vm = useCorreoRecuperacionViewModel(onCodigo);
  const { tema } = useTema();
  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const [enfocado, setEnfocado] = useState(false);
  const procesando = vm.estado === 'procesando';
  return (
    <Marco etapa="correo" estilos={estilos} titulo="Recupera tu contraseña">
      <MensajeEstado espera={vm.espera} estado={vm.estado} estilos={estilos} />
      <View style={estilos.grupoCampo}>
        <View
          style={[
            estilos.campo,
            enfocado && estilos.campoFoco,
            vm.form.formState.errors.correo && estilos.campoError,
          ]}
        >
          <IconoCorreo
            color={vm.form.formState.errors.correo ? tema.error : enfocado ? tema.primario : tema.textoSecundario}
            style={estilos.icono}
          />
          <Controller
            control={vm.form.control}
            name="correo"
            render={({ field: { onBlur, value } }) => (
              <>
                <TextInput
                  accessibilityHint={vm.form.formState.errors.correo?.message ?? 'Ingresa el correo de tu cuenta.'}
                  accessibilityLabel="Correo"
                  autoCapitalize="none"
                  autoComplete="email"
                  editable={!procesando}
                  inputMode="email"
                  onBlur={() => {
                    onBlur();
                    setEnfocado(false);
                  }}
                  onChangeText={vm.actualizarCorreo}
                  onFocus={() => setEnfocado(true)}
                  placeholder={
                    enfocado || value.length > 0 ? '' : 'Escribe el correo asociado a tu cuenta'
                  }
                  placeholderTextColor={tema.textoPlaceholder}
                  style={estilos.campoTexto}
                  value={value}
                />
                <EtiquetaFlotante
                  color={vm.form.formState.errors.correo ? tema.error : tema.primario}
                  estilos={estilos}
                  etiqueta="Correo"
                  mostrar={enfocado || value.length > 0}
                  fondo={tema.superficie}
                />
              </>
            )}
          />
        </View>
        <ErrorCampo estilos={estilos} mensaje={vm.form.formState.errors.correo?.message} />
      </View>
      <BotonPrincipal cargando={procesando} estilos={estilos} etiqueta="Enviar código" onPress={() => void vm.enviar()} />
      <BotonTexto estilos={estilos} etiqueta="Volver a iniciar sesión" onPress={onLogin} />
    </Marco>
  );
}

export function CodigoRecuperacionScreen({ onCambiarCorreo, onNuevaContrasena }: { onCambiarCorreo: () => void; onNuevaContrasena: () => void }) {
  const vm = useCodigoRecuperacionViewModel(onNuevaContrasena);
  const { tema } = useTema();
  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const [enfocado, setEnfocado] = useState(false);
  const procesando = vm.estado === 'procesando';
  return (
    <Marco etapa="codigo" estilos={estilos} titulo="Confirma el código">
      <View accessibilityLiveRegion="polite" style={estilos.mensajeInformacion}>
        <Text style={estilos.mensajeTitulo}>Si el correo está registrado, recibirás un código.</Text>
      </View>
      <MensajeEstado espera={vm.espera} estado={vm.estado} estilos={estilos} />
      <Text style={estilos.instruccionCodigo}>Ingresa los 6 dígitos que recibiste por correo.</Text>
      <View style={estilos.grupoCampo}>
        <Controller
          control={vm.form.control}
          name="codigo"
          render={({ field: { onBlur, onChange, value } }) => {
            const digitos = (value ?? '').padEnd(6, ' ').split('').slice(0, 6);
            return (
              <View style={estilos.codigoGrupo}>
                <View style={estilos.codigoCajas}>
                  {digitos.map((digito, indice) => {
                    const activa = enfocado && indice === Math.min((value ?? '').length, 5);
                    return (
                      <View
                        key={`casilla-${indice}`}
                        style={[
                          estilos.codigoCaja,
                          activa && estilos.codigoCajaActiva,
                          vm.form.formState.errors.codigo && estilos.codigoCajaError,
                          procesando && estilos.codigoCajaDeshabilitada,
                        ]}
                      >
                        <Text style={estilos.codigoDigito}>{digito.trim()}</Text>
                      </View>
                    );
                  })}
                </View>
                <TextInput
                  accessibilityHint={vm.form.formState.errors.codigo?.message ?? 'Ingresa los 6 dígitos.'}
                  accessibilityLabel="Código de 6 dígitos"
                  autoCapitalize="none"
                  autoComplete="one-time-code"
                  caretHidden
                  editable={!procesando}
                  inputMode="numeric"
                  keyboardType="number-pad"
                  maxLength={6}
                  onBlur={() => {
                    onBlur();
                    setEnfocado(false);
                  }}
                  onChangeText={(texto) => onChange(texto.replace(/\D/g, '').slice(0, 6))}
                  onFocus={() => setEnfocado(true)}
                  returnKeyType="done"
                  style={estilos.codigoOculto}
                  value={value}
                />
              </View>
            );
          }}
        />
        <ErrorCampo estilos={estilos} mensaje={vm.form.formState.errors.codigo?.message} />
      </View>
      <BotonPrincipal
        cargando={procesando}
        deshabilitado={vm.espera !== undefined}
        estilos={estilos}
        etiqueta="Confirmar código"
        onPress={() => void vm.enviar()}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          disabled: procesando || vm.segundosReenvio > 0 || vm.espera !== undefined,
        }}
        disabled={procesando || vm.segundosReenvio > 0 || vm.espera !== undefined}
        onPress={() => void vm.reenviar()}
        style={estilos.botonTexto}
      >
        <Text style={[estilos.botonTextoEtiqueta, vm.segundosReenvio > 0 && estilos.textoDeshabilitado]}>
          {vm.segundosReenvio > 0 ? `Reenviar en ${vm.segundosReenvio} segundos` : 'Reenviar código'}
        </Text>
      </Pressable>
      <BotonTexto estilos={estilos} etiqueta="Cambiar correo" onPress={onCambiarCorreo} />
    </Marco>
  );
}

export function NuevaContrasenaScreen({ onExito }: { onExito: () => void }) {
  const vm = useNuevaContrasenaViewModel(onExito);
  const { tema } = useTema();
  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const [mostrar, setMostrar] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const procesando = vm.estado === 'procesando';
  const contrasena = vm.form.watch('nuevaContrasena');
  return (
    <Marco etapa="nueva" estilos={estilos} titulo="Crea una nueva contraseña">
      <MensajeEstado espera={vm.espera} estado={vm.estado} estilos={estilos} />
      <CampoContrasena control={vm.form.control} errores={vm.form.formState.errors} estilos={estilos} mostrar={mostrar} nombre="nuevaContrasena" onMostrar={() => setMostrar((valor) => !valor)} placeholder="Escribe una nueva contraseña" />
      <View style={estilos.reglas} accessible accessibilityLabel="Reglas de contraseña">
        <Text style={estilos.reglasTitulo}>Reglas de contraseña</Text>
        {REQUISITOS_CONTRASENA_RECUPERACION.map((regla) => {
          const cumple = regla.cumple(contrasena);
          return <View key={regla.etiqueta} style={estilos.reglaFila} accessibilityLabel={`${regla.etiqueta}: ${cumple ? 'cumplido' : 'pendiente'}`}>
            <View style={[estilos.reglaCirculo, cumple && estilos.reglaCirculoCumplida]}>{cumple ? <Text style={estilos.reglaMarca}>✓</Text> : null}</View>
            <Text style={estilos.reglaTexto}>{regla.etiqueta}</Text>
          </View>;
        })}
      </View>
      <CampoContrasena control={vm.form.control} errores={vm.form.formState.errors} estilos={estilos} mostrar={mostrarConfirmacion} nombre="confirmarContrasena" onMostrar={() => setMostrarConfirmacion((valor) => !valor)} placeholder="Vuelve a escribir la nueva contraseña" />
      <BotonPrincipal cargando={procesando} estilos={estilos} etiqueta="Cambiar contraseña" onPress={() => void vm.enviar()} />
    </Marco>
  );
}

function CampoContrasena({
  control,
  errores,
  mostrar,
  nombre,
  onMostrar,
  placeholder,
  estilos,
}: {
  control: Control<RestablecimientoContrasenaForm>;
  errores: FieldErrors<RestablecimientoContrasenaForm>;
  mostrar: boolean;
  nombre: keyof RestablecimientoContrasenaForm;
  onMostrar: () => void;
  placeholder: string;
  estilos: EstilosRecuperacion;
}) {
  const { tema } = useTema();
  const [enfocado, setEnfocado] = useState(false);
  const etiqueta = nombre === 'nuevaContrasena' ? 'Nueva contraseña' : 'Confirmar contraseña';
  return (
    <View style={estilos.grupoCampo}>
      <View
        style={[
          estilos.campo,
          enfocado && estilos.campoFoco,
          errores[nombre] && estilos.campoError,
        ]}
      >
        <IconoCandado color={enfocado ? tema.primario : tema.textoSecundario} style={estilos.icono} />
        <Controller
          control={control}
          name={nombre}
          render={({ field }) => (
            <>
              <TextInput
                accessibilityHint={errores[nombre]?.message ?? placeholder}
                accessibilityLabel={etiqueta}
                autoCapitalize="none"
                autoComplete="new-password"
                onBlur={() => {
                  field.onBlur();
                  setEnfocado(false);
                }}
                onChangeText={field.onChange}
                onFocus={() => setEnfocado(true)}
                placeholder={enfocado || (field.value ?? '').length > 0 ? '' : placeholder}
                placeholderTextColor={tema.textoPlaceholder}
                secureTextEntry={!mostrar}
                style={estilos.campoTexto}
                value={field.value}
              />
              <EtiquetaFlotante
                color={errores[nombre] ? tema.error : tema.primario}
                estilos={estilos}
                etiqueta={etiqueta}
                mostrar={enfocado || (field.value ?? '').length > 0}
                fondo={tema.superficie}
              />
            </>
          )}
        />
        <Pressable
          accessibilityLabel={
            mostrar ? `Ocultar ${etiqueta.toLowerCase()}` : `Mostrar ${etiqueta.toLowerCase()}`
          }
          accessibilityRole="button"
          onPress={onMostrar}
          style={estilos.ojo}
        >
          <IconoOjo color={tema.primario} tachado={mostrar} />
        </Pressable>
      </View>
      <ErrorCampo estilos={estilos} mensaje={errores[nombre]?.message} />
    </View>
  );
}

function EtiquetaFlotante({
  color,
  estilos,
  etiqueta,
  mostrar,
  fondo,
}: {
  color: string;
  estilos: EstilosRecuperacion;
  etiqueta: string;
  mostrar: boolean;
  fondo: string;
}) {
  if (!mostrar) return null;

  return (
    <View pointerEvents="none" style={[estilos.etiquetaFlotante, { backgroundColor: fondo }]}>
      <Text style={[estilos.etiquetaFlotanteTexto, { color }]}>{etiqueta}</Text>
    </View>
  );
}

function ErrorCampo({ mensaje, estilos }: { mensaje?: string; estilos: EstilosRecuperacion }) { return mensaje ? <Text accessibilityLiveRegion="polite" style={estilos.errorCampo}>{mensaje}</Text> : null; }
function BotonPrincipal({
  cargando,
  deshabilitado = false,
  etiqueta,
  onPress,
  estilos,
}: {
  cargando: boolean;
  deshabilitado?: boolean;
  etiqueta: string;
  onPress: () => void;
  estilos: EstilosRecuperacion;
}) {
  const bloqueado = cargando || deshabilitado;
  const { tema } = useTema();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: cargando, disabled: bloqueado }}
      disabled={bloqueado}
      onPress={onPress}
      style={({ pressed }) => [
        estilos.botonPrincipal,
        bloqueado && estilos.botonDeshabilitado,
        pressed && !bloqueado && estilos.botonPresionado,
      ]}
    >
      {!bloqueado ? (
        <Degradado fin={tema.heroFin} inicio={tema.heroInicio} medio={tema.primario} />
      ) : null}
      {cargando ? <ActivityIndicator color={tema.heroTexto} /> : null}
      <Text style={estilos.botonPrincipalTexto}>{etiqueta}</Text>
    </Pressable>
  );
}
function BotonTexto({ etiqueta, onPress, estilos }: { etiqueta: string; onPress: () => void; estilos: EstilosRecuperacion }) { return <Pressable accessibilityRole="button" onPress={onPress} style={estilos.botonTexto}><Text style={estilos.botonTextoEtiqueta}>{etiqueta}</Text></Pressable>; }

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    flex: { flex: 1 },
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { flexGrow: 1, justifyContent: 'center', padding: espaciado.xxl },
    titulo: { color: tema.textoPrincipal, fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginBottom: espaciado.lg },
    progreso: { marginBottom: espaciado.lg, width: '100%' },
    timeline: { justifyContent: 'center', position: 'relative' },
    timelineTrack: {
      backgroundColor: tema.bordeSuave,
      borderRadius: 999,
      height: 3,
      left: '16.7%',
      overflow: 'hidden',
      position: 'absolute',
      right: '16.7%',
      top: 9,
    },
    timelineFill: { backgroundColor: tema.primario, height: 3 },
    timelinePuntos: { flexDirection: 'row' },
    timelinePaso: { alignItems: 'center', flex: 1, gap: 6 },
    punto: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: 999,
      borderWidth: 1.5,
      height: 20,
      justifyContent: 'center',
      width: 20,
    },
    puntoCompletado: { backgroundColor: tema.primario, borderColor: tema.primario },
    puntoActual: { backgroundColor: tema.superficie, borderColor: tema.primario, borderWidth: 2.5 },
    progresoTexto: { color: tema.textoSecundario, fontSize: 11.5, textAlign: 'center' },
    progresoTextoCompletado: { color: tema.exito },
    progresoTextoActual: { color: tema.primario, fontWeight: '700' },
    progresoDetalle: {
      color: tema.textoSecundario,
      fontSize: 12,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: 20,
      borderWidth: 1,
      padding: espaciado.lg,
    },
    grupoCampo: { marginBottom: 18 },
    campo: { alignItems: 'center', backgroundColor: tema.superficie, borderColor: tema.borde, borderRadius: 999, borderWidth: 1, flexDirection: 'row', minHeight: 56, position: 'relative' },
    campoFoco: { borderColor: tema.primario, borderWidth: 1.5 },
    campoError: { borderColor: tema.error, borderWidth: 1.5 },
    icono: { marginLeft: 14, marginRight: 10 },
    campoTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 15, paddingVertical: 12 },
    codigoGrupo: { position: 'relative' },
    codigoCajas: { flexDirection: 'row', gap: 8 },
    codigoCaja: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: 14,
      borderWidth: 1.5,
      flex: 1,
      height: 54,
      justifyContent: 'center',
    },
    codigoCajaActiva: { borderColor: tema.primario, borderWidth: 2 },
    codigoCajaError: { borderColor: tema.error },
    codigoCajaDeshabilitada: { backgroundColor: tema.superficieSecundaria, borderColor: tema.bordeSuave },
    codigoDigito: { color: tema.textoPrincipal, fontSize: 20, fontWeight: '800' },
    codigoOculto: { bottom: 0, left: 0, opacity: 0, position: 'absolute', right: 0, top: 0 },
    etiquetaFlotante: { borderRadius: 6, left: 16, paddingHorizontal: 6, position: 'absolute', top: -9, zIndex: 1 },
    etiquetaFlotanteTexto: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
    ojo: { alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 48 },
    errorCampo: { color: tema.error, fontSize: 13, marginTop: 6 },
    mensaje: { backgroundColor: tema.errorFondo, borderColor: tema.error, borderRadius: radios.md, borderWidth: 1, marginBottom: espaciado.xl, padding: 14 },
    mensajeInformacion: { backgroundColor: tema.informacionFondo, borderColor: tema.informacion, borderRadius: radios.md, borderWidth: 1, marginBottom: espaciado.xl, padding: 14 },
    mensajeTitulo: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800' },
    mensajeDetalle: { color: tema.textoSecundario, fontSize: 14, marginTop: 4 },
    instruccionCodigo: { color: tema.textoSecundario, fontSize: 13.5, lineHeight: 20, marginBottom: 10, textAlign: 'center' },
    botonPrincipal: { alignItems: 'center', backgroundColor: tema.primario, borderRadius: 999, flexDirection: 'row', gap: 9, justifyContent: 'center', minHeight: 56, overflow: 'hidden', position: 'relative' },
    botonPrincipalTexto: { color: tema.heroTexto, ...tipografia.cuerpoGrande, fontWeight: '800' },
    botonDeshabilitado: { backgroundColor: tema.textoApagado },
    botonPresionado: { opacity: 0.88 },
    botonTexto: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 6 },
    botonTextoEtiqueta: { color: tema.primario, fontSize: 14, fontWeight: '700' },
    textoDeshabilitado: { color: tema.textoApagado },
    reglas: { backgroundColor: tema.superficieSecundaria, borderRadius: radios.sm, marginBottom: 18, marginTop: -6, padding: 12 },
    reglasTitulo: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    reglaFila: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 24 },
    reglaCirculo: { borderColor: tema.borde, borderRadius: 7, borderWidth: 1.5, height: 14, width: 14 },
    reglaCirculoCumplida: { backgroundColor: tema.exitoFondo, borderColor: tema.exito },
    reglaMarca: { color: tema.exito, fontSize: 10, fontWeight: '900', lineHeight: 11, textAlign: 'center' },
    reglaTexto: { color: tema.textoSecundario, fontSize: 13 },
  });
}
