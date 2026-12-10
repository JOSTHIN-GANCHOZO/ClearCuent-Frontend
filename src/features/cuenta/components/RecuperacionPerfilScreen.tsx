import { useEffect, useMemo, useRef } from 'react';
import { Controller } from 'react-hook-form';
import {
  AccessibilityInfo,
  findNodeHandle,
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
  type AvisoRecuperacionPerfil,
  useRecuperacionPerfilViewModel,
} from '@/features/cuenta/hooks/useRecuperacionPerfilViewModel';
import { IconoCandado } from '@/shared/components/IconoCandado';
import { IconoOjo } from '@/shared/components/IconoOjo';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type RecuperacionPerfilScreenProps = {
  onExito: () => void;
  onPerfilValido?: () => void;
  onVolver: () => void;
};

const MENSAJES: Record<
  Exclude<AvisoRecuperacionPerfil, 'espera'>,
  { titulo: string; detalle: string }
> = {
  credencialesIncorrectas: {
    titulo: 'No pudimos verificar la cuenta',
    detalle: 'Revisa la contraseña e inténtalo de nuevo.',
  },
  sinConexion: {
    titulo: 'Necesitas conexión',
    detalle: 'Conéctate a internet para verificar esta cuenta y vuelve a intentarlo.',
  },
  errorGuardado: {
    titulo: 'No pudimos guardar tu perfil',
    detalle: 'Tu sesión sigue protegida. Vuelve a intentarlo.',
  },
  errorRecuperable: {
    titulo: 'No pudimos recuperar tu perfil',
    detalle: 'Tus datos siguen bloqueados. Vuelve a intentarlo.',
  },
};

function formatearDuracion(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  if (minutos === 0) return `${resto} segundos`;
  if (resto === 0) return `${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  return `${minutos} min ${resto} s`;
}

export function RecuperacionPerfilScreen({
  onExito,
  onPerfilValido = onExito,
  onVolver,
}: RecuperacionPerfilScreenProps) {
  const {
    alternarContrasena,
    control,
    enviar,
    envioBloqueado,
    estado,
    formState: { errors },
    mostrarContrasena,
  } = useRecuperacionPerfilViewModel({ onExito, onPerfilValido });
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const tituloRef = useRef<number | null | undefined>(null);
  const procesando = estado.tipo === 'comprobando' || estado.tipo === 'recuperando';

  useEffect(() => {
    if (!procesando && tituloRef.current) {
      AccessibilityInfo.setAccessibilityFocus(tituloRef.current);
    }
  }, [estado.tipo, procesando]);

  useEffect(() => {
    if (
      estado.tipo === 'formulario' &&
      estado.aviso === 'espera' &&
      estado.segundosRestantes === 0
    ) {
      AccessibilityInfo.announceForAccessibility('Ya puedes volver a intentarlo');
    }
  }, [estado]);

  const aviso =
    estado.tipo === 'formulario' && estado.aviso && estado.aviso !== 'espera'
      ? MENSAJES[estado.aviso]
      : estado.tipo === 'formulario' && estado.aviso === 'espera'
        ? estado.segundosRestantes === undefined
          ? {
              titulo: 'No puedes intentarlo ahora',
              detalle: 'Vuelve a intentarlo más tarde.',
            }
          : {
              titulo: 'Espera para intentarlo de nuevo',
              detalle:
                estado.segundosRestantes > 0
                  ? `Podrás intentarlo de nuevo en ${formatearDuracion(estado.segundosRestantes)}.`
                  : 'Ya puedes volver a intentarlo.',
            }
        : undefined;

  const textoBoton =
    estado.tipo === 'formulario' && estado.aviso === 'credencialesIncorrectas'
      ? 'Intentar de nuevo'
      : estado.tipo === 'formulario' &&
          (estado.aviso === 'sinConexion' ||
            estado.aviso === 'errorGuardado' ||
            estado.aviso === 'errorRecuperable')
        ? 'Reintentar'
        : 'Verificar y recuperar';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.contenido}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable accessibilityRole="button" onPress={onVolver} style={styles.volver}>
            <Text style={styles.volverTexto}>‹ Volver</Text>
          </Pressable>

          {estado.tipo === 'comprobando' || estado.tipo === 'recuperando' ? (
            <View accessibilityState={{ busy: true }} style={styles.estadoCentrado}>
              <View accessibilityElementsHidden style={styles.marcaEstatica} />
              <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.titulo}>
                {estado.tipo === 'comprobando'
                  ? 'Comprobando tu sesión'
                  : 'Recuperando tu perfil'}
              </Text>
              <Text style={styles.detalle}>
                {estado.tipo === 'comprobando'
                  ? 'Esto tomará solo un momento.'
                  : 'Mantén ClearCuent abierto.'}
              </Text>
            </View>
          ) : estado.tipo === 'renovacionFallida' || estado.tipo === 'noElegible' ? (
            <View style={styles.estadoCentrado}>
              <Text
                accessibilityRole="header"
                ref={(elemento) => {
                  tituloRef.current = findNodeHandle(elemento);
                }}
                style={styles.titulo}
              >
                {estado.tipo === 'renovacionFallida'
                  ? 'No pudimos comprobar tu sesión'
                  : 'No pudimos recuperar tu perfil'}
              </Text>
              <Text style={styles.detalle}>
                {estado.tipo === 'renovacionFallida'
                  ? 'Tu perfil sigue bloqueado. Continúa con el procedimiento seguro indicado por ClearCuent.'
                  : 'Este procedimiento no está disponible mientras exista otro proceso seguro en curso.'}
              </Text>
            </View>
          ) : (
            <View style={styles.formulario}>
              <Text
                accessibilityRole="header"
                ref={(elemento) => {
                  tituloRef.current = findNodeHandle(elemento);
                }}
                style={styles.titulo}
              >
                Recuperar perfil
              </Text>
              <Text style={styles.detalle}>
                Ingresa la contraseña de esta sesión para recuperar tu perfil en este dispositivo.
              </Text>

              {aviso ? (
                <View accessibilityLiveRegion="polite" style={styles.aviso}>
                  <Text style={styles.avisoTitulo}>{aviso.titulo}</Text>
                  <Text style={styles.avisoDetalle}>{aviso.detalle}</Text>
                </View>
              ) : null}

              <Text style={styles.etiqueta}>Contraseña</Text>
              <View style={[styles.campo, errors.contrasena && styles.campoError]}>
                <IconoCandado color={errors.contrasena ? tema.error : tema.textoSecundario} />
                <Controller
                  control={control}
                  name="contrasena"
                  render={({ field: { onBlur, onChange, value } }) => (
                    <TextInput
                      accessibilityLabel="Contraseña"
                      accessibilityState={{ disabled: envioBloqueado }}
                      accessibilityValue={
                        errors.contrasena?.message
                          ? { text: `Error: ${errors.contrasena.message}` }
                          : undefined
                      }
                      autoCapitalize="none"
                      autoComplete="current-password"
                      editable={!envioBloqueado}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      placeholder="Ingresa tu contraseña"
                      placeholderTextColor={tema.textoPlaceholder}
                      secureTextEntry={!mostrarContrasena}
                      style={styles.entrada}
                      value={value}
                    />
                  )}
                />
                <Pressable
                  accessibilityLabel={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: envioBloqueado }}
                  disabled={envioBloqueado}
                  onPress={alternarContrasena}
                  style={styles.mostrar}
                >
                  <IconoOjo
                    color={envioBloqueado ? tema.textoApagado : tema.primario}
                    tachado={mostrarContrasena}
                  />
                </Pressable>
              </View>
              {errors.contrasena?.message ? (
                <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>
                  {errors.contrasena.message}
                </Text>
              ) : null}
              <Text style={styles.ayuda}>No guardaremos tu contraseña.</Text>

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: envioBloqueado }}
                disabled={envioBloqueado}
                onPress={() => void enviar()}
                style={({ pressed }) => [
                  styles.boton,
                  envioBloqueado && styles.botonDeshabilitado,
                  pressed && !envioBloqueado && styles.botonPresionado,
                ]}
              >
                <Text style={[styles.botonTexto, envioBloqueado && styles.botonTextoDeshabilitado]}>
                  {textoBoton}
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    flex: { flex: 1 },
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { flexGrow: 1, paddingBottom: espaciado.xxhuge, paddingHorizontal: espaciado.xl, paddingTop: 18 },
    volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48, paddingRight: espaciado.lg },
    volverTexto: { color: tema.primario, fontSize: 16, fontWeight: '700' },
    estadoCentrado: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: 36 },
    formulario: { flex: 1, paddingTop: espaciado.xxxl },
    marcaEstatica: { backgroundColor: tema.primario, borderRadius: 6, height: 12, width: 12 },
    titulo: {
      color: tema.textoPrincipal,
      fontSize: 28,
      fontWeight: '800',
      letterSpacing: -0.6,
      lineHeight: 35,
      marginTop: 18,
      textAlign: 'center',
    },
    detalle: {
      color: tema.textoSecundario,
      fontSize: 16,
      lineHeight: 24,
      marginTop: 10,
      textAlign: 'center',
    },
    aviso: {
      backgroundColor: tema.advertenciaFondo,
      borderColor: tema.advertencia,
      borderRadius: radios.sm,
      borderWidth: 1,
      marginTop: espaciado.xxl,
      padding: 14,
    },
    avisoTitulo: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    avisoDetalle: { color: tema.textoSecundario, fontSize: 14, lineHeight: 20, marginTop: 4 },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 14,
      fontWeight: '700',
      marginBottom: 8,
      marginTop: 26,
    },
    campo: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 54,
      paddingLeft: 14,
    },
    campoError: { borderColor: tema.error },
    entrada: { color: tema.textoPrincipal, flex: 1, fontSize: 16, paddingHorizontal: 10 },
    mostrar: { alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 48 },
    errorCampo: { color: tema.error, fontSize: 13, lineHeight: 18, marginTop: 6 },
    ayuda: { color: tema.textoSecundario, fontSize: 14, marginTop: 9 },
    boton: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      marginTop: 26,
      minHeight: 52,
      paddingHorizontal: 18,
    },
    botonDeshabilitado: { backgroundColor: tema.superficieSecundaria },
    botonPresionado: { backgroundColor: tema.primarioFuerte },
    botonTexto: { color: '#FFFFFF', ...tipografia.cuerpoGrande, fontWeight: '800' },
    botonTextoDeshabilitado: { color: tema.textoApagado },
  });
}
