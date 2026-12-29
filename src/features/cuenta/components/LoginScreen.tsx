import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Controller } from 'react-hook-form';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import type { LoginForm } from '@/features/cuenta/schemas/login.schema';
import { loginSchema } from '@/features/cuenta/schemas/login.schema';
import {
  type EstadoLoginUi,
  type ResultadoLoginUi,
  useLoginViewModel,
} from '@/features/cuenta/hooks/useLoginViewModel';
import { seleccionarCuentaGoogle } from '@/services/googleSignIn.service';
import { IconoCandado } from '@/shared/components/IconoCandado';
import { IconoCorreo } from '@/shared/components/IconoCorreo';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { Degradado } from '@/shared/components/ui/Degradado';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useAparicion, useSacudida } from '@/shared/hooks/useAnimaciones';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type LoginScreenProps = {
  contrasenaActualizada?: boolean;
  correoInicial?: string;
  onCrearCuenta?: () => void;
  onIniciarSesion: (datos: LoginForm) => Promise<ResultadoLoginUi>;
  onIniciarSesionGoogle?: (datos: {
    idToken: string;
    correoHint?: string;
    negocio?: string;
  }) => Promise<
    | { tipo: 'exito' }
    | { tipo: 'requiereRegistro'; perfilGoogle: { nombre: string; correo: string } }
    | { tipo: 'ui'; resultado: ResultadoLoginUi }
  >;
  onRecuperarContrasena?: () => void;
};

const MENSAJES: Partial<Record<EstadoLoginUi, { titulo: string; detalle?: string }>> = {
  credencialesIncorrectas: { titulo: 'Correo o contraseña incorrectos' },
  dispositivoEnUso: {
    titulo: 'No pudimos vincular esta cuenta al dispositivo',
    detalle: 'Inténtalo nuevamente más tarde.',
  },
  bloqueado: {
    titulo: 'Acceso bloqueado temporalmente',
    detalle: 'Después de cinco intentos fallidos, el acceso queda bloqueado durante 15 minutos.',
  },
  sinConexion: {
    titulo: 'Iniciar sesión requiere conexión a internet',
    detalle: 'Conéctate e inténtalo de nuevo.',
  },
  limiteSolicitudes: { titulo: 'Demasiadas solicitudes. Intenta nuevamente más tarde' },
  errorTecnico: { titulo: 'No pudimos completar la solicitud. Intenta nuevamente más tarde' },
};

type EstadoCampo = 'reposo' | 'foco' | 'error' | 'deshabilitado';
type EstilosLogin = ReturnType<typeof crearEstilos>;

const TITULO_BIENVENIDA = 'Bienvenido de nuevo';

// Trampolín de entrada: cada letra sube y rebota hasta su sitio. Con movimiento
// reducido se muestra de inmediato, sin saltos.
function TituloBienvenida({ estilos }: { estilos: EstilosLogin }) {
  const { movimientoReducido } = useTema();
  const [valores] = useState(() =>
    TITULO_BIENVENIDA.split('').map(() => new Animated.Value(0)),
  );

  useEffect(() => {
    if (movimientoReducido) {
      valores.forEach((valor) => valor.setValue(1));
      return;
    }
    const animaciones = valores.map((valor, indice) =>
      Animated.spring(valor, {
        damping: 7,
        delay: indice * 24,
        mass: 0.55,
        stiffness: 200,
        toValue: 1,
        useNativeDriver: true,
      }),
    );
    Animated.parallel(animaciones).start();
    return () => animaciones.forEach((animacion) => animacion.stop());
  }, [movimientoReducido, valores]);

  return (
    <View
      accessible
      accessibilityLabel={TITULO_BIENVENIDA}
      accessibilityRole="header"
      style={estilos.tituloFila}
    >
      {TITULO_BIENVENIDA.split('').map((letra, indice) =>
        letra === ' ' ? (
          <View key={`e-${indice}`} style={estilos.tituloEspacio} />
        ) : (
          <Animated.Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            key={`l-${indice}`}
            style={[
              estilos.tituloLetra,
              {
                opacity: valores[indice].interpolate({
                  inputRange: [0, 0.35, 1],
                  outputRange: [0, 1, 1],
                }),
                transform: [
                  {
                    translateY: valores[indice].interpolate({
                      inputRange: [0, 1],
                      outputRange: [16, 0],
                    }),
                  },
                  {
                    scale: valores[indice].interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.82, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            {letra}
          </Animated.Text>
        ),
      )}
    </View>
  );
}

// RF-02, UI/UX aprobada: prioridad deshabilitado > error > foco > reposo.
function resolverEstadoCampo(
  deshabilitado: boolean,
  conError: boolean,
  enfocado: boolean,
): EstadoCampo {
  if (deshabilitado) return 'deshabilitado';
  if (conError) return 'error';
  if (enfocado) return 'foco';
  return 'reposo';
}

function colorIconoGuia(estado: EstadoCampo, tema: PaletaTema): string {
  switch (estado) {
    case 'deshabilitado':
      return tema.textoApagado;
    case 'error':
      return tema.error;
    case 'foco':
      return tema.primario;
    default:
      return tema.textoSecundario;
  }
}

function IconoGoogle() {
  return (
    <Svg accessible={false} height={19} viewBox="0 0 24 24" width={19}>
      <Path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <Path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <Path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <Path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </Svg>
  );
}

export function LoginScreen({
  contrasenaActualizada = false,
  correoInicial,
  onCrearCuenta,
  onIniciarSesion,
  onIniciarSesionGoogle,
  onRecuperarContrasena,
}: LoginScreenProps) {
  const { tema, sombra, movimientoReducido, modoResuelto } = useTema();
  const {
    alternarContrasena,
    control,
    enviar,
    estado,
    formState: { errors },
    mostrarContrasena,
    reintentarEnSegundos,
  } = useLoginViewModel({ correoInicial, onIniciarSesion });

  const [correoEnfocado, setCorreoEnfocado] = useState(false);
  const [procesandoGoogle, setProcesandoGoogle] = useState(false);
  const [errorGoogle, setErrorGoogle] = useState<string | null>(null);
  const [registroGooglePendiente, setRegistroGooglePendiente] = useState<{
    idToken: string;
    nombre: string;
    correo: string;
  } | null>(null);
  const [negocioGoogle, setNegocioGoogle] = useState('');

  const iniciarConGoogle = async () => {
    if (!onIniciarSesionGoogle || procesandoGoogle || procesando) return;
    setErrorGoogle(null);
    setProcesandoGoogle(true);
    try {
      const seleccion = await seleccionarCuentaGoogle();
      if (seleccion.tipo === 'cancelado') return;
      if (seleccion.tipo === 'noConfigurado') {
        setErrorGoogle('Falta configurar el Client ID de Google en esta compilación.');
        return;
      }
      if (seleccion.tipo === 'error') {
        const sufijo = seleccion.codigo ? ` (${seleccion.codigo})` : '';
        setErrorGoogle(`No pudimos iniciar sesión con Google${sufijo}. Intenta nuevamente.`);
        return;
      }
      const resp = await onIniciarSesionGoogle({
        idToken: seleccion.idToken,
        correoHint: seleccion.correo,
      });
      if (resp.tipo === 'requiereRegistro') {
        setNegocioGoogle('');
        setRegistroGooglePendiente({
          idToken: seleccion.idToken,
          nombre: resp.perfilGoogle.nombre,
          correo: resp.perfilGoogle.correo,
        });
      } else if (resp.tipo === 'ui') {
        if (resp.resultado === 'sinConexion') {
          setErrorGoogle('Iniciar sesión con Google requiere conexión a internet.');
        } else if (resp.resultado !== 'cambioDispositivo' && resp.resultado !== 'sesionRevocada') {
          setErrorGoogle('No pudimos completar el acceso con Google.');
        }
      }
    } finally {
      setProcesandoGoogle(false);
    }
  };

  const completarRegistroGoogle = async () => {
    if (!onIniciarSesionGoogle || !registroGooglePendiente) return;
    const negocioLimpio = negocioGoogle.trim();
    if (negocioLimpio.length < 2) return;
    setProcesandoGoogle(true);
    setErrorGoogle(null);
    try {
      const resp = await onIniciarSesionGoogle({
        idToken: registroGooglePendiente.idToken,
        correoHint: registroGooglePendiente.correo,
        negocio: negocioLimpio,
      });
      if (resp.tipo === 'exito' || (resp.tipo === 'ui' && (resp.resultado === 'cambioDispositivo' || resp.resultado === 'sesionRevocada'))) {
        setRegistroGooglePendiente(null);
      } else if (resp.tipo === 'ui') {
        setErrorGoogle('No pudimos completar tu registro con Google.');
      }
    } finally {
      setProcesandoGoogle(false);
    }
  };
  const [contrasenaEnfocada, setContrasenaEnfocada] = useState(false);
  const [correoValor, setCorreoValor] = useState(correoInicial ?? '');
  const [contrasenaConTexto, setContrasenaConTexto] = useState(false);
  const [errorFormatoCorreo, setErrorFormatoCorreo] = useState<string | null>(null);
  const [tecladoVisible, setTecladoVisible] = useState(false);
  const contrasenaRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [compacto] = useState(() => new Animated.Value(0));

  const procesando = estado === 'procesando';
  const parseCorreo = loginSchema.shape.correo.safeParse(correoValor);
  const correoValido = correoValor.trim().length > 0 && parseCorreo.success;
  const mensajeCorreo = errors.correo?.message ?? errorFormatoCorreo ?? undefined;
  const estadoCorreo = resolverEstadoCampo(procesando, Boolean(mensajeCorreo), correoEnfocado);
  const estadoContrasena = resolverEstadoCampo(
    procesando,
    Boolean(errors.contrasena),
    contrasenaEnfocada,
  );
  const esperaServidor = reintentarEnSegundos !== undefined && reintentarEnSegundos > 0;
  const envioBloqueado = procesando || estado === 'bloqueado' || esperaServidor;
  const mensajeBase = MENSAJES[estado];
  const mensaje =
    mensajeBase && reintentarEnSegundos !== undefined
      ? {
          ...mensajeBase,
          detalle: `Intenta nuevamente en ${reintentarEnSegundos} segundos.`,
        }
      : mensajeBase;
  const textoBoton = procesando
    ? 'Verificando…'
    : estado === 'sinConexion' || estado === 'limiteSolicitudes' || estado === 'errorTecnico'
      ? 'Reintentar'
      : 'Iniciar sesión';

  // Sacudida breve del campo cuando aparece un error de validación.
  const { sacudir: sacudirCorreo, estilo: estiloSacudidaCorreo } = useSacudida();
  const { sacudir: sacudirContrasena, estilo: estiloSacudidaContrasena } = useSacudida();
  useEffect(() => {
    if (errors.correo) sacudirCorreo();
  }, [errors.correo, sacudirCorreo]);
  useEffect(() => {
    if (errors.contrasena) sacudirContrasena();
  }, [errors.contrasena, sacudirContrasena]);

  // Validación de formato en tiempo real: no alarmar en los primeros caracteres;
  // se avisa cuando ya hay un «@» evidente o al abandonar el campo.
  const evaluarFormatoCorreo = (texto: string, alSalir = false) => {
    if (!texto.trim()) {
      setErrorFormatoCorreo(null);
      return;
    }
    const parse = loginSchema.shape.correo.safeParse(texto);
    if (parse.success) {
      setErrorFormatoCorreo(null);
      return;
    }
    if (alSalir || texto.includes('@')) {
      setErrorFormatoCorreo(parse.error.issues[0]?.message ?? null);
    }
  };

  // Compacta la cabecera cuando aparece el teclado, sin mover todo el formulario.
  useEffect(() => {
    const mostrar = Keyboard.addListener('keyboardDidShow', () => setTecladoVisible(true));
    const ocultar = Keyboard.addListener('keyboardDidHide', () => setTecladoVisible(false));
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, []);

  useEffect(() => {
    if (movimientoReducido) {
      compacto.setValue(tecladoVisible ? 1 : 0);
      return;
    }
    Animated.timing(compacto, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
      toValue: tecladoVisible ? 1 : 0,
      useNativeDriver: true,
    }).start();
  }, [compacto, movimientoReducido, tecladoVisible]);

  const entradaCabecera = useAparicion({ desdeY: 10 });
  const entradaCampos = useAparicion({ retardo: 90, desdeY: 8 });
  const entradaPie = useAparicion({ retardo: 200, desdeY: 6 });

  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const fondoCampo = modoResuelto === 'oscuro' ? tema.superficieSecundaria : tema.superficie;
  const fondoCapa = modoResuelto === 'oscuro' ? tema.superficie : tema.superficieSecundaria;
  const estiloCabecera = {
    transform: [
      {
        translateY: compacto.interpolate({ inputRange: [0, 1], outputRange: [0, -18] }),
      },
    ],
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={estilos.seguro}>
      <Halos />
      <OndasFondo animada />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={estilos.flex}
      >
        <ScrollView
          contentContainerStyle={estilos.contenido}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={Keyboard.dismiss}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={[estilos.cabecera, estiloCabecera, entradaCabecera.estilo]}>
            <View style={estilos.marcaFila}>
              {/* Decisión de Josthin 23/11: contenedor de marca para el logo. */}
              <View style={estilos.fondoMarca} testID="fondo-marca">
                {modoResuelto === 'oscuro' ? (
                  <LogoClearCuent variante="oscuro" />
                ) : (
                  <LogoClearCuent />
                )}
              </View>
            </View>
          </Animated.View>

          <Animated.View
            style={[
              estilos.tarjeta,
              { backgroundColor: tema.superficieElevada, borderColor: tema.vidrioBorde },
              sombra.alta,
              entradaCampos.estilo,
            ]}
          >
            <TituloBienvenida estilos={estilos} />
            <Text style={estilos.subtitulo}>Inicia sesión para gestionar tu negocio.</Text>

            {contrasenaActualizada && estado === 'inicial' ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  estilos.mensaje,
                  { backgroundColor: tema.exitoFondo, borderColor: tema.exito },
                ]}
              >
                <Text style={[estilos.mensajeTitulo, { color: tema.textoPrincipal }]}>
                  Contraseña actualizada
                </Text>
                <Text style={[estilos.mensajeDetalle, { color: tema.textoSecundario }]}>
                  Ya puedes iniciar sesión con tu nueva contraseña.
                </Text>
              </View>
            ) : null}
            {mensaje ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  estilos.mensaje,
                  estado === 'sinConexion' || estado === 'limiteSolicitudes'
                    ? { backgroundColor: tema.advertenciaFondo, borderColor: tema.advertencia }
                    : { backgroundColor: tema.errorFondo, borderColor: tema.error },
                ]}
              >
                <Text style={[estilos.mensajeTitulo, { color: tema.textoPrincipal }]}>
                  {mensaje.titulo}
                </Text>
                {mensaje.detalle ? (
                  <Text style={[estilos.mensajeDetalle, { color: tema.textoSecundario }]}>
                    {mensaje.detalle}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View style={estilos.grupoCampo}>
              <Animated.View style={estiloSacudidaCorreo}>
                <View
                  style={[
                    estilos.campo,
                    {
                      backgroundColor: fondoCampo,
                      borderColor:
                        estadoCorreo === 'error'
                          ? tema.error
                          : correoValido
                            ? tema.exito
                            : estadoCorreo === 'foco'
                              ? tema.primario
                              : tema.borde,
                    },
                    estadoCorreo === 'deshabilitado' && { backgroundColor: fondoCapa },
                  ]}
                >
                  <IconoCorreo color={colorIconoGuia(estadoCorreo, tema)} style={estilos.iconoGuia} />
                  <Controller
                    control={control}
                    name="correo"
                    render={({ field: { onBlur, onChange, value } }) => (
                      <TextInput
                        accessibilityHint={mensajeCorreo ?? 'Ingresa el correo de tu cuenta.'}
                        accessibilityLabel="Correo electrónico"
                        accessibilityState={{ disabled: procesando }}
                        accessibilityValue={
                          mensajeCorreo ? { text: `Error: ${mensajeCorreo}` } : undefined
                        }
                        autoCapitalize="none"
                        autoComplete="email"
                        autoCorrect={false}
                        blurOnSubmit={false}
                        editable={!procesando}
                        inputMode="email"
                        onBlur={() => {
                          onBlur();
                          setCorreoEnfocado(false);
                          evaluarFormatoCorreo(value, true);
                        }}
                        onChangeText={(texto) => {
                          onChange(texto);
                          setCorreoValor(texto);
                          evaluarFormatoCorreo(texto);
                        }}
                        onFocus={() => setCorreoEnfocado(true)}
                        onSubmitEditing={() => contrasenaRef.current?.focus()}
                        placeholder="tu@negocio.com"
                        placeholderTextColor={tema.textoPlaceholder}
                        returnKeyType="next"
                        style={[
                          estilos.campoTexto,
                          { color: tema.textoPrincipal },
                          estadoCorreo === 'deshabilitado' && { color: tema.textoApagado },
                        ]}
                        value={value}
                      />
                    )}
                  />
                  {correoEnfocado || correoValor.length > 0 ? (
                    <View pointerEvents="none" style={[estilos.etiquetaFlotante, { backgroundColor: fondoCampo }]}>
                      <Text
                        style={[
                          estilos.etiquetaFlotanteTexto,
                          {
                            color:
                              estadoCorreo === 'error'
                                ? tema.error
                                : correoValido
                                  ? tema.exito
                                  : tema.primario,
                          },
                        ]}
                      >
                        Correo
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Animated.View>
              {mensajeCorreo ? (
                <Text
                  accessibilityLiveRegion="polite"
                  nativeID="error-correo"
                  style={[estilos.errorCampo, { color: tema.error }]}
                >
                  {mensajeCorreo}
                </Text>
              ) : null}
            </View>

            <View style={estilos.grupoCampo}>
              <Animated.View style={estiloSacudidaContrasena}>
                <View
                  style={[
                    estilos.campo,
                    {
                      backgroundColor: fondoCampo,
                      borderColor:
                        estadoContrasena === 'error'
                          ? tema.error
                          : estadoContrasena === 'foco'
                            ? tema.primario
                            : tema.borde,
                    },
                    estadoContrasena === 'deshabilitado' && {
                      backgroundColor: fondoCapa,
                    },
                  ]}
                >
                  <IconoCandado
                    color={colorIconoGuia(estadoContrasena, tema)}
                    style={estilos.iconoGuia}
                  />
                  <Controller
                    control={control}
                    name="contrasena"
                    render={({ field: { onBlur, onChange, value } }) => (
                      <TextInput
                        ref={contrasenaRef}
                        accessibilityHint={errors.contrasena?.message ?? 'Ingresa la contraseña de tu cuenta.'}
                        accessibilityLabel="Contraseña"
                        accessibilityState={{ disabled: procesando }}
                        accessibilityValue={
                          errors.contrasena?.message
                            ? { text: `Error: ${errors.contrasena.message}` }
                            : undefined
                        }
                        autoCapitalize="none"
                        autoComplete="current-password"
                        editable={!procesando}
                        onBlur={() => {
                          onBlur();
                          setContrasenaEnfocada(false);
                        }}
                        onChangeText={(texto) => {
                          onChange(texto);
                          setContrasenaConTexto(texto.length > 0);
                        }}
                        onFocus={() => setContrasenaEnfocada(true)}
                        onSubmitEditing={() => {
                          if (!procesando) void enviar();
                        }}
                        placeholder="Ingresa tu contraseña"
                        placeholderTextColor={tema.textoPlaceholder}
                        returnKeyType="go"
                        secureTextEntry={!mostrarContrasena}
                        style={[
                          estilos.campoTexto,
                          { color: tema.textoPrincipal },
                          estadoContrasena === 'deshabilitado' && { color: tema.textoApagado },
                        ]}
                        value={value}
                      />
                    )}
                  />
                  <Pressable
                    accessibilityLabel={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: procesando }}
                    disabled={procesando}
                    onPress={alternarContrasena}
                    style={({ pressed }) => [estilos.mostrar, pressed && { opacity: 0.6 }]}
                  >
                    <IconoOjo
                      color={procesando ? tema.textoApagado : tema.primario}
                      tachado={mostrarContrasena}
                    />
                  </Pressable>
                  {contrasenaEnfocada || contrasenaConTexto ? (
                    <View pointerEvents="none" style={[estilos.etiquetaFlotante, { backgroundColor: fondoCampo }]}>
                      <Text
                        style={[
                          estilos.etiquetaFlotanteTexto,
                          { color: estadoContrasena === 'error' ? tema.error : tema.primario },
                        ]}
                      >
                        Contraseña
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Animated.View>
              {errors.contrasena?.message ? (
                <Text
                  accessibilityLiveRegion="polite"
                  nativeID="error-contrasena"
                  style={[estilos.errorCampo, { color: tema.error }]}
                >
                  {errors.contrasena.message}
                </Text>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !onRecuperarContrasena || procesando }}
              disabled={!onRecuperarContrasena || procesando}
              onPress={onRecuperarContrasena}
              style={estilos.enlaceDerecha}
            >
              <Text
                style={[
                  estilos.enlace,
                  { color: tema.primario },
                  (!onRecuperarContrasena || procesando) && { color: tema.textoApagado },
                ]}
              >
                ¿Olvidaste tu contraseña?
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: procesando, disabled: envioBloqueado }}
              disabled={envioBloqueado}
              onPress={() => void enviar()}
              style={({ pressed }) => [
                estilos.botonPrincipal,
                envioBloqueado && { opacity: 0.55 },
                pressed && !envioBloqueado && { transform: [{ scale: 0.97 }] },
                sombra.alta,
              ]}
            >
              <Degradado
                fin={tema.heroFin}
                inicio={tema.heroInicio}
                medio={modoResuelto === 'oscuro' ? tema.heroMedio : tema.primario}
              />
              {procesando ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
              <Text style={estilos.botonPrincipalTexto}>{textoBoton}</Text>
            </Pressable>

            {onIniciarSesionGoogle ? (
              <>
                <View style={estilos.divisorGoogle}>
                  <View style={estilos.divisorLinea} />
                  <Text style={estilos.divisorTexto}>o</Text>
                  <View style={estilos.divisorLinea} />
                </View>

                <Pressable
                  accessibilityLabel="Continuar con Google"
                  accessibilityRole="button"
                  disabled={procesando || procesandoGoogle}
                  onPress={() => void iniciarConGoogle()}
                  style={({ pressed }) => [
                    estilos.botonGoogle,
                    {
                      backgroundColor:
                        modoResuelto === 'oscuro' ? tema.superficieSecundaria : tema.superficieElevada,
                      borderColor: tema.primario,
                    },
                    (procesando || procesandoGoogle) && { opacity: 0.55 },
                    pressed && !procesandoGoogle && { backgroundColor: tema.exitoFondo, transform: [{ scale: 0.985 }] },
                  ]}
                >
                  {procesandoGoogle ? (
                    <ActivityIndicator color={tema.textoPrincipal} size="small" />
                  ) : (
                    <IconoGoogle />
                  )}
                  <Text style={estilos.botonGoogleTexto}>Continuar con Google</Text>
                </Pressable>
                {errorGoogle ? (
                  <Text style={[estilos.errorCampo, { color: tema.error, marginTop: 8 }]}>
                    {errorGoogle}
                  </Text>
                ) : null}
              </>
            ) : null}

            <View style={estilos.divisorFila}>
              <View style={estilos.divisorLinea} />
              <Text style={estilos.divisorTexto}>¿Aún no tienes una cuenta?</Text>
              <View style={estilos.divisorLinea} />
            </View>

            <Pressable
              accessibilityLabel="Crear cuenta"
              accessibilityRole="button"
              accessibilityState={{ disabled: !onCrearCuenta || procesando }}
              disabled={!onCrearCuenta || procesando}
              onPress={onCrearCuenta}
              style={({ pressed }) => [
                estilos.botonSecundario,
                (!onCrearCuenta || procesando) && { opacity: 0.5 },
                pressed && !procesando && { backgroundColor: tema.exitoFondo },
              ]}
            >
              <Text style={estilos.botonSecundarioTexto}>Crear una cuenta</Text>
            </Pressable>
          </Animated.View>

          <Modal
            animationType="fade"
            onRequestClose={() => setRegistroGooglePendiente(null)}
            transparent
            visible={registroGooglePendiente !== null}
          >
            <View style={estilos.modalFondo}>
              <View style={[estilos.modalCaja, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}>
                <Text style={[estilos.modalTitulo, { color: tema.textoPrincipal }]}>
                  Completa tu negocio
                </Text>
                <Text style={[estilos.modalDetalle, { color: tema.textoSecundario }]}>
                  Hola {registroGooglePendiente?.nombre}, escribe el nombre de tu negocio para crear tu cuenta de comerciante.
                </Text>
                <TextInput
                  autoFocus
                  maxLength={160}
                  onChangeText={setNegocioGoogle}
                  placeholder="Ej. Tienda La Esquina"
                  placeholderTextColor={tema.textoApagado}
                  style={[estilos.modalInput, { backgroundColor: tema.fondo, borderColor: tema.borde, color: tema.textoPrincipal }]}
                  value={negocioGoogle}
                />
                <View style={estilos.modalAcciones}>
                  <Pressable
                    onPress={() => setRegistroGooglePendiente(null)}
                    style={[estilos.modalBtnSec, { borderColor: tema.borde }]}
                  >
                    <Text style={{ color: tema.textoSecundario, fontWeight: '700' }}>Cancelar</Text>
                  </Pressable>
                  <Pressable
                    disabled={negocioGoogle.trim().length < 2 || procesandoGoogle}
                    onPress={() => void completarRegistroGoogle()}
                    style={[
                      estilos.modalBtnPri,
                      { backgroundColor: tema.primario },
                      (negocioGoogle.trim().length < 2 || procesandoGoogle) && { opacity: 0.5 },
                    ]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                      {procesandoGoogle ? 'Creando...' : 'Continuar'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>

          <Animated.View style={entradaPie.estilo}>
            <Text style={estilos.pie}>ClearCuent Merchant</Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    flex: { flex: 1 },
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: {
      flexGrow: 1,
      justifyContent: 'center',
      // Reserva la franja inferior para la onda decorativa y evita que el pie la pise.
      paddingBottom: 150,
      paddingHorizontal: espaciado.xl,
      paddingTop: espaciado.lg,
    },
    cabecera: { alignItems: 'center', marginBottom: espaciado.lg },
    marcaFila: { alignItems: 'center' },
    fondoMarca: { alignItems: 'center', backgroundColor: 'transparent' },
    tarjeta: {
      borderRadius: radios.xxxl,
      borderWidth: 1,
      padding: espaciado.lg,
    },
    tituloFila: {
      alignItems: 'flex-end',
      flexDirection: 'row',
      justifyContent: 'center',
    },
    tituloLetra: {
      color: tema.textoPrincipal,
      fontSize: 26,
      fontWeight: '800',
      letterSpacing: -0.8,
      lineHeight: 32,
    },
    tituloEspacio: { width: 9 },
    subtitulo: {
      color: tema.textoSecundario,
      ...tipografia.cuerpo,
      lineHeight: 20,
      marginBottom: espaciado.lg,
      marginTop: espaciado.xs,
      textAlign: 'center',
    },
    mensaje: { borderRadius: radios.md, borderWidth: 1, marginBottom: espaciado.lg, padding: 13 },
    mensajeTitulo: { ...tipografia.cuerpo, fontWeight: '700' },
    mensajeDetalle: { ...tipografia.apoyo, marginTop: 4 },
    grupoCampo: { marginBottom: espaciado.lg },
    campo: {
      alignItems: 'center',
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 54,
    },
    iconoGuia: { marginLeft: 18, marginRight: 10 },
    etiquetaFlotante: {
      backgroundColor: tema.superficie,
      borderRadius: 6,
      left: 20,
      paddingHorizontal: 6,
      position: 'absolute',
      top: -9,
      zIndex: 1,
    },
    etiquetaFlotanteTexto: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
    campoTexto: {
      flex: 1,
      ...tipografia.cuerpo,
      paddingVertical: 12,
    },
    mostrar: {
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
      minHeight: 44,
      minWidth: 44,
    },
    errorCampo: { ...tipografia.apoyo, marginLeft: 18, marginTop: 6 },
    enlaceDerecha: {
      alignSelf: 'flex-end',
      justifyContent: 'center',
      marginTop: -4,
      minHeight: 34,
      paddingHorizontal: 4,
    },
    enlace: { ...tipografia.apoyo, fontWeight: '700' },
    botonPrincipal: {
      alignItems: 'center',
      borderRadius: radios.pill,
      flexDirection: 'row',
      gap: 9,
      justifyContent: 'center',
      marginTop: espaciado.md,
      minHeight: 50,
      overflow: 'hidden',
      paddingHorizontal: 18,
    },
    botonPrincipalTexto: {
      color: '#FFFFFF',
      ...tipografia.cuerpoGrande,
      fontWeight: '800',
    },
    divisorFila: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
      marginVertical: espaciado.lg,
    },
    divisorLinea: { backgroundColor: tema.borde, flex: 1, height: 1 },
    divisorTexto: { color: tema.textoSecundario, ...tipografia.etiqueta },
    botonSecundario: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.pill,
      borderWidth: 1.5,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 18,
    },
    botonSecundarioTexto: { color: tema.primario, ...tipografia.cuerpoGrande, fontWeight: '800' },
    divisorGoogle: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: espaciado.sm,
      marginTop: espaciado.md,
      marginBottom: espaciado.sm,
    },
    botonGoogle: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.pill,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: 10,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 18,
    },
    botonGoogleTexto: { color: tema.textoPrincipal, ...tipografia.cuerpoGrande, fontWeight: '700' },
    modalFondo: {
      alignItems: 'center',
      backgroundColor: 'rgba(0,0,0,0.5)',
      flex: 1,
      justifyContent: 'center',
      padding: espaciado.xl,
    },
    modalCaja: {
      borderRadius: radios.xl,
      borderWidth: 1,
      gap: 12,
      padding: espaciado.xl,
      width: '100%',
    },
    modalTitulo: { ...tipografia.subtitulo, fontWeight: '800' },
    modalDetalle: { ...tipografia.cuerpo },
    modalInput: {
      borderRadius: radios.md,
      borderWidth: 1,
      fontSize: 15,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    modalAcciones: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 4 },
    modalBtnSec: { borderRadius: radios.md, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
    modalBtnPri: { borderRadius: radios.md, paddingHorizontal: 18, paddingVertical: 10 },
    pie: {
      color: tema.textoApagado,
      ...tipografia.micro,
      marginTop: espaciado.md,
      textAlign: 'center',
    },
  });
}
