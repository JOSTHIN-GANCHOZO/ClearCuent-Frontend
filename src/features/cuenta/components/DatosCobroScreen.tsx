import { useCallback, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  findNodeHandle,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CuentaCobroLocal } from '@/db/cuentasCobro.repository';
import {
  cuentaCobroFormularioSchema,
  type CampoCuentaCobro,
  type DatosCuentaCobro,
} from '@/features/cuenta/schemas/cuentaCobro.schema';
import {
  mensajeResultadoCuenta,
  useCuentasCobroViewModel,
} from '@/features/cuenta/hooks/useCuentasCobroViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { colores } from '@/shared/theme/colores';

type Errores = Partial<Record<CampoCuentaCobro, string>>;

const VACIO: DatosCuentaCobro = {
  banco: '',
  tipoCuenta: 'Ahorros',
  numeroCuenta: '',
  titular: '',
};
// RF-06: el backend acepta texto libre; la app ofrece los dos tipos habituales.
const TIPOS_CUENTA = ['Ahorros', 'Corriente'];
const MAXIMOS = { banco: 120, tipoCuenta: 50, numeroCuenta: 80, titular: 160 } as const;

// RF-06 CA1-CA3/RN 5.6.7: gestión de cuentas de cobro en Perfil → Datos de cobro.
// Solo online; la lista se lee de la copia local para los comprobantes.
export function DatosCobroScreen() {
  const vm = useCuentasCobroViewModel();
  const [modal, setModal] = useState<
    { modo: 'crear' } | { modo: 'editar'; cuenta: CuentaCobroLocal } | null
  >(null);

  const alcanceMaximo = vm.cuentas.length >= 5;
  const deshabilitadoGestion = vm.sinConexion || vm.guardando;
  const deshabilitadoAgregar = deshabilitadoGestion || alcanceMaximo || vm.cargando;

  const inicial: DatosCuentaCobro =
    modal?.modo === 'editar'
      ? {
          banco: modal.cuenta.banco,
          tipoCuenta: modal.cuenta.tipoCuenta,
          numeroCuenta: modal.cuenta.numeroCuenta,
          titular: modal.cuenta.titular,
        }
      : VACIO;

  const cerrarModal = useCallback(() => {
    if (!vm.guardando) {
      Keyboard.dismiss();
      setModal(null);
    }
  }, [vm.guardando]);

  const guardar = useCallback(
    async (datos: DatosCuentaCobro) => {
      const exito =
        modal?.modo === 'editar'
          ? await vm.editar(modal.cuenta, datos)
          : await vm.crear(datos);
      if (exito) {
        Keyboard.dismiss();
        setModal(null);
      }
    },
    [modal, vm],
  );

  const confirmarEliminar = useCallback(
    (cuenta: CuentaCobroLocal) => {
      Alert.alert(
        'Eliminar cuenta',
        `¿Eliminar la cuenta de ${cuenta.banco}? Dejará de aparecer en tus comprobantes.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Eliminar', style: 'destructive', onPress: () => void vm.eliminar(cuenta) },
        ],
      );
    },
    [vm],
  );

  return (
    <SafeAreaView edges={['top']} style={styles.seguro}>
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver al perfil"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.volver}
        >
          <Text style={styles.volverTexto}>‹ Perfil</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.titulo}>
          Datos de cobro
        </Text>
        <Text style={styles.subtitulo}>
          Cuentas para tus comprobantes · {vm.contador}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        {vm.sinConexion ? (
          <View style={styles.avisoSinConexion}>
            <IconoLinea color={colores.advertencia} nombre="info" size={18} />
            <Text style={styles.avisoSinConexionTexto}>
              Necesitas conexión para gestionar tus cuentas de cobro
            </Text>
          </View>
        ) : null}

        {vm.aviso ? (
          <Text accessibilityLiveRegion="polite" style={styles.aviso}>
            {vm.aviso}
          </Text>
        ) : null}

        {vm.errorGuardado ? (
          <Text accessibilityLiveRegion="assertive" style={styles.errorTexto}>
            {mensajeResultadoCuenta(vm.errorGuardado)}
          </Text>
        ) : null}

        {vm.error ? (
          <View style={styles.estadoCentro}>
            <Text accessibilityLiveRegion="polite" style={styles.estadoTitulo}>
              {vm.error}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void vm.reintentar()}
              style={styles.botonReintentar}
            >
              <Text style={styles.botonReintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : null}

        {vm.cargando ? (
          <View style={styles.estadoCentro}>
            <ActivityIndicator color={colores.primario} />
            <Text style={styles.estadoTexto}>Cargando cuentas…</Text>
          </View>
        ) : vm.sinCopia && vm.cuentas.length === 0 ? (
          <View style={styles.estadoCentro}>
            <Text style={styles.estadoTitulo}>Aún no hay una copia guardada</Text>
            <Text style={styles.estadoTexto}>
              Conéctate a internet para descargar tus cuentas de cobro.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void vm.reintentar()} style={styles.botonReintentar}>
              <Text style={styles.botonReintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : vm.cuentas.length === 0 ? (
          vm.error ? null : (
            <View style={styles.estadoCentro}>
              <Text style={styles.estadoTitulo}>No tienes cuentas de cobro</Text>
              <Text style={styles.estadoTexto}>
                Agrega hasta cinco cuentas para incluirlas en tus comprobantes.
              </Text>
            </View>
          )
        ) : (
          <View style={styles.lista}>
            {vm.cuentas.map((cuenta) => (
              <TarjetaCuenta
                cuenta={cuenta}
                deshabilitado={deshabilitadoGestion}
                key={cuenta.id}
                onEditar={() => setModal({ modo: 'editar', cuenta })}
                onEliminar={() => confirmarEliminar(cuenta)}
              />
            ))}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: deshabilitadoAgregar }}
          disabled={deshabilitadoAgregar}
          onPress={() => setModal({ modo: 'crear' })}
          style={[styles.botonAgregar, deshabilitadoAgregar && styles.deshabilitado]}
        >
          <IconoLinea color={colores.superficie} nombre="mas" size={18} />
          <Text style={styles.botonAgregarTexto}>Agregar cuenta</Text>
        </Pressable>
        {alcanceMaximo ? (
          <Text style={styles.ayuda}>Alcanzaste el máximo de 5 cuentas de cobro.</Text>
        ) : null}
      </ScrollView>

      <Modal
        animationType="slide"
        onRequestClose={cerrarModal}
        statusBarTranslucent
        transparent
        visible={modal !== null}
      >
        {modal ? (
          <FormularioCuentaModal
            guardando={vm.guardando}
            inicial={inicial}
            key={modal.modo === 'editar' ? `editar-${modal.cuenta.id}` : 'crear'}
            mensajeError={vm.errorGuardado ? mensajeResultadoCuenta(vm.errorGuardado) : null}
            modo={modal.modo}
            onCancelar={cerrarModal}
            onGuardar={(datos) => void guardar(datos)}
          />
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

function TarjetaCuenta({
  cuenta,
  deshabilitado,
  onEditar,
  onEliminar,
}: {
  cuenta: CuentaCobroLocal;
  deshabilitado: boolean;
  onEditar: () => void;
  onEliminar: () => void;
}) {
  return (
    <View style={styles.tarjeta}>
      <View style={styles.tarjetaCabecera}>
        <View style={styles.tarjetaIcono}>
          <IconoLinea color={colores.primario} nombre="wallet" size={20} />
        </View>
        <View style={styles.tarjetaTituloTexto}>
          <Text style={styles.tarjetaBanco}>{cuenta.banco}</Text>
          <Text style={styles.tarjetaTipo}>{cuenta.tipoCuenta}</Text>
        </View>
      </View>
      <View style={styles.tarjetaDato}>
        <Text style={styles.tarjetaEtiqueta}>Número de cuenta</Text>
        <Text style={styles.tarjetaValor}>{cuenta.numeroCuenta}</Text>
      </View>
      <View style={styles.tarjetaDato}>
        <Text style={styles.tarjetaEtiqueta}>Titular</Text>
        <Text style={styles.tarjetaValor}>{cuenta.titular}</Text>
      </View>
      <View style={styles.tarjetaAcciones}>
        <Pressable
          accessibilityLabel={`Editar cuenta ${cuenta.banco}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: deshabilitado }}
          disabled={deshabilitado}
          onPress={onEditar}
          style={({ pressed }) => [styles.accionBoton, pressed && styles.accionPresionada]}
        >
          <Text style={[styles.accionTexto, deshabilitado && styles.accionDeshabilitada]}>Editar</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Eliminar cuenta ${cuenta.banco}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: deshabilitado }}
          disabled={deshabilitado}
          onPress={onEliminar}
          style={({ pressed }) => [styles.accionBoton, pressed && styles.accionPresionada]}
        >
          <Text style={[styles.accionTextoError, deshabilitado && styles.accionDeshabilitada]}>
            Eliminar
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function FormularioCuentaModal({
  modo,
  inicial,
  guardando,
  mensajeError,
  onGuardar,
  onCancelar,
}: {
  modo: 'crear' | 'editar';
  inicial: DatosCuentaCobro;
  guardando: boolean;
  mensajeError?: string | null;
  onGuardar: (datos: DatosCuentaCobro) => void;
  onCancelar: () => void;
}) {
  const { control, getValues } = useForm<DatosCuentaCobro>({ defaultValues: inicial });
  const [errores, setErrores] = useState<Errores>({});
  const [intentado, setIntentado] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // RF-06: al enfocar un campo con el teclado abierto, se desplaza el formulario
  // para que ningún input (incluido el último) quede debajo del teclado.
  const desplazarAlCampo = useCallback((evento: { target?: unknown }) => {
    const nodo = evento.target ? findNodeHandle(evento.target as never) : null;
    if (!nodo) return;
    const desplazador = scrollRef.current as unknown as
      | { scrollResponderScrollNativeHandleToKeyboard?: (tag: number, offset: number, animated: boolean) => void }
      | null;
    desplazador?.scrollResponderScrollNativeHandleToKeyboard?.(nodo, 110, true);
  }, []);

  // RF-06/RNF-03: validación en tiempo real por campo; tras intentar guardar se
  // validan todos para no dejar errores ocultos al corregir uno.
  const validarCampos = useCallback(
    (datos: DatosCuentaCobro, soloCampo?: CampoCuentaCobro) => {
      const validacion = cuentaCobroFormularioSchema.safeParse(datos);
      if (validacion.success) {
        setErrores({});
        return;
      }
      const nuevos: Errores = {};
      for (const problema of validacion.error.issues) {
        const campo = problema.path[0] as CampoCuentaCobro | undefined;
        if (!campo) continue;
        if (soloCampo && campo !== soloCampo) continue;
        if (!nuevos[campo]) nuevos[campo] = problema.message;
      }
      setErrores((actuales) => {
        if (soloCampo) {
          const siguientes = { ...actuales };
          if (nuevos[soloCampo]) siguientes[soloCampo] = nuevos[soloCampo];
          else delete siguientes[soloCampo];
          return siguientes;
        }
        return nuevos;
      });
    },
    [],
  );

  const validarCampo = useCallback(
    (campo: CampoCuentaCobro, valor: string) => {
      const datos = { ...getValues(), [campo]: valor };
      validarCampos(datos, intentado ? undefined : campo);
    },
    [getValues, intentado, validarCampos],
  );

  const enviar = useCallback(() => {
    setIntentado(true);
    const datos = getValues();
    const validacion = cuentaCobroFormularioSchema.safeParse(datos);
    if (!validacion.success) {
      validarCampos(datos);
      return;
    }
    setErrores({});
    onGuardar(validacion.data);
  }, [getValues, onGuardar, validarCampos]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.modalFondo}
    >
      <TouchableWithoutFeedback accessible={false} onPress={Keyboard.dismiss}>
        <View style={styles.modalLienzo}>
          <TouchableWithoutFeedback accessible={false} onPress={() => undefined}>
            <View accessibilityViewIsModal style={styles.modalTarjeta}>
        <View style={styles.modalCabecera}>
          <View style={styles.modalIcono}>
            <IconoLinea color={colores.primario} nombre="wallet" size={20} />
          </View>
          <View style={styles.modalTituloTexto}>
            <Text accessibilityRole="header" style={styles.modalTitulo}>
              {modo === 'editar' ? 'Editar cuenta' : 'Agregar cuenta'}
            </Text>
            <Text style={styles.modalSubtitulo}>
              Se incluirá en tus comprobantes y recordatorios.
            </Text>
          </View>
        </View>
        {mensajeError ? (
          <Text accessibilityLiveRegion="assertive" style={styles.errorTexto}>
            {mensajeError}
          </Text>
        ) : null}
        <ScrollView
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          style={styles.modalScroll}
        >
          <CampoTexto error={errores.banco} etiqueta="Banco" icono="wallet">
            <Controller
              control={control}
              name="banco"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  accessibilityLabel="Banco"
                  autoCapitalize="words"
                  maxLength={MAXIMOS.banco}
                  onFocus={desplazarAlCampo}
                  onBlur={() => {
                    onBlur();
                    validarCampo('banco', getValues('banco'));
                  }}
                  onChangeText={(texto) => {
                    onChange(texto);
                    validarCampo('banco', texto);
                  }}
                  placeholder="Ej. Banco Pichincha"
                  placeholderTextColor={colores.textoApagado}
                  style={styles.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>

          <View style={styles.grupo}>
            <Text style={styles.etiqueta}>Tipo de cuenta</Text>
            <Controller
              control={control}
              name="tipoCuenta"
              render={({ field: { onBlur, onChange, value } }) => {
                const opciones = TIPOS_CUENTA.includes(value)
                  ? TIPOS_CUENTA
                  : [...TIPOS_CUENTA, value];
                return (
                  <View
                    accessibilityLabel="Tipo de cuenta"
                    accessibilityRole="radiogroup"
                    style={[styles.opciones, errores.tipoCuenta && styles.entradaError]}
                  >
                    {opciones.map((opcion) => {
                      const activa = value === opcion;
                      return (
                        <Pressable
                          accessibilityLabel={opcion || 'Tipo de cuenta'}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: activa }}
                          key={opcion}
                          onBlur={onBlur}
                          onPress={() => {
                            onChange(opcion);
                            validarCampo('tipoCuenta', opcion);
                          }}
                          style={[styles.opcion, activa && styles.opcionActiva]}
                        >
                          <Text style={[styles.opcionTexto, activa && styles.opcionTextoActivo]}>
                            {opcion}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                );
              }}
            />
            {errores.tipoCuenta ? (
              <Text style={styles.errorTexto}>{errores.tipoCuenta}</Text>
            ) : null}
          </View>

          <CampoTexto error={errores.numeroCuenta} etiqueta="Número de cuenta" icono="nota">
            <Controller
              control={control}
              name="numeroCuenta"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  accessibilityLabel="Número de cuenta"
                  maxLength={MAXIMOS.numeroCuenta}
                  keyboardType="number-pad"
                  onFocus={desplazarAlCampo}
                  onBlur={() => {
                    onBlur();
                    validarCampo('numeroCuenta', getValues('numeroCuenta'));
                  }}
                  onChangeText={(texto) => {
                    onChange(texto);
                    validarCampo('numeroCuenta', texto);
                  }}
                  placeholder="Ej. 0001234567"
                  placeholderTextColor={colores.textoApagado}
                  style={styles.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>

          <CampoTexto error={errores.titular} etiqueta="Titular" icono="usuario">
            <Controller
              control={control}
              name="titular"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  accessibilityLabel="Titular"
                  autoCapitalize="words"
                  maxLength={MAXIMOS.titular}
                  onFocus={desplazarAlCampo}
                  onBlur={() => {
                    onBlur();
                    validarCampo('titular', getValues('titular'));
                  }}
                  onChangeText={(texto) => {
                    onChange(texto);
                    validarCampo('titular', texto);
                  }}
                  placeholder="Ej. María González"
                  placeholderTextColor={colores.textoApagado}
                  style={styles.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>
        </ScrollView>

        <View style={styles.modalAcciones}>
          <Pressable
            accessibilityRole="button"
            disabled={guardando}
            onPress={onCancelar}
            style={[styles.botonSecundario, guardando && styles.deshabilitado]}
          >
            <Text style={styles.botonSecundarioTexto}>Cancelar</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: guardando, disabled: guardando }}
            disabled={guardando}
            onPress={enviar}
            style={[styles.botonGuardar, guardando && styles.deshabilitado]}
          >
            {guardando ? (
              <ActivityIndicator color={colores.superficie} />
            ) : (
              <Text style={styles.botonGuardarTexto}>Guardar</Text>
            )}
          </Pressable>
        </View>
        </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

function CampoTexto({
  etiqueta,
  error,
  icono,
  children,
}: {
  etiqueta: string;
  error?: string;
  icono: 'wallet' | 'catalogo' | 'nota' | 'usuario';
  children: React.ReactNode;
}) {
  return (
    <View style={styles.grupo}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={[styles.entradaContenedor, error && styles.entradaError]}>
        <View style={styles.iconoCaja}>
          <IconoLinea color={error ? colores.error : colores.textoSecundario} nombre={icono} size={18} />
        </View>
        {children}
      </View>
      {error ? <Text style={styles.errorTexto}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  seguro: { backgroundColor: colores.fondo, flex: 1 },
  encabezado: { paddingHorizontal: 20, paddingTop: 8 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800', marginTop: 4 },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  contenido: { padding: 20, paddingBottom: 36 },
  avisoSinConexion: {
    alignItems: 'center',
    backgroundColor: colores.advertenciaFondo,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    padding: 12,
  },
  avisoSinConexionTexto: { color: colores.advertencia, flex: 1, fontSize: 13, fontWeight: '600' },
  aviso: { color: colores.textoSecundario, fontSize: 13, marginBottom: 12 },
  errorTexto: { color: colores.error, fontSize: 13, marginTop: 6 },
  estadoCentro: { alignItems: 'center', paddingVertical: 28 },
  estadoTitulo: {
    color: colores.verdeProfundo,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  estadoTexto: {
    color: colores.textoSecundario,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
  botonReintentar: {
    alignItems: 'center',
    borderColor: colores.primario,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 44,
    paddingHorizontal: 20,
  },
  botonReintentarTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  lista: { gap: 12 },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  tarjetaCabecera: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  tarjetaIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  tarjetaTituloTexto: { flex: 1 },
  tarjetaBanco: { color: colores.verdeProfundo, fontSize: 17, fontWeight: '800' },
  tarjetaTipo: { color: colores.textoSecundario, fontSize: 13, marginTop: 2 },
  tarjetaDato: { marginTop: 12 },
  tarjetaEtiqueta: { color: colores.textoSecundario, fontSize: 12, fontWeight: '700' },
  tarjetaValor: { color: colores.textoPrincipal, fontSize: 15, marginTop: 2 },
  tarjetaAcciones: {
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
    paddingTop: 12,
    gap: 8,
  },
  accionBoton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 },
  accionPresionada: { backgroundColor: colores.superficieSecundaria, borderRadius: 10 },
  accionTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  accionTextoError: { color: colores.error, fontSize: 15, fontWeight: '700' },
  accionDeshabilitada: { opacity: 0.45 },
  botonAgregar: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 54,
  },
  botonAgregarTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
  deshabilitado: { opacity: 0.45 },
  ayuda: {
    color: colores.textoSecundario,
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
  },
  modalFondo: {
    backgroundColor: 'rgba(18, 53, 43, 0.45)',
    flex: 1,
    padding: 16,
  },
  modalLienzo: { flex: 1, justifyContent: 'center' },
  modalTarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: 20,
    maxHeight: '96%',
    padding: 20,
    width: '100%',
  },
  modalCabecera: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  modalIcono: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  modalTituloTexto: { flex: 1 },
  modalTitulo: { color: colores.verdeProfundo, fontSize: 21, fontWeight: '800' },
  modalSubtitulo: { color: colores.textoSecundario, fontSize: 12, marginTop: 2 },
  modalScroll: { flexGrow: 0, flexShrink: 1, marginTop: 16 },
  modalAcciones: { flexDirection: 'row', gap: 10, marginTop: 18 },
  botonSecundario: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 14,
    flex: 1,
    justifyContent: 'center',
    minHeight: 50,
  },
  botonSecundarioTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  botonGuardar: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 14,
    flex: 1,
    justifyContent: 'center',
    minHeight: 50,
  },
  botonGuardarTexto: { color: colores.superficie, fontSize: 15, fontWeight: '800' },
  grupo: { marginBottom: 14 },
  opciones: {
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 6,
  },
  opcion: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  opcionActiva: { backgroundColor: colores.primario },
  opcionTexto: { color: colores.textoSecundario, fontSize: 15, fontWeight: '700' },
  opcionTextoActivo: { color: colores.superficie },
  etiqueta: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '700', marginBottom: 7 },
  entradaContenedor: {
    alignItems: 'center',
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingLeft: 8,
  },
  iconoCaja: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
  entrada: {
    color: colores.textoPrincipal,
    flex: 1,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 8,
  },
  entradaError: { borderColor: colores.error },
});
