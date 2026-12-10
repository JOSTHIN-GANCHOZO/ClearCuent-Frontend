import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  findNodeHandle,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  type AccionRegistro,
  type EstadoRegistroUi,
  type PasoRegistro,
  useRegistroViewModel,
} from '@/features/cuenta/hooks/useRegistroViewModel';
import type {
  CodigoVerificacionForm,
  CorreoVerificacionForm,
  DatosRegistroForm,
  RegistroForm,
} from '@/features/cuenta/schemas/registro.schema';
import {
  REGLAS_CONTRASENA,
  validarContrasenaRegistro,
  validarNegocioRegistro,
  validarNombreRegistro,
} from '@/features/cuenta/schemas/registro.schema';
import type {
  ResultadoConfirmacionVerificacion,
  ResultadoRegistro,
  ResultadoSolicitudVerificacion,
} from '@/services/auth.service';
import { IconoCandado } from '@/shared/components/IconoCandado';
import { IconoCorreo } from '@/shared/components/IconoCorreo';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { IconoNegocio } from '@/shared/components/IconoNegocio';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { IconoUsuario } from '@/shared/components/IconoUsuario';
import { Degradado } from '@/shared/components/ui/Degradado';
import { Halos } from '@/shared/components/ui/Fondo';
import { OndasFondo } from '@/shared/components/ui/Ondas';
import { useTema } from '@/shared/theme/TemaContext';
import { type PaletaTema } from '@/shared/theme/tema';

type RegistroScreenProps = {
  onExito: () => void;
  onIrLogin: () => void;
  onVolver: () => void;
  onSolicitarCodigo: (correo: string) => Promise<ResultadoSolicitudVerificacion>;
  onConfirmarCodigo: (
    correo: string,
    codigo: string,
  ) => Promise<ResultadoConfirmacionVerificacion>;
  onRegistrar: (datos: RegistroForm) => Promise<ResultadoRegistro>;
};

type TonoMensaje = 'exito' | 'advertencia' | 'error' | 'informacion';

type Mensaje = {
  titulo: string;
  detalle?: string;
  tono: TonoMensaje;
};

// AM-48/RF-01 CA6: cada estado explica el hecho real sin exponer códigos, SMTP ni datos internos.
const MENSAJES: Partial<Record<EstadoRegistroUi, Mensaje>> = {
  codigoEnviado: {
    titulo: 'Código enviado',
    detalle: 'Revisa tu correo e ingresa el código de 6 dígitos.',
    tono: 'exito',
  },
  codigoReenviado: {
    titulo: 'Código reenviado',
    detalle: 'Usa el código más reciente que recibiste.',
    tono: 'exito',
  },
  correoVerificado: {
    titulo: 'Correo verificado',
    detalle: 'Ahora completa los datos de tu cuenta.',
    tono: 'exito',
  },
  correoYaRegistrado: {
    titulo: 'Este correo ya está registrado',
    detalle: 'Inicia sesión para usar esa cuenta.',
    tono: 'informacion',
  },
  servicioNoDisponible: {
    titulo: 'No pudimos enviar el código',
    detalle: 'Vuelve a intentarlo en unos momentos.',
    tono: 'error',
  },
  codigoInvalidoOVencido: {
    titulo: 'El código no es válido o venció',
    detalle: 'Solicita uno nuevo para continuar.',
    tono: 'error',
  },
  comprobanteVencido: {
    titulo: 'La verificación venció',
    detalle: 'Verifica tu correo de nuevo para crear la cuenta.',
    tono: 'advertencia',
  },
  datosInvalidos: { titulo: 'Revisa los datos ingresados', tono: 'error' },
  sinConexion: {
    titulo: 'Necesitas conexión',
    detalle: 'Conéctate a internet y vuelve a intentarlo.',
    tono: 'informacion',
  },
  limiteSolicitudes: {
    titulo: 'No puedes solicitar otro código ahora',
    detalle: 'Alcanzaste el límite de 5 códigos por hora. Inténtalo más tarde.',
    tono: 'advertencia',
  },
  bloqueado: {
    titulo: 'Registro bloqueado temporalmente',
    detalle: 'Intenta nuevamente más tarde.',
    tono: 'advertencia',
  },
  tokenExpoEnUso: {
    titulo: 'No pudimos crear la cuenta en este dispositivo',
    detalle: 'Inténtalo de nuevo.',
    tono: 'error',
  },
  dispositivoEnUso: {
    titulo: 'No pudimos crear la cuenta en este dispositivo',
    detalle: 'Inténtalo nuevamente más tarde.',
    tono: 'error',
  },
  errorTecnico: {
    titulo: 'No pudimos completar la solicitud. Intenta nuevamente más tarde',
    tono: 'error',
  },
};

const PASOS: { id: PasoRegistro; etiqueta: string }[] = [
  { id: 'correo', etiqueta: 'Correo' },
  { id: 'codigo', etiqueta: 'Código' },
  { id: 'datos', etiqueta: 'Tus datos' },
];

type EstadoCampo = 'reposo' | 'foco' | 'error' | 'exito' | 'deshabilitado';

function resolverEstadoCampo(
  deshabilitado: boolean,
  conError: boolean,
  enfocado: boolean,
  correcto = false,
): EstadoCampo {
  if (deshabilitado) return 'deshabilitado';
  if (conError) return 'error';
  if (enfocado) return 'foco';
  if (correcto) return 'exito';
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
    case 'exito':
      return tema.exito;
    default:
      return tema.textoSecundario;
  }
}

function formatearTiempoEspera(segundosTotales: number): string {
  const segundos = Math.max(0, Math.ceil(segundosTotales));
  if (segundos < 60) return `${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}`;

  const minutos = Math.floor(segundos / 60);
  const segundosRestantes = segundos % 60;
  return `${minutos} min ${segundosRestantes} s`;
}

function obtenerMensaje(
  estado: EstadoRegistroUi,
  paso: PasoRegistro,
  reintentarEnSegundos?: number,
  detalleDatosInvalidos?: string,
): Mensaje | undefined {
  let base = MENSAJES[estado];
  // AM-48: el 503 del registro final no significa que el correo no se haya enviado.
  if (estado === 'servicioNoDisponible' && paso === 'datos') {
    base = {
      titulo: 'No pudimos crear la cuenta',
      detalle: 'Vuelve a intentarlo en unos momentos.',
      tono: 'error',
    };
  }
  if (estado === 'limiteSolicitudes' && paso === 'datos') {
    base = {
      titulo: 'Demasiadas solicitudes. Intenta nuevamente más tarde',
      tono: 'advertencia',
    };
  }
  if (!base) return undefined;

  const detalle =
    estado === 'datosInvalidos' && detalleDatosInvalidos ? detalleDatosInvalidos : base.detalle;
  if (reintentarEnSegundos === undefined) {
    return { ...base, ...(detalle ? { detalle } : {}) };
  }

  const espera = `Podrás intentarlo nuevamente en ${formatearTiempoEspera(reintentarEnSegundos)}.`;
  return {
    ...base,
    detalle: detalle ? `${detalle} ${espera}` : espera,
  };
}

type CasillaProps = {
  deshabilitado: boolean;
  etiqueta: string;
  marcada: boolean;
  mensajeError?: string;
  onAlternar: () => void;
};

function Casilla({ deshabilitado, etiqueta, marcada, mensajeError, onAlternar }: CasillaProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  return (
    <View>
      <Pressable
        accessibilityLabel={etiqueta}
        accessibilityRole="checkbox"
        // RF-01 CA1: el payload ya validado no cambia durante el envío.
        accessibilityState={{ checked: marcada, ...(deshabilitado ? { disabled: true } : {}) }}
        {...(deshabilitado ? { disabled: true } : {})}
        onPress={onAlternar}
        style={styles.casillaFila}
      >
        <View style={[styles.casilla, marcada && styles.casillaMarcada]}>
          {marcada ? <Text style={styles.casillaMarca}>✓</Text> : null}
        </View>
        <Text style={styles.casillaTexto}>{etiqueta}</Text>
      </Pressable>
      {mensajeError ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
          {mensajeError}
        </Text>
      ) : null}
    </View>
  );
}

function RegistroProgreso({ paso }: { paso: PasoRegistro }) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const indice = PASOS.findIndex((item) => item.id === paso);
  const actual = PASOS[indice];

  const progreso = PASOS.length > 1 ? indice / (PASOS.length - 1) : 0;

  return (
    <View
      accessible
      accessibilityLabel={`Paso ${indice + 1} de 3, ${actual?.etiqueta ?? ''}`}
      style={styles.progreso}
    >
      <View style={styles.timeline}>
        <View style={styles.timelineTrack}>
          <View style={[styles.timelineFill, { width: `${progreso * 100}%` }]} />
        </View>
        <View style={styles.timelinePuntos}>
          {PASOS.map((item, posicion) => {
            const completado = posicion < indice;
            const esActual = posicion === indice;
            return (
              <View key={item.id} style={styles.timelinePaso}>
                <View
                  style={[
                    styles.punto,
                    completado && styles.puntoCompletado,
                    esActual && styles.puntoActual,
                  ]}
                >
                  {completado ? (
                    <IconoLinea color="#FFFFFF" nombre="check" size={10} />
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.progresoTexto,
                    completado && styles.progresoTextoCompletado,
                    esActual && styles.progresoTextoActual,
                  ]}
                >
                  {item.etiqueta}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
      <Text style={styles.progresoDetalle}>Paso {indice + 1} de 3</Text>
    </View>
  );
}

type PasoCorreoProps = {
  form: UseFormReturn<CorreoVerificacionForm>;
  procesando: boolean;
  esperaActiva: boolean;
  accionEnCurso: AccionRegistro | null;
  enviar: () => void;
};

function PasoCorreo({
  form,
  procesando,
  esperaActiva,
  accionEnCurso,
  enviar,
}: PasoCorreoProps) {
  const [enfocado, setEnfocado] = useState(false);
  const [conTexto, setConTexto] = useState(false);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const {
    control,
    formState: { errors },
  } = form;
  const estadoCampo = resolverEstadoCampo(procesando, Boolean(errors.correo), enfocado);
  const etiquetaBoton = accionEnCurso === 'solicitar' ? 'Enviando código…' : 'Enviar código';

  return (
    <>
      <Text accessibilityRole="header" style={styles.tituloPasoCentrado}>
        Primero, verifica tu correo
      </Text>
      <Text style={styles.detallePasoCentrado}>
        Te enviaremos un código para confirmar que el correo es tuyo.
      </Text>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="correo"
          render={({ field: { onBlur, onChange, value } }) => (
            <View
              style={[
                styles.campo,
                estadoCampo === 'foco' && styles.campoFoco,
                estadoCampo === 'error' && styles.campoError,
                estadoCampo === 'deshabilitado' && styles.campoDeshabilitado,
              ]}
            >
              <IconoCorreo color={colorIconoGuia(estadoCampo, tema)} style={styles.iconoGuia} />
              <TextInput
                accessibilityHint={errors.correo?.message ?? 'Ingresa el correo de tu cuenta.'}
                accessibilityLabel="Correo"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
                autoComplete="email"
                editable={!procesando}
                inputMode="email"
                onBlur={() => {
                  onBlur();
                  setEnfocado(false);
                }}
                onChangeText={(texto) => {
                  onChange(texto);
                  setConTexto(texto.length > 0);
                }}
                onFocus={() => setEnfocado(true)}
                placeholder="tucorreo@ejemplo.com"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="done"
                style={styles.campoTexto}
                value={value}
              />
              {enfocado || conTexto ? (
                <View
                  pointerEvents="none"
                  style={[styles.etiquetaFlotante, { backgroundColor: tema.superficie }]}
                >
                  <Text
                    style={[
                      styles.etiquetaFlotanteTexto,
                      { color: estadoCampo === 'error' ? tema.error : tema.primario },
                    ]}
                  >
                    Correo
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        />
        {errors.correo?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.correo.message}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: procesando, disabled: procesando || esperaActiva }}
        disabled={procesando || esperaActiva}
        onPress={() => void enviar()}
        style={({ pressed }) => [
          styles.botonPrincipal,
          (procesando || esperaActiva) && styles.botonDeshabilitado,
          pressed && !procesando && !esperaActiva && styles.botonPresionado,
        ]}
      >
        <Degradado fin={tema.heroFin} inicio={tema.heroInicio} medio={tema.primario} />
        {procesando ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
        <Text style={styles.botonPrincipalTexto}>{etiquetaBoton}</Text>
      </Pressable>
    </>
  );
}

type PasoCodigoProps = {
  correo: string;
  form: UseFormReturn<CodigoVerificacionForm>;
  procesando: boolean;
  esperaActiva: boolean;
  accionEnCurso: AccionRegistro | null;
  segundosParaReenviar?: number;
  puedeReenviar: boolean;
  verificar: () => void;
  reenviar: () => void;
  usarOtroCorreo: () => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

function PasoCodigo({
  correo,
  form,
  procesando,
  esperaActiva,
  accionEnCurso,
  segundosParaReenviar,
  puedeReenviar,
  verificar,
  reenviar,
  usarOtroCorreo,
  scrollRef,
}: PasoCodigoProps) {
  const [enfocado, setEnfocado] = useState(false);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const montadoRef = useRef(true);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  // Al escribir el código, sube el formulario para dejar visibles los botones.
  const mostrarAcciones = () => {
    requestAnimationFrame(() => scrollRef?.current?.scrollToEnd({ animated: true }));
    setTimeout(() => {
      if (montadoRef.current) scrollRef?.current?.scrollToEnd({ animated: true });
    }, 280);
  };
  const {
    control,
    formState: { errors },
  } = form;
  const etiquetaVerificar =
    accionEnCurso === 'confirmar' ? 'Verificando código…' : 'Verificar código';
  const etiquetaReenviar =
    accionEnCurso === 'reenviar'
      ? 'Enviando código…'
      : segundosParaReenviar !== undefined && segundosParaReenviar > 0
        ? `Reenviar en ${formatearTiempoEspera(segundosParaReenviar)}`
        : 'Reenviar código';
  const reenvioBloqueado = procesando || esperaActiva || !puedeReenviar;

  return (
    <>
      <Text accessibilityRole="header" style={styles.tituloPasoCentrado}>
        Revisa tu correo
      </Text>
      <Text style={styles.detallePasoCentrado}>
        Ingresa el código de 6 dígitos que enviamos a {correo}.
      </Text>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="codigo"
          render={({ field: { onBlur, onChange, value } }) => {
            const digitos = (value ?? '').padEnd(6, ' ').split('').slice(0, 6);
            return (
              <View style={styles.codigoGrupo}>
                <View style={styles.codigoCajas}>
                  {digitos.map((digito, indice) => {
                    const activa = enfocado && indice === Math.min((value ?? '').length, 5);
                    return (
                      <View
                        key={`casilla-${indice}`}
                        style={[
                          styles.codigoCaja,
                          activa && styles.codigoCajaActiva,
                          errors.codigo && styles.codigoCajaError,
                          procesando && styles.campoDeshabilitado,
                        ]}
                      >
                        <Text style={styles.codigoDigito}>{digito.trim()}</Text>
                      </View>
                    );
                  })}
                </View>
                <TextInput
                  accessibilityHint={errors.codigo?.message ?? 'Ingresa el código de 6 dígitos.'}
                  accessibilityLabel="Código de 6 dígitos"
                  accessibilityState={{ disabled: procesando }}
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
                  onChangeText={(texto) => {
                    const limpio = texto.replace(/\D/g, '').slice(0, 6);
                    onChange(limpio);
                  }}
                  onFocus={() => {
                    setEnfocado(true);
                    mostrarAcciones();
                  }}
                  returnKeyType="done"
                  style={styles.codigoOculto}
                  value={value}
                />
              </View>
            );
          }}
        />
        {errors.codigo?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.codigo.message}
          </Text>
        ) : null}
      </View>
      <Text style={styles.ayuda}>El código vence en 15 minutos.</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: procesando, disabled: procesando || esperaActiva }}
        disabled={procesando || esperaActiva}
        onPress={() => void verificar()}
        style={({ pressed }) => [
          styles.botonPrincipal,
          (procesando || esperaActiva) && styles.botonDeshabilitado,
          pressed && !procesando && !esperaActiva && styles.botonPresionado,
        ]}
      >
        <Degradado fin={tema.heroFin} inicio={tema.heroInicio} medio={tema.primario} />
        {procesando && accionEnCurso === 'confirmar' ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : null}
        <Text style={styles.botonPrincipalTexto}>{etiquetaVerificar}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: reenvioBloqueado }}
        disabled={reenvioBloqueado}
        onPress={() => void reenviar()}
        style={({ pressed }) => [
          styles.botonSecundario,
          pressed && !reenvioBloqueado && styles.presionado,
        ]}
      >
        {procesando && accionEnCurso === 'reenviar' ? (
          <ActivityIndicator color={tema.primario} size="small" />
        ) : null}
        <Text
          style={[
            styles.botonSecundarioTexto,
            reenvioBloqueado && styles.botonSecundarioTextoDeshabilitado,
          ]}
        >
          {etiquetaReenviar}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={procesando}
        onPress={usarOtroCorreo}
        style={({ pressed }) => [styles.botonSecundario, pressed && styles.presionado]}
      >
        <Text style={styles.botonSecundarioTexto}>Usar otro correo</Text>
      </Pressable>
    </>
  );
}

type PasoDatosProps = {
  correo: string;
  form: UseFormReturn<DatosRegistroForm>;
  procesando: boolean;
  esperaActiva: boolean;
  accionEnCurso: AccionRegistro | null;
  mostrarContrasena: boolean;
  mostrarConfirmarContrasena: boolean;
  alternarContrasena: () => void;
  alternarConfirmarContrasena: () => void;
  crearCuenta: () => void;
  cambiarCorreo: () => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

function PasoDatos({
  correo,
  form,
  procesando,
  esperaActiva,
  accionEnCurso,
  mostrarContrasena,
  mostrarConfirmarContrasena,
  alternarContrasena,
  alternarConfirmarContrasena,
  crearCuenta,
  cambiarCorreo,
  scrollRef,
}: PasoDatosProps) {
  const [campoEnfocado, setCampoEnfocado] = useState<keyof DatosRegistroForm | null>(null);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  // Al enfocar cualquier campo, desplaza el formulario para dejarlo visible
  // por encima del teclado. Se repite al mostrarse el teclado, porque en ese
  // momento el área visible recién se reduce.
  const nodoCampoRef = useRef<number | null>(null);
  const campoRef = useRef<keyof DatosRegistroForm | null>(null);

  const desplazarAlNodo = useCallback(
    (nodo: number) => {
      const desplazador = scrollRef?.current as unknown as
        | {
            scrollResponderScrollNativeHandleToKeyboard?: (
              tag: number,
              offset: number,
              animated: boolean,
            ) => void;
          }
        | null
        | undefined;
      desplazador?.scrollResponderScrollNativeHandleToKeyboard?.(nodo, 140, true);
    },
    [scrollRef],
  );

  const desplazarAlCampo = useCallback(
    (evento: { target?: unknown }, nombre: keyof DatosRegistroForm) => {
      campoRef.current = nombre;
      const nodo = evento.target ? findNodeHandle(evento.target as never) : null;
      nodoCampoRef.current = nodo ?? null;
      if (nodo) desplazarAlNodo(nodo);
    },
    [desplazarAlNodo],
  );

  useEffect(() => {
    const suscripcion = Keyboard.addListener('keyboardDidShow', () => {
      const campo = campoRef.current;
      const nodo = nodoCampoRef.current;
      if (!campo) return;
      if (nodo) setTimeout(() => desplazarAlNodo(nodo), 80);
      // Respaldo por si el teclado tapa los campos inferiores.
      if (campo === 'contrasena' || campo === 'confirmarContrasena') {
        setTimeout(() => scrollRef?.current?.scrollToEnd({ animated: true }), 140);
      } else if (campo === 'nombre') {
        setTimeout(() => scrollRef?.current?.scrollTo({ animated: true, y: 0 }), 140);
      } else {
        setTimeout(() => scrollRef?.current?.scrollTo({ animated: true, y: 70 }), 140);
      }
    });
    return () => suscripcion.remove();
  }, [desplazarAlNodo, scrollRef]);
  const {
    control,
    formState: { dirtyFields, errors, isValid },
    getFieldState,
    trigger,
    watch,
  } = form;
  const contrasena = watch('contrasena') ?? '';
  const negocio = watch('negocio') ?? '';
  const nombreValor = watch('nombre') ?? '';
  const confirmarValor = watch('confirmarContrasena') ?? '';
  const longitudNegocio = [...negocio].length;
  const etiquetaBoton = accionEnCurso === 'registrar' ? 'Creando cuenta…' : 'Crear cuenta';
  const negocioRef = useRef<ComponentRef<typeof TextInput>>(null);
  const contrasenaRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmarRef = useRef<ComponentRef<typeof TextInput>>(null);

  const etiquetaFlotante = (nombre: keyof DatosRegistroForm, texto: string, valor: string) =>
    campoEnfocado === nombre || valor.length > 0 ? (
      <View
        pointerEvents="none"
        style={[styles.etiquetaFlotante, { backgroundColor: tema.superficie }]}
      >
        <Text
          style={[
            styles.etiquetaFlotanteTexto,
            { color: errors[nombre] ? tema.error : tema.primario },
          ]}
        >
          {texto}
        </Text>
      </View>
    ) : null;

  useEffect(() => {
    if (getFieldState('confirmarContrasena').isDirty) {
      void trigger('confirmarContrasena');
    }
  }, [contrasena, getFieldState, trigger]);

  const estadoDe = (nombre: keyof DatosRegistroForm): EstadoCampo =>
    resolverEstadoCampo(
      procesando,
      Boolean(errors[nombre]),
      campoEnfocado === nombre,
      Boolean(dirtyFields[nombre]),
    );
  const estiloDe = (nombre: keyof DatosRegistroForm) => {
    const estadoCampo = estadoDe(nombre);
    return [
      estadoCampo === 'foco' && styles.campoFoco,
      estadoCampo === 'error' && styles.campoError,
      estadoCampo === 'exito' && styles.campoExito,
      estadoCampo === 'deshabilitado' && styles.campoDeshabilitado,
    ];
  };
  const iconoDe = (nombre: keyof DatosRegistroForm) => colorIconoGuia(estadoDe(nombre), tema);
  const desenfocar = (nombre: keyof DatosRegistroForm, onBlur: () => void) => {
    onBlur();
    setCampoEnfocado((actual) => (actual === nombre ? null : actual));
  };

  return (
    <>
      <Text accessibilityRole="header" style={styles.tituloPaso}>
        Completa tu cuenta
      </Text>
      <Text style={styles.detallePaso}>
        Tu correo ya está verificado. Completa los datos para crear la cuenta.
      </Text>

      <View style={styles.resumenCorreo}>
        <View style={styles.resumenTexto}>
          <Text style={styles.resumenEtiqueta}>Correo verificado</Text>
          <Text style={styles.resumenCorreoValor}>{correo}</Text>
        </View>
        <Pressable
          accessibilityLabel="Cambiar correo"
          accessibilityRole="button"
          onPress={cambiarCorreo}
          style={({ pressed }) => [styles.enlaceCambiar, pressed && styles.presionado]}
        >
          <Text style={styles.enlaceSecundario}>Cambiar</Text>
        </Pressable>
      </View>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="nombre"
          rules={{ validate: validarNombreRegistro }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('nombre')]}>
              <IconoUsuario color={iconoDe('nombre')} style={styles.iconoGuia} />
              <TextInput
                accessibilityHint={errors.nombre?.message ?? 'Ingresa tu nombre y apellido.'}
                accessibilityLabel="Nombre y apellido"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="words"
                editable={!procesando}
                onBlur={() => desenfocar('nombre', onBlur)}
                onChangeText={onChange}
                onFocus={(evento) => {
                  setCampoEnfocado('nombre');
                  desplazarAlCampo(evento, 'nombre');
                }}
                onSubmitEditing={() => negocioRef.current?.focus()}
                placeholder="Tu nombre y apellido"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="next"
                style={styles.campoTexto}
                value={value}
              />
              {etiquetaFlotante('nombre', 'Nombre', nombreValor)}
            </View>
          )}
        />
        {errors.nombre?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.nombre.message}
          </Text>
        ) : null}
      </View>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="negocio"
          rules={{ validate: validarNegocioRegistro }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('negocio')]}>
              <IconoNegocio color={iconoDe('negocio')} style={styles.iconoGuia} />
              <TextInput
                ref={negocioRef}
                accessibilityHint={errors.negocio?.message ?? 'Ingresa el nombre de tu negocio.'}
                accessibilityLabel="Nombre del negocio"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="words"
                editable={!procesando}
                onBlur={() => desenfocar('negocio', onBlur)}
                onChangeText={onChange}
                onFocus={(evento) => {
                  setCampoEnfocado('negocio');
                  desplazarAlCampo(evento, 'negocio');
                }}
                onSubmitEditing={() => contrasenaRef.current?.focus()}
                placeholder="Nombre de tu negocio"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="next"
                style={styles.campoTexto}
                value={value}
              />
              {etiquetaFlotante('negocio', 'Negocio', negocio)}
            </View>
          )}
        />
        {errors.negocio?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.negocio.message}
          </Text>
        ) : null}
        <Text
          accessibilityLabel={`${longitudNegocio} de 80 caracteres`}
          style={[styles.contador, longitudNegocio > 80 && styles.contadorError]}
        >
          {longitudNegocio}/80
        </Text>
      </View>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="contrasena"
          rules={{ validate: validarContrasenaRegistro }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('contrasena')]}>
              <IconoCandado color={iconoDe('contrasena')} style={styles.iconoGuia} />
              <TextInput
                ref={contrasenaRef}
                accessibilityHint={errors.contrasena?.message ?? 'Ingresa una contraseña segura.'}
                accessibilityLabel="Contraseña"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
                autoComplete="new-password"
                editable={!procesando}
                onBlur={() => desenfocar('contrasena', onBlur)}
                onChangeText={onChange}
                onFocus={(evento) => {
                  setCampoEnfocado('contrasena');
                  desplazarAlCampo(evento, 'contrasena');
                }}
                onSubmitEditing={() => confirmarRef.current?.focus()}
                placeholder="••••••••••••"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="next"
                secureTextEntry={!mostrarContrasena}
                style={[styles.campoTexto, styles.campoConOjo]}
                value={value}
              />
              <Pressable
                accessibilityLabel={
                  mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'
                }
                accessibilityRole="button"
                accessibilityState={{ disabled: procesando }}
                disabled={procesando}
                onPress={alternarContrasena}
                style={({ pressed }) => [styles.mostrar, pressed && styles.presionado]}
              >
                <IconoOjo
                  color={procesando ? tema.textoApagado : tema.primario}
                  tachado={mostrarContrasena}
                />
              </Pressable>
              {etiquetaFlotante('contrasena', 'Contraseña', contrasena)}
            </View>
          )}
        />
        {errors.contrasena?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.contrasena.message}
          </Text>
        ) : null}
      </View>

      <View style={styles.grupoCampo}>
        <Controller
          control={control}
          name="confirmarContrasena"
          rules={{
            validate: (valor, valores) => {
              if (valor.length === 0) return 'Confirma tu contraseña.';
              return valor === valores.contrasena || 'Las contraseñas no coinciden';
            },
          }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('confirmarContrasena')]}>
              <IconoCandado color={iconoDe('confirmarContrasena')} style={styles.iconoGuia} />
              <TextInput
                ref={confirmarRef}
                accessibilityHint={errors.confirmarContrasena?.message ?? 'Repite la contraseña.'}
                accessibilityLabel="Confirmar contraseña"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
                autoComplete="new-password"
                editable={!procesando}
                onBlur={() => desenfocar('confirmarContrasena', onBlur)}
                onChangeText={onChange}
                onFocus={(evento) => {
                  setCampoEnfocado('confirmarContrasena');
                  desplazarAlCampo(evento, 'confirmarContrasena');
                }}
                placeholder="••••••••••••"
                placeholderTextColor={tema.textoPlaceholder}
                returnKeyType="done"
                secureTextEntry={!mostrarConfirmarContrasena}
                style={[styles.campoTexto, styles.campoConOjo]}
                value={value}
              />
              <Pressable
                accessibilityLabel={
                  mostrarConfirmarContrasena
                    ? 'Ocultar confirmar contraseña'
                    : 'Mostrar confirmar contraseña'
                }
                accessibilityRole="button"
                accessibilityState={{ disabled: procesando }}
                disabled={procesando}
                onPress={alternarConfirmarContrasena}
                style={({ pressed }) => [styles.mostrar, pressed && styles.presionado]}
              >
                <IconoOjo
                  color={procesando ? tema.textoApagado : tema.primario}
                  tachado={mostrarConfirmarContrasena}
                />
              </Pressable>
              {etiquetaFlotante('confirmarContrasena', 'Confirmar', confirmarValor)}
            </View>
          )}
        />
        {errors.confirmarContrasena?.message ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
            {errors.confirmarContrasena.message}
          </Text>
        ) : null}
      </View>

      <View style={styles.reglas}>
        <Text style={styles.reglasTitulo}>Reglas de contraseña</Text>
        {REGLAS_CONTRASENA.map((regla) => {
          const cumplida = regla.cumple(contrasena);
          // RF-01 CA3: tras el envío se resaltan los requisitos que faltan.
          const faltante = Boolean(errors.contrasena) && !cumplida;
          return (
            <View
              accessible
              accessibilityLabel={`${regla.etiqueta}: ${cumplida ? 'cumplido' : 'pendiente'}`}
              key={regla.etiqueta}
              style={styles.reglaFila}
            >
              <View
                style={[
                  styles.reglaCirculo,
                  cumplida && styles.reglaCirculoCumplida,
                  faltante && styles.reglaCirculoFaltante,
                ]}
              >
                {cumplida ? <Text style={styles.reglaMarca}>✓</Text> : null}
              </View>
              <Text style={[styles.reglaTexto, faltante && styles.reglaTextoFaltante]}>
                {regla.etiqueta}
              </Text>
            </View>
          );
        })}
      </View>

      {/* RF-01 CA5: solo estructura técnica; RF-54 sigue pendiente de URLs y textos. */}
      <View style={styles.aceptaciones}>
        <Controller
          control={control}
          name="aceptaPolitica"
          rules={{
            validate: (valor) => valor || 'Debes aceptar la política de privacidad',
          }}
          render={({ field: { onChange, value } }) => (
            <Casilla
              deshabilitado={procesando}
              etiqueta="Acepto la política de privacidad"
              marcada={value}
              mensajeError={errors.aceptaPolitica?.message}
              onAlternar={() => onChange(!value)}
            />
          )}
        />
        <Controller
          control={control}
          name="aceptaTerminos"
          rules={{ validate: (valor) => valor || 'Debes aceptar los términos de uso' }}
          render={({ field: { onChange, value } }) => (
            <Casilla
              deshabilitado={procesando}
              etiqueta="Acepto los términos de uso"
              marcada={value}
              mensajeError={errors.aceptaTerminos?.message}
              onAlternar={() => onChange(!value)}
            />
          )}
        />
        <Controller
          control={control}
          name="declaraMayoriaEdad"
          rules={{ validate: (valor) => valor || 'Debes declarar que eres mayor de edad' }}
          render={({ field: { onChange, value } }) => (
            <Casilla
              deshabilitado={procesando}
              etiqueta="Declaro que soy mayor de edad"
              marcada={value}
              mensajeError={errors.declaraMayoriaEdad?.message}
              onAlternar={() => onChange(!value)}
            />
          )}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          busy: procesando,
          disabled: procesando || esperaActiva || !isValid,
        }}
        disabled={procesando || esperaActiva || !isValid}
        onPress={() => void crearCuenta()}
        style={({ pressed }) => [
          styles.botonPrincipal,
          (procesando || esperaActiva || !isValid) && styles.botonDeshabilitado,
          pressed && !procesando && !esperaActiva && isValid && styles.botonPresionado,
        ]}
      >
        <Degradado fin={tema.heroFin} inicio={tema.heroInicio} medio={tema.primario} />
        {procesando ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
        <Text style={styles.botonPrincipalTexto}>{etiquetaBoton}</Text>
      </Pressable>
    </>
  );
}

export function RegistroScreen({
  onExito,
  onIrLogin,
  onVolver,
  onSolicitarCodigo,
  onConfirmarCodigo,
  onRegistrar,
}: RegistroScreenProps) {
  const {
    accionEnCurso,
    alternarConfirmarContrasena,
    alternarContrasena,
    avisoSeguridad,
    correoVerificado,
    crearCuenta,
    detalleDatosInvalidos,
    enviarCorreo,
    estado,
    formCodigo,
    formCorreo,
    formDatos,
    mostrarConfirmarContrasena,
    mostrarContrasena,
    paso,
    puedeReenviar,
    reenviarCodigo,
    reintentarEnSegundos,
    segundosParaReenviar,
    usarOtroCorreo,
    verificarCodigo,
  } = useRegistroViewModel({
    onSolicitarCodigo,
    onConfirmarCodigo,
    onRegistrar,
    onExito,
  });
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [altoTeclado, setAltoTeclado] = useState(0);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const procesando = estado === 'procesando';
  const esperaActiva = reintentarEnSegundos !== undefined && reintentarEnSegundos > 0;
  const mensaje = obtenerMensaje(estado, paso, reintentarEnSegundos, detalleDatosInvalidos);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (paso === 'codigo') AccessibilityInfo.announceForAccessibility('Paso 2 de 3, Código');
    if (paso === 'datos') AccessibilityInfo.announceForAccessibility('Paso 3 de 3, Tus datos');
  }, [paso]);

  // En Android el teclado puede superponerse al contenido; se reserva su altura
  // para que el scroll alcance siempre el campo enfocado.
  useEffect(() => {
    const mostrar = Keyboard.addListener('keyboardDidShow', (evento) => {
      setAltoTeclado(evento.endCoordinates.height);
    });
    const ocultar = Keyboard.addListener('keyboardDidHide', () => setAltoTeclado(0));
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, []);

  const confirmarSalida = () => {
    if (paso === 'correo') {
      onVolver();
      return;
    }
    Alert.alert('¿Salir del registro?', 'Tendrás que verificar el correo de nuevo.', [
      { text: 'Seguir registrándome', style: 'cancel' },
      { text: 'Salir del registro', style: 'destructive', onPress: onVolver },
    ]);
  };

  const confirmarCambioCorreo = () => {
    Alert.alert('¿Cambiar de correo?', 'Tendrás que verificar el correo de nuevo.', [
      { text: 'Seguir registrándome', style: 'cancel' },
      { text: 'Cambiar correo', style: 'destructive', onPress: usarOtroCorreo },
    ]);
  };

  // Deslizar la pantalla hacia la derecha retrocede (o sale, con confirmación).
  // Se exige predominio horizontal para no robar el scroll vertical.
  const gestoVolver = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evento, gesto) =>
          Math.abs(gesto.dx) > 18 && Math.abs(gesto.dx) > Math.abs(gesto.dy) * 1.6,
        onPanResponderRelease: (_evento, gesto) => {
          if (gesto.dx <= 70) return;
          if (paso === 'correo') {
            onVolver();
            return;
          }
          Alert.alert('¿Salir del registro?', 'Tendrás que verificar el correo de nuevo.', [
            { text: 'Seguir registrándome', style: 'cancel' },
            { text: 'Salir del registro', style: 'destructive', onPress: onVolver },
          ]);
        },
      }),
    [onVolver, paso],
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <Halos />
      <OndasFondo animada />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.cabeceraFija}>
          <View style={styles.barraSuperior}>
            <Pressable
              accessibilityLabel="Volver"
              accessibilityRole="button"
              onPress={confirmarSalida}
              style={({ pressed }) => [styles.volverBoton, pressed && styles.presionado]}
            >
              <View style={styles.volverFlecha}>
                <IconoLinea color={tema.primario} nombre="chevron" size={20} />
              </View>
            </Pressable>
          </View>
          <Text accessibilityRole="header" style={styles.titulo}>
            Crear cuenta
          </Text>
          <RegistroProgreso paso={paso} />
        </View>

        <View style={styles.flex} {...gestoVolver.panHandlers}>
        <ScrollView
          contentContainerStyle={[
            styles.contenido,
            Platform.OS === 'android' && { paddingBottom: 140 + altoTeclado },
          ]}
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.tarjeta}>
            {avisoSeguridad ? (
              <View
                accessibilityLiveRegion="polite"
                style={[styles.mensaje, styles.mensajeInformacion]}
              >
                <Text style={styles.mensajeTitulo}>{avisoSeguridad}</Text>
              </View>
            ) : mensaje ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.mensaje,
                  mensaje.tono === 'exito' && styles.mensajeExito,
                  mensaje.tono === 'advertencia' && styles.mensajeAdvertencia,
                  mensaje.tono === 'informacion' && styles.mensajeInformacion,
                  mensaje.tono === 'error' && styles.mensajeError,
                ]}
              >
                <Text style={styles.mensajeTitulo}>{mensaje.titulo}</Text>
                {mensaje.detalle ? (
                  <Text style={styles.mensajeDetalle}>{mensaje.detalle}</Text>
                ) : null}
              </View>
            ) : null}

            {paso === 'codigo' && correoVerificado ? (
              <PasoCodigo
                accionEnCurso={accionEnCurso}
                correo={correoVerificado}
                esperaActiva={esperaActiva}
                form={formCodigo}
                puedeReenviar={puedeReenviar}
                procesando={procesando}
                reenviar={reenviarCodigo}
                segundosParaReenviar={segundosParaReenviar}
                scrollRef={scrollRef}
                usarOtroCorreo={usarOtroCorreo}
                verificar={verificarCodigo}
              />
            ) : paso === 'datos' && correoVerificado ? (
              <PasoDatos
                accionEnCurso={accionEnCurso}
                alternarConfirmarContrasena={alternarConfirmarContrasena}
                alternarContrasena={alternarContrasena}
                cambiarCorreo={confirmarCambioCorreo}
                correo={correoVerificado}
                crearCuenta={crearCuenta}
                esperaActiva={esperaActiva}
                form={formDatos}
                mostrarConfirmarContrasena={mostrarConfirmarContrasena}
                mostrarContrasena={mostrarContrasena}
                procesando={procesando}
                scrollRef={scrollRef}
              />
            ) : (
              <PasoCorreo
                accionEnCurso={accionEnCurso}
                enviar={enviarCorreo}
                esperaActiva={esperaActiva}
                form={formCorreo}
                procesando={procesando}
              />
            )}
          </View>

          {paso === 'correo' ? (
            <Pressable accessibilityRole="button" onPress={onIrLogin} style={styles.enlaceLogin}>
              <Text style={styles.enlaceLoginTexto}>¿Ya tienes cuenta? Inicia sesión</Text>
            </Pressable>
          ) : null}

          <Text style={styles.pie}>ClearCuent Merchant</Text>
        </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    flex: { flex: 1 },
  seguro: { backgroundColor: tema.fondo, flex: 1 },
  contenido: { flexGrow: 1, paddingBottom: 140, paddingHorizontal: 22, paddingTop: 8 },
  cabecera: { alignItems: 'center', marginBottom: 14 },
  cabeceraFija: { paddingBottom: 6, paddingHorizontal: 22, paddingTop: 6 },
  barraSuperior: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  volverBoton: {
    alignItems: 'center',
    backgroundColor: tema.vidrio,
    borderColor: tema.borde,
    borderRadius: 12,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  volverFlecha: { transform: [{ rotate: '180deg' }] },
  titulo: {
    color: tema.textoPrincipal,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 10,
    textAlign: 'center',
  },
  progreso: { marginTop: 14, width: '100%' },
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
    marginTop: 8,
    textAlign: 'center',
  },
  tarjeta: {
    backgroundColor: tema.superficieElevada,
    borderColor: tema.borde,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  mensaje: { borderRadius: 14, borderWidth: 1, marginBottom: 16, padding: 12 },
  mensajeError: { backgroundColor: tema.errorFondo, borderColor: tema.error },
  mensajeAdvertencia: {
    backgroundColor: tema.advertenciaFondo,
    borderColor: tema.advertencia,
  },
  mensajeExito: { backgroundColor: tema.exitoFondo, borderColor: tema.exito },
  mensajeInformacion: {
    backgroundColor: tema.informacionFondo,
    borderColor: tema.informacion,
  },
  mensajeTitulo: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  mensajeDetalle: { color: tema.textoSecundario, fontSize: 13, lineHeight: 19, marginTop: 4 },
  tituloPaso: {
    color: tema.textoPrincipal,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  tituloPasoCentrado: {
    color: tema.textoPrincipal,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginBottom: 6,
    textAlign: 'center',
  },
  detallePaso: {
    color: tema.textoSecundario,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 12,
  },
  detallePasoCentrado: {
    color: tema.textoSecundario,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 10,
    textAlign: 'center',
  },
  grupoCampo: { marginBottom: 8 },
  etiqueta: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  etiquetaFlotante: {
    borderRadius: 6,
    left: 16,
    paddingHorizontal: 6,
    position: 'absolute',
    top: -9,
    zIndex: 1,
  },
  etiquetaFlotanteTexto: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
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
  codigoDigito: { color: tema.textoPrincipal, fontSize: 20, fontWeight: '800' },
  codigoOculto: {
    bottom: 0,
    left: 0,
    opacity: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  campo: {
    alignItems: 'center',
    backgroundColor: tema.superficie,
    borderColor: tema.borde,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 54,
  },
  campoFoco: { borderColor: tema.primario, borderWidth: 1.5 },
  campoError: { borderColor: tema.error, borderWidth: 1.5 },
  campoExito: { borderColor: tema.exito, borderWidth: 1.5 },
  campoDeshabilitado: {
    backgroundColor: tema.superficieSecundaria,
    borderColor: tema.borde,
    borderWidth: 1,
  },
  iconoGuia: { marginLeft: 13, marginRight: 9 },
  campoTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 15, paddingVertical: 12 },
  campoConOjo: { paddingRight: 4 },
  campoCodigo: { letterSpacing: 4 },
  mostrar: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 5,
    minHeight: 44,
    minWidth: 44,
  },
  errorCampo: { color: tema.error, fontSize: 12, lineHeight: 17, marginTop: 6 },
  contador: {
    color: tema.textoSecundario,
    fontSize: 11,
    marginTop: 5,
    textAlign: 'right',
  },
  contadorError: { color: tema.error, fontWeight: '700' },
  ayuda: { color: tema.textoSecundario, fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  resumenCorreo: {
    alignItems: 'center',
    backgroundColor: tema.superficieSecundaria,
    borderColor: tema.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
    padding: 10,
  },
  resumenTexto: { flexShrink: 1, paddingRight: 10 },
  resumenEtiqueta: {
    color: tema.exito,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  resumenCorreoValor: { color: tema.textoPrincipal, fontSize: 14, marginTop: 3 },
  enlaceCambiar: { justifyContent: 'center', minHeight: 44, minWidth: 44 },
  enlaceSecundario: { color: tema.primario, fontSize: 13, fontWeight: '700' },
  reglas: {
    backgroundColor: tema.superficieElevada,
    borderColor: tema.borde,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    padding: 10,
  },
  reglasTitulo: {
    color: tema.textoPrincipal,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 9,
    textTransform: 'uppercase',
  },
  reglaFila: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 24 },
  reglaCirculo: {
    alignItems: 'center',
    borderColor: tema.borde,
    borderRadius: 8,
    borderWidth: 1.5,
    height: 16,
    justifyContent: 'center',
    width: 16,
  },
  reglaCirculoCumplida: { backgroundColor: tema.exitoFondo, borderColor: tema.exito },
  reglaCirculoFaltante: { borderColor: tema.error },
  reglaMarca: { color: tema.exito, fontSize: 11, fontWeight: '800' },
  reglaTexto: { color: tema.textoSecundario, fontSize: 12.5 },
  reglaTextoFaltante: { color: tema.error },
  aceptaciones: { marginBottom: 6 },
  casillaFila: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  casilla: {
    alignItems: 'center',
    backgroundColor: tema.superficieElevada,
    borderColor: tema.borde,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  casillaMarcada: { backgroundColor: tema.primario, borderColor: tema.primario },
  casillaMarca: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  casillaTexto: { color: tema.textoPrincipal, fontSize: 13.5, flexShrink: 1 },
  botonPrincipal: {
    alignItems: 'center',
    backgroundColor: tema.primario,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 52,
    overflow: 'hidden',
    paddingHorizontal: 18,
  },
  botonDeshabilitado: { backgroundColor: tema.textoApagado },
  botonPresionado: { backgroundColor: tema.textoPrincipal },
  botonPrincipalTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  botonSecundario: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  botonSecundarioTexto: { color: tema.primario, fontSize: 14, fontWeight: '700' },
  botonSecundarioTextoDeshabilitado: { color: tema.textoApagado },
  enlaceLogin: { alignItems: 'center', justifyContent: 'center', marginTop: 12, minHeight: 48 },
  enlaceLoginTexto: {
    color: tema.primario,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  pie: { color: tema.textoApagado, fontSize: 12, marginTop: 12, textAlign: 'center' },
  presionado: { opacity: 0.65 },
  });
}
