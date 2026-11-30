import { useState } from 'react';
import { Controller } from 'react-hook-form';
import {
  ActivityIndicator,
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

import {
  type EstadoRegistroUi,
  useRegistroViewModel,
} from '@/features/cuenta/hooks/useRegistroViewModel';
import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { REGLAS_CONTRASENA } from '@/features/cuenta/schemas/registro.schema';
import type { ResultadoRegistro } from '@/services/auth.service';
import { IconoCandado } from '@/shared/components/IconoCandado';
import { IconoCorreo } from '@/shared/components/IconoCorreo';
import { IconoNegocio } from '@/shared/components/IconoNegocio';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { IconoUsuario } from '@/shared/components/IconoUsuario';
import { LogoClearCuent } from '@/shared/components/LogoClearCuent';
import { colores } from '@/shared/theme/colores';

type RegistroScreenProps = {
  onExito: () => void;
  onIrLogin: () => void;
  onRegistrar: (datos: RegistroForm) => Promise<ResultadoRegistro>;
};

// RF-01 CA2: los conflictos se explican sin revelar datos de la cuenta existente.
const MENSAJES: Partial<
  Record<EstadoRegistroUi, { titulo: string; detalle?: string; advertencia?: boolean }>
> = {
  correoYaRegistrado: { titulo: 'Ya existe una cuenta con ese correo' },
  tokenExpoEnUso: {
    titulo: 'No pudimos crear la cuenta en este dispositivo',
    detalle: 'Inténtalo de nuevo.',
  },
  dispositivoEnUso: {
    titulo: 'No pudimos crear la cuenta en este dispositivo',
    detalle: 'Inténtalo nuevamente más tarde.',
  },
  datosInvalidos: { titulo: 'Revisa los datos ingresados' },
  sinConexion: {
    titulo: 'Crear cuenta requiere conexión a internet',
    detalle: 'Conéctate e inténtalo de nuevo.',
    advertencia: true,
  },
  limiteSolicitudes: {
    titulo: 'Demasiadas solicitudes. Intenta nuevamente más tarde',
    advertencia: true,
  },
  bloqueado: {
    titulo: 'Registro bloqueado temporalmente',
    detalle: 'Intenta nuevamente más tarde.',
    advertencia: true,
  },
  errorTecnico: { titulo: 'No pudimos completar la solicitud. Intenta nuevamente más tarde' },
};

type EstadoCampo = 'reposo' | 'foco' | 'error' | 'deshabilitado';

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

function colorIconoGuia(estado: EstadoCampo): string {
  switch (estado) {
    case 'deshabilitado':
      return colores.textoApagado;
    case 'error':
      return colores.error;
    case 'foco':
      return colores.primario;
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

export function RegistroScreen({ onExito, onIrLogin, onRegistrar }: RegistroScreenProps) {
  const {
    alternarContrasena,
    alternarConfirmarContrasena,
    control,
    detalleDatosInvalidos,
    enviar,
    estado,
    formState: { errors },
    mostrarContrasena,
    mostrarConfirmarContrasena,
    reintentarEnSegundos,
    watch,
  } = useRegistroViewModel({ onRegistrar, onExito });
  const [campoEnfocado, setCampoEnfocado] = useState<keyof RegistroForm | null>(null);
  const procesando = estado === 'procesando';
  const esperaActiva = reintentarEnSegundos !== undefined && reintentarEnSegundos > 0;
  const contrasena = watch('contrasena') ?? '';
  const mensajeBase = MENSAJES[estado];
  const mensajeConDetalle =
    mensajeBase && estado === 'datosInvalidos' && detalleDatosInvalidos
      ? { ...mensajeBase, detalle: detalleDatosInvalidos }
      : mensajeBase;
  const mensaje =
    mensajeConDetalle && reintentarEnSegundos !== undefined
      ? {
          ...mensajeConDetalle,
          detalle: `Podrás intentarlo nuevamente en ${formatearTiempoEspera(reintentarEnSegundos)}.`,
        }
      : mensajeConDetalle;

  const estadoDe = (nombre: keyof RegistroForm): EstadoCampo =>
    resolverEstadoCampo(procesando, Boolean(errors[nombre]), campoEnfocado === nombre);
  const estiloDe = (nombre: keyof RegistroForm) => {
    const estadoCampo = estadoDe(nombre);
    return [
      estadoCampo === 'foco' && styles.campoFoco,
      estadoCampo === 'error' && styles.campoError,
      estadoCampo === 'deshabilitado' && styles.campoDeshabilitado,
    ];
  };
  const iconoDe = (nombre: keyof RegistroForm) => colorIconoGuia(estadoDe(nombre));
  const desenfocar = (nombre: keyof RegistroForm, onBlur: () => void) => {
    onBlur();
    setCampoEnfocado((actual) => (actual === nombre ? null : actual));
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
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.cabecera}>
            <View style={styles.marcaFila}>
              <LogoClearCuent compacto />
              <View style={styles.chip}>
                <Text style={styles.chipTexto}>MERCHANT</Text>
              </View>
            </View>
            <Text accessibilityRole="header" style={styles.titulo}>
              Crea tu cuenta
            </Text>
            <Text style={styles.subtitulo}>
              Registra tu negocio para empezar con ClearCuent.
            </Text>
          </View>

          <View style={styles.tarjeta}>
            {mensaje ? (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.mensaje,
                  mensaje.advertencia ? styles.mensajeAdvertencia : styles.mensajeError,
                ]}
              >
                <Text style={styles.mensajeTitulo}>{mensaje.titulo}</Text>
                {mensaje.detalle ? <Text style={styles.mensajeDetalle}>{mensaje.detalle}</Text> : null}
              </View>
            ) : null}

            <View style={styles.grupoCampo}>
              <Text style={styles.etiqueta}>Nombre</Text>
              <Controller
                control={control}
                name="nombre"
                render={({ field: { onBlur, onChange, value } }) => (
                  <View style={[styles.campo, estiloDe('nombre')]}>
                    <IconoUsuario color={iconoDe('nombre')} style={styles.iconoGuia} />
                    <TextInput
                      accessibilityHint={errors.nombre?.message ?? 'Ingresa tu nombre.'}
                      accessibilityLabel="Nombre"
                      accessibilityState={{ disabled: procesando }}
                      autoCapitalize="words"
                      editable={!procesando}
                      onBlur={() => desenfocar('nombre', onBlur)}
                      onChangeText={onChange}
                      onFocus={() => setCampoEnfocado('nombre')}
                      placeholder="Tu nombre"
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
                render={({ field: { onBlur, onChange, value } }) => (
                  <View style={[styles.campo, estiloDe('negocio')]}>
                    <IconoNegocio color={iconoDe('negocio')} style={styles.iconoGuia} />
                    <TextInput
                      accessibilityHint={
                        errors.negocio?.message ?? 'Ingresa el nombre de tu negocio.'
                      }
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
            </View>

            <View style={styles.grupoCampo}>
              <Text style={styles.etiqueta}>Correo electrónico</Text>
              <Controller
                control={control}
                name="correo"
                render={({ field: { onBlur, onChange, value } }) => (
                  <View style={[styles.campo, estiloDe('correo')]}>
                    <IconoCorreo color={iconoDe('correo')} style={styles.iconoGuia} />
                    <TextInput
                      accessibilityHint={
                        errors.correo?.message ?? 'Ingresa el correo de tu negocio.'
                      }
                      accessibilityLabel="Correo electrónico"
                      accessibilityState={{ disabled: procesando }}
                      autoCapitalize="none"
                      autoComplete="email"
                      editable={!procesando}
                      inputMode="email"
                      onBlur={() => desenfocar('correo', onBlur)}
                      onChangeText={onChange}
                      onFocus={() => setCampoEnfocado('correo')}
                      placeholder="tucorreo@ejemplo.com"
                      placeholderTextColor={colores.textoSecundario}
                      returnKeyType="next"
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

            <View style={styles.grupoCampo}>
              <Text style={styles.etiqueta}>Contraseña</Text>
              <Controller
                control={control}
                name="contrasena"
                render={({ field: { onBlur, onChange, value } }) => (
                  <View style={[styles.campo, estiloDe('contrasena')]}>
                    <IconoCandado color={iconoDe('contrasena')} style={styles.iconoGuia} />
                    <TextInput
                      accessibilityHint={
                        errors.contrasena?.message ?? 'Ingresa una contraseña segura.'
                      }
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
                render={({ field: { onBlur, onChange, value } }) => (
                  <View style={[styles.campo, estiloDe('confirmarContrasena')]}>
                    <IconoCandado
                      color={iconoDe('confirmarContrasena')}
                      style={styles.iconoGuia}
                    />
                    <TextInput
                      accessibilityHint={
                        errors.confirmarContrasena?.message ?? 'Repite la contraseña.'
                      }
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
              <Text style={styles.botonPrincipalTexto}>
                {procesando ? 'Creando cuenta…' : 'Crear cuenta'}
              </Text>
            </Pressable>
          </View>

          <Pressable accessibilityRole="button" onPress={onIrLogin} style={styles.enlaceLogin}>
            <Text style={styles.enlaceLoginTexto}>¿Ya tienes cuenta? Inicia sesión</Text>
          </Pressable>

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
  marcaFila: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  chip: {
    backgroundColor: colores.superficieSecundaria,
    borderColor: colores.borde,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  chipTexto: { color: colores.primario, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 18,
    textAlign: 'center',
  },
  subtitulo: {
    color: colores.textoSecundario,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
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
  mensajeTitulo: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  mensajeDetalle: { color: colores.textoSecundario, fontSize: 13, lineHeight: 19, marginTop: 4 },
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
  campoDeshabilitado: {
    backgroundColor: colores.superficieSecundaria,
    borderColor: colores.borde,
    borderWidth: 1,
  },
  iconoGuia: { marginLeft: 13, marginRight: 9 },
  campoTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 15, paddingVertical: 12 },
  campoConOjo: { paddingRight: 4 },
  mostrar: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 5,
    minHeight: 44,
    minWidth: 44,
  },
  errorCampo: { color: colores.error, fontSize: 12, lineHeight: 17, marginTop: 6 },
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
    minHeight: 52,
    marginTop: 12,
    paddingHorizontal: 18,
  },
  botonDeshabilitado: { backgroundColor: colores.textoApagado },
  botonPresionado: { backgroundColor: colores.verdeProfundo },
  botonPrincipalTexto: { color: colores.superficie, fontSize: 15, fontWeight: '800' },
  enlaceLogin: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 12 },
  enlaceLoginTexto: { color: colores.primario, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  pie: { color: colores.textoApagado, fontSize: 12, marginTop: 12, textAlign: 'center' },
  presionado: { opacity: 0.65 },
});
