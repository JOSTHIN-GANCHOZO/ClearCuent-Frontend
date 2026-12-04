import { useEffect, useRef, useState } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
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
import { IconoNegocio } from '@/shared/components/IconoNegocio';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { IconoUsuario } from '@/shared/components/IconoUsuario';
import { colores } from '@/shared/theme/colores';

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

function colorIconoGuia(estado: EstadoCampo): string {
  switch (estado) {
    case 'deshabilitado':
      return colores.textoApagado;
    case 'error':
      return colores.error;
    case 'foco':
      return colores.primario;
    case 'exito':
      return colores.exito;
    default:
      return colores.textoSecundario;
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
  const indice = PASOS.findIndex((item) => item.id === paso);
  const actual = PASOS[indice];

  return (
    <View
      accessible
      accessibilityLabel={`Paso ${indice + 1} de 3, ${actual?.etiqueta ?? ''}`}
      style={styles.progreso}
    >
      <View style={styles.progresoFila}>
        {PASOS.map((item, posicion) => {
          const completado = posicion < indice;
          const esActual = posicion === indice;
          return (
            <View key={item.id} style={styles.progresoPaso}>
              <View
                style={[
                  styles.progresoHito,
                  completado && styles.progresoHitoCompletado,
                  esActual && styles.progresoHitoActual,
                ]}
              >
                <Text
                  style={[
                    styles.progresoNumero,
                    completado && styles.progresoNumeroCompletado,
                    esActual && styles.progresoNumeroActual,
                  ]}
                >
                  {completado ? '✓' : posicion + 1}
                </Text>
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
  const {
    control,
    formState: { errors },
  } = form;
  const estadoCampo = resolverEstadoCampo(procesando, Boolean(errors.correo), enfocado);
  const etiquetaBoton = accionEnCurso === 'solicitar' ? 'Enviando código…' : 'Enviar código';

  return (
    <>
      <Text accessibilityRole="header" style={styles.tituloPaso}>
        Primero, verifica tu correo
      </Text>
      <Text style={styles.detallePaso}>
        Te enviaremos un código para confirmar que el correo es tuyo.
      </Text>

      <View style={styles.grupoCampo}>
        <Text style={styles.etiqueta}>Correo</Text>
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
              <IconoCorreo color={colorIconoGuia(estadoCampo)} style={styles.iconoGuia} />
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
                onChangeText={onChange}
                onFocus={() => setEnfocado(true)}
                placeholder="tucorreo@ejemplo.com"
                placeholderTextColor={colores.textoSecundario}
                returnKeyType="done"
                style={styles.campoTexto}
                value={value}
              />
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
        {procesando ? <ActivityIndicator color={colores.superficie} size="small" /> : null}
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
}: PasoCodigoProps) {
  const [enfocado, setEnfocado] = useState(false);
  const {
    control,
    formState: { errors },
  } = form;
  const estadoCampo = resolverEstadoCampo(procesando, Boolean(errors.codigo), enfocado);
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
      <Text accessibilityRole="header" style={styles.tituloPaso}>
        Revisa tu correo
      </Text>
      <Text style={styles.detallePaso}>
        Ingresa el código de 6 dígitos que enviamos a {correo}.
      </Text>

      <View style={styles.grupoCampo}>
        <Text style={styles.etiqueta}>Código de 6 dígitos</Text>
        <Controller
          control={control}
          name="codigo"
          render={({ field: { onBlur, onChange, value } }) => (
            <View
              style={[
                styles.campo,
                estadoCampo === 'foco' && styles.campoFoco,
                estadoCampo === 'error' && styles.campoError,
                estadoCampo === 'deshabilitado' && styles.campoDeshabilitado,
              ]}
            >
              <IconoCandado color={colorIconoGuia(estadoCampo)} style={styles.iconoGuia} />
              <TextInput
                accessibilityHint={errors.codigo?.message ?? 'Ingresa el código de 6 dígitos.'}
                accessibilityLabel="Código de 6 dígitos"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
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
                placeholder="000000"
                placeholderTextColor={colores.textoSecundario}
                returnKeyType="done"
                style={[styles.campoTexto, styles.campoCodigo]}
                value={value}
              />
            </View>
          )}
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
        {procesando && accionEnCurso === 'confirmar' ? (
          <ActivityIndicator color={colores.superficie} size="small" />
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
          <ActivityIndicator color={colores.primario} size="small" />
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
}: PasoDatosProps) {
  const [campoEnfocado, setCampoEnfocado] = useState<keyof DatosRegistroForm | null>(null);
  const {
    control,
    formState: { dirtyFields, errors, isValid },
    getFieldState,
    trigger,
    watch,
  } = form;
  const contrasena = watch('contrasena') ?? '';
  const negocio = watch('negocio') ?? '';
  const longitudNegocio = [...negocio].length;
  const etiquetaBoton = accionEnCurso === 'registrar' ? 'Creando cuenta…' : 'Crear cuenta';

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
  const iconoDe = (nombre: keyof DatosRegistroForm) => colorIconoGuia(estadoDe(nombre));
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
        <Text style={styles.etiqueta}>Nombre y apellido</Text>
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
                onFocus={() => setCampoEnfocado('nombre')}
                placeholder="Tu nombre y apellido"
                placeholderTextColor={colores.textoSecundario}
                returnKeyType="next"
                style={styles.campoTexto}
                value={value}
              />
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
        <Text style={styles.etiqueta}>Nombre del negocio</Text>
        <Controller
          control={control}
          name="negocio"
          rules={{ validate: validarNegocioRegistro }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('negocio')]}>
              <IconoNegocio color={iconoDe('negocio')} style={styles.iconoGuia} />
              <TextInput
                accessibilityHint={errors.negocio?.message ?? 'Ingresa el nombre de tu negocio.'}
                accessibilityLabel="Nombre del negocio"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="words"
                editable={!procesando}
                onBlur={() => desenfocar('negocio', onBlur)}
                onChangeText={onChange}
                onFocus={() => setCampoEnfocado('negocio')}
                placeholder="Nombre de tu negocio"
                placeholderTextColor={colores.textoSecundario}
                returnKeyType="next"
                style={styles.campoTexto}
                value={value}
              />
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
        <Text style={styles.etiqueta}>Contraseña</Text>
        <Controller
          control={control}
          name="contrasena"
          rules={{ validate: validarContrasenaRegistro }}
          render={({ field: { onBlur, onChange, value } }) => (
            <View style={[styles.campo, estiloDe('contrasena')]}>
              <IconoCandado color={iconoDe('contrasena')} style={styles.iconoGuia} />
              <TextInput
                accessibilityHint={errors.contrasena?.message ?? 'Ingresa una contraseña segura.'}
                accessibilityLabel="Contraseña"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
                autoComplete="new-password"
                editable={!procesando}
                onBlur={() => desenfocar('contrasena', onBlur)}
                onChangeText={onChange}
                onFocus={() => setCampoEnfocado('contrasena')}
                placeholder="••••••••••••"
                placeholderTextColor={colores.textoSecundario}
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
                  color={procesando ? colores.textoApagado : colores.primario}
                  tachado={mostrarContrasena}
                />
              </Pressable>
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
        <Text style={styles.etiqueta}>Confirmar contraseña</Text>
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
                accessibilityHint={errors.confirmarContrasena?.message ?? 'Repite la contraseña.'}
                accessibilityLabel="Confirmar contraseña"
                accessibilityState={{ disabled: procesando }}
                autoCapitalize="none"
                autoComplete="new-password"
                editable={!procesando}
                onBlur={() => desenfocar('confirmarContrasena', onBlur)}
                onChangeText={onChange}
                onFocus={() => setCampoEnfocado('confirmarContrasena')}
                placeholder="••••••••••••"
                placeholderTextColor={colores.textoSecundario}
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
                  color={procesando ? colores.textoApagado : colores.primario}
                  tachado={mostrarConfirmarContrasena}
                />
              </Pressable>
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
        {procesando ? <ActivityIndicator color={colores.superficie} size="small" /> : null}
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
  const procesando = estado === 'procesando';
  const esperaActiva = reintentarEnSegundos !== undefined && reintentarEnSegundos > 0;
  const mensaje = obtenerMensaje(estado, paso, reintentarEnSegundos, detalleDatosInvalidos);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (paso === 'codigo') AccessibilityInfo.announceForAccessibility('Paso 2 de 3, Código');
    if (paso === 'datos') AccessibilityInfo.announceForAccessibility('Paso 3 de 3, Tus datos');
  }, [paso]);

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

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.contenido}
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.cabecera}>
            <View style={styles.barraSuperior}>
              <Pressable
                accessibilityLabel="Volver"
                accessibilityRole="button"
                onPress={confirmarSalida}
                style={({ pressed }) => [styles.volver, pressed && styles.presionado]}
              >
                <Text style={styles.volverTexto}>‹ Volver</Text>
              </Pressable>
            </View>
            <Text accessibilityRole="header" style={styles.titulo}>
              Crear cuenta
            </Text>
            <RegistroProgreso paso={paso} />
          </View>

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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  seguro: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 28 },
  cabecera: { alignItems: 'center', marginBottom: 22 },
  barraSuperior: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  volver: { justifyContent: 'center', minHeight: 44, paddingRight: 12 },
  volverTexto: { color: colores.primario, fontSize: 14, fontWeight: '700' },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 14,
    textAlign: 'center',
  },
  progreso: { marginTop: 16, width: '100%' },
  progresoFila: { alignItems: 'flex-start', flexDirection: 'row', gap: 6 },
  progresoPaso: { alignItems: 'center', flex: 1, gap: 5 },
  progresoHito: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 12,
    borderWidth: 1.5,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  progresoHitoCompletado: {
    backgroundColor: colores.fondoSuave,
    borderColor: colores.exito,
  },
  progresoHitoActual: { backgroundColor: colores.primario, borderColor: colores.primario },
  progresoNumero: { color: colores.textoSecundario, fontSize: 12, fontWeight: '800' },
  progresoNumeroCompletado: { color: colores.exito },
  progresoNumeroActual: { color: colores.superficie },
  progresoTexto: { color: colores.textoSecundario, fontSize: 11.5, textAlign: 'center' },
  progresoTextoCompletado: { color: colores.exito },
  progresoTextoActual: { color: colores.primario, fontWeight: '700' },
  progresoDetalle: {
    color: colores.textoSecundario,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  mensaje: { borderRadius: 14, borderWidth: 1, marginBottom: 16, padding: 12 },
  mensajeError: { backgroundColor: colores.errorFondo, borderColor: colores.error },
  mensajeAdvertencia: {
    backgroundColor: colores.advertenciaFondo,
    borderColor: colores.advertencia,
  },
  mensajeExito: { backgroundColor: colores.exitoFondo, borderColor: colores.exito },
  mensajeInformacion: {
    backgroundColor: colores.informacionFondo,
    borderColor: colores.informacion,
  },
  mensajeTitulo: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  mensajeDetalle: { color: colores.textoSecundario, fontSize: 13, lineHeight: 19, marginTop: 4 },
  tituloPaso: {
    color: colores.verdeProfundo,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  detallePaso: {
    color: colores.textoSecundario,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 18,
  },
  grupoCampo: { marginBottom: 14 },
  etiqueta: { color: colores.textoPrincipal, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  campo: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
  },
  campoFoco: { borderColor: colores.primario, borderWidth: 1.5 },
  campoError: { borderColor: colores.error, borderWidth: 1.5 },
  campoExito: { borderColor: colores.exito, borderWidth: 1.5 },
  campoDeshabilitado: {
    backgroundColor: colores.superficieSecundaria,
    borderColor: colores.borde,
    borderWidth: 1,
  },
  iconoGuia: { marginLeft: 13, marginRight: 9 },
  campoTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 15, paddingVertical: 12 },
  campoConOjo: { paddingRight: 4 },
  campoCodigo: { letterSpacing: 4 },
  mostrar: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 5,
    minHeight: 44,
    minWidth: 44,
  },
  errorCampo: { color: colores.error, fontSize: 12, lineHeight: 17, marginTop: 6 },
  contador: {
    color: colores.textoSecundario,
    fontSize: 11,
    marginTop: 5,
    textAlign: 'right',
  },
  contadorError: { color: colores.error, fontWeight: '700' },
  ayuda: { color: colores.textoSecundario, fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  resumenCorreo: {
    alignItems: 'center',
    backgroundColor: colores.superficieSecundaria,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    padding: 12,
  },
  resumenTexto: { flexShrink: 1, paddingRight: 10 },
  resumenEtiqueta: {
    color: colores.exito,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  resumenCorreoValor: { color: colores.textoPrincipal, fontSize: 14, marginTop: 3 },
  enlaceCambiar: { justifyContent: 'center', minHeight: 44, minWidth: 44 },
  enlaceSecundario: { color: colores.primario, fontSize: 13, fontWeight: '700' },
  reglas: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    padding: 13,
  },
  reglasTitulo: {
    color: colores.verdeProfundo,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 9,
    textTransform: 'uppercase',
  },
  reglaFila: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 24 },
  reglaCirculo: {
    alignItems: 'center',
    borderColor: colores.borde,
    borderRadius: 8,
    borderWidth: 1.5,
    height: 16,
    justifyContent: 'center',
    width: 16,
  },
  reglaCirculoCumplida: { backgroundColor: colores.fondoSuave, borderColor: colores.exito },
  reglaCirculoFaltante: { borderColor: colores.error },
  reglaMarca: { color: colores.exito, fontSize: 11, fontWeight: '800' },
  reglaTexto: { color: colores.textoSecundario, fontSize: 12.5 },
  reglaTextoFaltante: { color: colores.error },
  aceptaciones: { marginBottom: 6 },
  casillaFila: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  casilla: {
    alignItems: 'center',
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  casillaMarcada: { backgroundColor: colores.primario, borderColor: colores.primario },
  casillaMarca: { color: colores.superficie, fontSize: 14, fontWeight: '800' },
  casillaTexto: { color: colores.textoPrincipal, fontSize: 13.5, flexShrink: 1 },
  botonPrincipal: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  botonDeshabilitado: { backgroundColor: colores.textoApagado },
  botonPresionado: { backgroundColor: colores.verdeProfundo },
  botonPrincipalTexto: { color: colores.superficie, fontSize: 15, fontWeight: '800' },
  botonSecundario: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  botonSecundarioTexto: { color: colores.primario, fontSize: 14, fontWeight: '700' },
  botonSecundarioTextoDeshabilitado: { color: colores.textoApagado },
  enlaceLogin: { alignItems: 'center', justifyContent: 'center', marginTop: 12, minHeight: 48 },
  enlaceLoginTexto: {
    color: colores.primario,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  pie: { color: colores.textoApagado, fontSize: 12, marginTop: 12, textAlign: 'center' },
  presionado: { opacity: 0.65 },
});
