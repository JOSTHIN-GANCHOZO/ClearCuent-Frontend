import { useState } from 'react';
import { Controller, type Control, type FieldErrors } from 'react-hook-form';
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
import { IconoOjo } from '@/shared/components/IconoOjo';
import { colores } from '@/shared/theme/colores';

function textoEspera(segundos?: number): string | undefined {
  return segundos === undefined ? undefined : `Inténtalo de nuevo en ${segundos} segundos.`;
}

function MensajeEstado({ estado, espera }: { estado: EstadoRecuperacionUi; espera?: number }) {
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
    <View accessibilityLiveRegion="polite" style={styles.mensaje}>
      <Text style={styles.mensajeTitulo}>{contenido[0]}</Text>
      <Text style={styles.mensajeDetalle}>{contenido[1]}</Text>
    </View>
  );
}

function Marco({ children, titulo }: { children: React.ReactNode; titulo: string }) {
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.seguro}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.titulo}>{titulo}</Text>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function CorreoRecuperacionScreen({ onCodigo, onLogin }: { onCodigo: () => void; onLogin: () => void }) {
  const vm = useCorreoRecuperacionViewModel(onCodigo);
  const procesando = vm.estado === 'procesando';
  return (
    <Marco titulo="Recupera tu contraseña">
      <MensajeEstado espera={vm.espera} estado={vm.estado} />
      <View style={styles.grupoCampo}>
        <Text style={styles.etiqueta}>Correo</Text>
        <View style={[styles.campo, vm.form.formState.errors.correo && styles.campoError]}>
          <IconoCorreo color={colores.textoSecundario} style={styles.icono} />
          <Controller control={vm.form.control} name="correo" render={({ field: { onBlur, value } }) => (
            <TextInput
              accessibilityHint={vm.form.formState.errors.correo?.message ?? 'Ingresa el correo de tu cuenta.'}
              accessibilityLabel="Correo"
              autoCapitalize="none"
              autoComplete="email"
              editable={!procesando}
              inputMode="email"
              onBlur={onBlur}
              onChangeText={vm.actualizarCorreo}
              placeholder="tu@negocio.com"
              placeholderTextColor={colores.textoSecundario}
              style={styles.campoTexto}
              value={value}
            />
          )} />
        </View>
        <ErrorCampo mensaje={vm.form.formState.errors.correo?.message} />
      </View>
      <BotonPrincipal cargando={procesando} etiqueta="Enviar código" onPress={() => void vm.enviar()} />
      <BotonTexto etiqueta="Volver a iniciar sesión" onPress={onLogin} />
    </Marco>
  );
}

export function CodigoRecuperacionScreen({ onCambiarCorreo, onNuevaContrasena }: { onCambiarCorreo: () => void; onNuevaContrasena: () => void }) {
  const vm = useCodigoRecuperacionViewModel(onNuevaContrasena);
  const procesando = vm.estado === 'procesando';
  return (
    <Marco titulo="Confirma el código">
      <View accessibilityLiveRegion="polite" style={styles.mensajeInformacion}>
        <Text style={styles.mensajeTitulo}>Si el correo está registrado, recibirás un código.</Text>
      </View>
      <MensajeEstado espera={vm.espera} estado={vm.estado} />
      <View style={styles.grupoCampo}>
        <Text style={styles.etiqueta}>Código de 6 dígitos</Text>
        <View style={[styles.campo, vm.form.formState.errors.codigo && styles.campoError]}>
          <IconoCandado color={colores.textoSecundario} style={styles.icono} />
          <Controller control={vm.form.control} name="codigo" render={({ field: { onBlur, onChange, value } }) => (
            <TextInput
              accessibilityHint={vm.form.formState.errors.codigo?.message ?? 'Ingresa los 6 dígitos.'}
              accessibilityLabel="Código de 6 dígitos"
              autoComplete="one-time-code"
              editable={!procesando}
              inputMode="numeric"
              keyboardType="number-pad"
              maxLength={6}
              onBlur={onBlur}
              onChangeText={(texto) => onChange(texto.replace(/\D/g, '').slice(0, 6))}
              placeholder="Ingresa los 6 dígitos"
              placeholderTextColor={colores.textoSecundario}
              style={[styles.campoTexto, styles.codigo]}
              value={value}
            />
          )} />
        </View>
        <ErrorCampo mensaje={vm.form.formState.errors.codigo?.message} />
      </View>
      <BotonPrincipal
        cargando={procesando}
        deshabilitado={vm.espera !== undefined}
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
        style={styles.botonTexto}
      >
        <Text style={[styles.botonTextoEtiqueta, vm.segundosReenvio > 0 && styles.textoDeshabilitado]}>
          {vm.segundosReenvio > 0 ? `Reenviar en ${vm.segundosReenvio} segundos` : 'Reenviar código'}
        </Text>
      </Pressable>
      <BotonTexto etiqueta="Cambiar correo" onPress={onCambiarCorreo} />
    </Marco>
  );
}

export function NuevaContrasenaScreen({ onExito }: { onExito: () => void }) {
  const vm = useNuevaContrasenaViewModel(onExito);
  const [mostrar, setMostrar] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const procesando = vm.estado === 'procesando';
  const contrasena = vm.form.watch('nuevaContrasena');
  return (
    <Marco titulo="Crea una nueva contraseña">
      <MensajeEstado espera={vm.espera} estado={vm.estado} />
      <CampoContrasena control={vm.form.control} errores={vm.form.formState.errors} mostrar={mostrar} nombre="nuevaContrasena" onMostrar={() => setMostrar((valor) => !valor)} placeholder="Crea una contraseña" />
      <View style={styles.reglas} accessible accessibilityLabel="Reglas de contraseña">
        <Text style={styles.reglasTitulo}>Reglas de contraseña</Text>
        {REQUISITOS_CONTRASENA_RECUPERACION.map((regla) => {
          const cumple = regla.cumple(contrasena);
          return <View key={regla.etiqueta} style={styles.reglaFila} accessibilityLabel={`${regla.etiqueta}: ${cumple ? 'cumplido' : 'pendiente'}`}>
            <View style={[styles.reglaCirculo, cumple && styles.reglaCirculoCumplida]}>{cumple ? <Text style={styles.reglaMarca}>✓</Text> : null}</View>
            <Text style={styles.reglaTexto}>{regla.etiqueta}</Text>
          </View>;
        })}
      </View>
      <CampoContrasena control={vm.form.control} errores={vm.form.formState.errors} mostrar={mostrarConfirmacion} nombre="confirmarContrasena" onMostrar={() => setMostrarConfirmacion((valor) => !valor)} placeholder="Repite tu contraseña" />
      <BotonPrincipal cargando={procesando} etiqueta="Cambiar contraseña" onPress={() => void vm.enviar()} />
    </Marco>
  );
}

function CampoContrasena({ control, errores, mostrar, nombre, onMostrar, placeholder }: { control: Control<RestablecimientoContrasenaForm>; errores: FieldErrors<RestablecimientoContrasenaForm>; mostrar: boolean; nombre: keyof RestablecimientoContrasenaForm; onMostrar: () => void; placeholder: string }) {
  const etiqueta = nombre === 'nuevaContrasena' ? 'Nueva contraseña' : 'Confirmar contraseña';
  return <View style={styles.grupoCampo}>
    <Text style={styles.etiqueta}>{etiqueta}</Text>
    <View style={[styles.campo, errores[nombre] && styles.campoError]}>
      <IconoCandado color={colores.textoSecundario} style={styles.icono} />
      <Controller control={control} name={nombre} render={({ field }) => <TextInput accessibilityHint={errores[nombre]?.message ?? placeholder} accessibilityLabel={etiqueta} autoCapitalize="none" autoComplete="new-password" onBlur={field.onBlur} onChangeText={field.onChange} placeholder={placeholder} placeholderTextColor={colores.textoSecundario} secureTextEntry={!mostrar} style={styles.campoTexto} value={field.value} />} />
      <Pressable accessibilityLabel={mostrar ? `Ocultar ${etiqueta.toLowerCase()}` : `Mostrar ${etiqueta.toLowerCase()}`} accessibilityRole="button" onPress={onMostrar} style={styles.ojo}><IconoOjo color={colores.primario} tachado={mostrar} /></Pressable>
    </View>
    <ErrorCampo mensaje={errores[nombre]?.message} />
  </View>;
}

function ErrorCampo({ mensaje }: { mensaje?: string }) { return mensaje ? <Text accessibilityLiveRegion="polite" style={styles.errorCampo}>{mensaje}</Text> : null; }
function BotonPrincipal({ cargando, deshabilitado = false, etiqueta, onPress }: { cargando: boolean; deshabilitado?: boolean; etiqueta: string; onPress: () => void }) { const bloqueado = cargando || deshabilitado; return <Pressable accessibilityRole="button" accessibilityState={{ busy: cargando, disabled: bloqueado }} disabled={bloqueado} onPress={onPress} style={[styles.botonPrincipal, bloqueado && styles.botonDeshabilitado]}>{cargando ? <ActivityIndicator color={colores.superficie} /> : null}<Text style={styles.botonPrincipalTexto}>{etiqueta}</Text></Pressable>; }
function BotonTexto({ etiqueta, onPress }: { etiqueta: string; onPress: () => void }) { return <Pressable accessibilityRole="button" onPress={onPress} style={styles.botonTexto}><Text style={styles.botonTextoEtiqueta}>{etiqueta}</Text></Pressable>; }

const styles = StyleSheet.create({
  flex: { flex: 1 }, seguro: { backgroundColor: colores.fondo, flex: 1 }, contenido: { flexGrow: 1, justifyContent: 'center', padding: 24 }, titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800', marginBottom: 28 }, grupoCampo: { marginBottom: 18 }, etiqueta: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '700', marginBottom: 7 }, campo: { alignItems: 'center', backgroundColor: colores.superficie, borderColor: colores.borde, borderRadius: 15, borderWidth: 1, flexDirection: 'row', minHeight: 54 }, campoError: { borderColor: colores.error, borderWidth: 1.5 }, icono: { marginLeft: 14, marginRight: 10 }, campoTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 16, paddingVertical: 12 }, codigo: { letterSpacing: 3 }, ojo: { alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 48 }, errorCampo: { color: colores.error, fontSize: 13, marginTop: 6 }, mensaje: { backgroundColor: colores.errorFondo, borderColor: colores.error, borderRadius: 14, borderWidth: 1, marginBottom: 20, padding: 14 }, mensajeInformacion: { backgroundColor: colores.informacionFondo, borderColor: colores.informacion, borderRadius: 14, borderWidth: 1, marginBottom: 20, padding: 14 }, mensajeTitulo: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '800' }, mensajeDetalle: { color: colores.textoSecundario, fontSize: 14, marginTop: 4 }, botonPrincipal: { alignItems: 'center', backgroundColor: colores.primario, borderRadius: 14, flexDirection: 'row', gap: 9, justifyContent: 'center', minHeight: 54 }, botonPrincipalTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' }, botonDeshabilitado: { backgroundColor: colores.textoApagado }, botonTexto: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 6 }, botonTextoEtiqueta: { color: colores.primario, fontSize: 14, fontWeight: '700' }, textoDeshabilitado: { color: colores.textoApagado }, reglas: { backgroundColor: colores.superficieSecundaria, borderRadius: 12, marginBottom: 18, marginTop: -6, padding: 12 }, reglasTitulo: { color: colores.textoPrincipal, fontSize: 13, fontWeight: '700', marginBottom: 7 }, reglaFila: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 24 }, reglaCirculo: { borderColor: colores.borde, borderRadius: 7, borderWidth: 1.5, height: 14, width: 14 }, reglaCirculoCumplida: { backgroundColor: colores.fondoSuave, borderColor: colores.exito }, reglaMarca: { color: colores.exito, fontSize: 10, fontWeight: '900', lineHeight: 11, textAlign: 'center' }, reglaTexto: { color: colores.textoSecundario, fontSize: 13 },
});
