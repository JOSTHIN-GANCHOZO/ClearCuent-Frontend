import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  findNodeHandle,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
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
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Errores = Partial<Record<CampoCuentaCobro, string>>;
type EstilosDatosCobro = ReturnType<typeof crearEstilos>;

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
  const { tema, modoResuelto } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [modal, setModal] = useState<
    { modo: 'crear' } | { modo: 'editar'; cuenta: CuentaCobroLocal } | null
  >(null);
  const [recienCreadaId, setRecienCreadaId] = useState<string | null>(null);
  const idsPreviosRef = useRef<Set<string>>(new Set(vm.cuentas.map((c) => c.id)));
  const esperandoNuevaRef = useRef(false);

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
      const esCrear = modal?.modo === 'crear';
      if (esCrear) {
        idsPreviosRef.current = new Set(vm.cuentas.map((c) => c.id));
        esperandoNuevaRef.current = true;
      }
      const exito =
        modal?.modo === 'editar'
          ? await vm.editar(modal.cuenta, datos)
          : await vm.crear(datos);
      if (exito) {
        Keyboard.dismiss();
        setModal(null);
      } else if (esCrear) {
        esperandoNuevaRef.current = false;
      }
    },
    [modal, vm],
  );

  useEffect(() => {
    if (!esperandoNuevaRef.current) {
      idsPreviosRef.current = new Set(vm.cuentas.map((c) => c.id));
      return;
    }
    const nueva = vm.cuentas.find((c) => !idsPreviosRef.current.has(c.id));
    if (nueva) {
      esperandoNuevaRef.current = false;
      idsPreviosRef.current = new Set(vm.cuentas.map((c) => c.id));
      setRecienCreadaId(nueva.id);
    }
  }, [vm.cuentas]);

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

  if (vm.cargando && vm.cuentas.length === 0) {
    return <CargaPantalla titulo="Cargando cuentas de cobro" />;
  }

  return (
    <SafeAreaView edges={['top']} style={styles.seguro}>
      <StatusBar barStyle={modoResuelto === 'oscuro' ? 'light-content' : 'dark-content'} />
      <Halos />
      <View style={styles.encabezado}>
        <Pressable
          accessibilityLabel="Volver al perfil"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.volver, pressed && styles.volverPresionado]}
        >
          <View style={styles.volverIcono}>
            <View style={styles.volverChevron}>
              <IconoLinea color={tema.primario} nombre="chevron" size={16} />
            </View>
          </View>
          <Text style={styles.volverTexto}>Perfil</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.titulo}>
          Datos de cobro
        </Text>
        <Text style={styles.subtitulo}>
          Cuentas para tus comprobantes · {vm.contador}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {vm.sinConexion ? (
          <View style={styles.avisoSinConexion}>
            <IconoLinea color={tema.advertencia} nombre="info" size={18} />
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
            <ActivityIndicator color={tema.primario} />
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
                esNueva={cuenta.id === recienCreadaId}
                estilos={styles}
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
          <IconoLinea color="#FFFFFF" nombre="mas" size={18} />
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
            estilos={styles}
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
  esNueva = false,
  onEditar,
  onEliminar,
  estilos,
}: {
  cuenta: CuentaCobroLocal;
  deshabilitado: boolean;
  esNueva?: boolean;
  onEditar: () => void;
  onEliminar: () => void;
  estilos: EstilosDatosCobro;
}) {
  const { tema, movimientoReducido } = useTema();
  const [progreso] = useState(() => new Animated.Value(esNueva && !movimientoReducido ? 0 : 1));

  useEffect(() => {
    if (!esNueva || movimientoReducido) {
      progreso.setValue(1);
      return;
    }
    Animated.timing(progreso, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [esNueva, movimientoReducido, progreso]);

  return (
    <Animated.View
      style={[
        estilos.tarjeta,
        {
          opacity: progreso,
          transform: [
            {
              translateY: progreso.interpolate({
                inputRange: [0, 1],
                outputRange: [8, 0],
              }),
            },
          ],
        },
      ]}
    >
      <View style={estilos.tarjetaCabecera}>
        <View style={estilos.tarjetaIcono}>
          <IconoLinea color={tema.primario} nombre="wallet" size={20} />
        </View>
        <View style={estilos.tarjetaTituloTexto}>
          <Text numberOfLines={2} style={estilos.tarjetaBanco}>{cuenta.banco}</Text>
          <Text style={estilos.tarjetaTipo}>{cuenta.tipoCuenta}</Text>
        </View>
      </View>
      <View style={estilos.tarjetaDato}>
        <Text style={estilos.tarjetaEtiqueta}>Número de cuenta</Text>
        <Text style={[estilos.tarjetaValor, estilos.tarjetaNumeroCuenta]}>{cuenta.numeroCuenta}</Text>
      </View>
      <View style={estilos.tarjetaDato}>
        <Text style={estilos.tarjetaEtiqueta}>Titular</Text>
        <Text numberOfLines={2} style={estilos.tarjetaValor}>{cuenta.titular}</Text>
      </View>
      <View style={estilos.tarjetaAcciones}>
        <Pressable
          accessibilityLabel={`Editar cuenta ${cuenta.banco}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: deshabilitado }}
          disabled={deshabilitado}
          onPress={onEditar}
          style={({ pressed }) => [estilos.accionBoton, pressed && estilos.accionPresionada]}
        >
          <Text style={[estilos.accionTexto, deshabilitado && estilos.accionDeshabilitada]}>Editar</Text>
        </Pressable>
        <Pressable
          accessibilityLabel={`Eliminar cuenta ${cuenta.banco}`}
          accessibilityRole="button"
          accessibilityState={{ disabled: deshabilitado }}
          disabled={deshabilitado}
          onPress={onEliminar}
          style={({ pressed }) => [estilos.accionBoton, pressed && estilos.accionPresionada]}
        >
          <Text style={[estilos.accionTextoError, deshabilitado && estilos.accionDeshabilitada]}>
            Eliminar
          </Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

function FormularioCuentaModal({
  modo,
  inicial,
  guardando,
  mensajeError,
  onGuardar,
  onCancelar,
  estilos,
}: {
  modo: 'crear' | 'editar';
  inicial: DatosCuentaCobro;
  guardando: boolean;
  mensajeError?: string | null;
  onGuardar: (datos: DatosCuentaCobro) => void;
  onCancelar: () => void;
  estilos: EstilosDatosCobro;
}) {
  const { tema } = useTema();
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
      style={estilos.modalFondo}
    >
      <TouchableWithoutFeedback accessible={false} onPress={Keyboard.dismiss}>
        <View style={estilos.modalLienzo}>
          <TouchableWithoutFeedback accessible={false} onPress={() => undefined}>
            <View accessibilityViewIsModal style={estilos.modalTarjeta}>
        <View style={estilos.modalCabecera}>
          <View style={estilos.modalIcono}>
            <IconoLinea color={tema.primario} nombre="wallet" size={20} />
          </View>
          <View style={estilos.modalTituloTexto}>
            <Text accessibilityRole="header" style={estilos.modalTitulo}>
              {modo === 'editar' ? 'Editar cuenta' : 'Agregar cuenta'}
            </Text>
            <Text style={estilos.modalSubtitulo}>
              Se incluirá en tus comprobantes y recordatorios.
            </Text>
          </View>
        </View>
        {mensajeError ? (
          <Text accessibilityLiveRegion="assertive" style={estilos.errorTexto}>
            {mensajeError}
          </Text>
        ) : null}
        <ScrollView
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          style={estilos.modalScroll}
        >
          <CampoTexto error={errores.banco} estilos={estilos} etiqueta="Banco" icono="wallet">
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
                  placeholderTextColor={tema.textoPlaceholder}
                  style={estilos.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>

          <View style={estilos.grupo}>
            <Text style={estilos.etiqueta}>Tipo de cuenta</Text>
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
                    style={[estilos.opciones, errores.tipoCuenta && estilos.entradaError]}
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
                          style={[estilos.opcion, activa && estilos.opcionActiva]}
                        >
                          <Text style={[estilos.opcionTexto, activa && estilos.opcionTextoActivo]}>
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
              <Text style={estilos.errorTexto}>{errores.tipoCuenta}</Text>
            ) : null}
          </View>

          <CampoTexto error={errores.numeroCuenta} estilos={estilos} etiqueta="Número de cuenta" icono="nota">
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
                  placeholderTextColor={tema.textoPlaceholder}
                  style={estilos.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>

          <CampoTexto error={errores.titular} estilos={estilos} etiqueta="Titular" icono="usuario">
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
                  placeholderTextColor={tema.textoPlaceholder}
                  style={estilos.entrada}
                  value={value}
                />
              )}
            />
          </CampoTexto>
        </ScrollView>

        <View style={estilos.modalAcciones}>
          <Pressable
            accessibilityRole="button"
            disabled={guardando}
            onPress={onCancelar}
            style={[estilos.botonSecundario, guardando && estilos.deshabilitado]}
          >
            <Text style={estilos.botonSecundarioTexto}>Cancelar</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: guardando, disabled: guardando }}
            disabled={guardando}
            onPress={enviar}
            style={[estilos.botonGuardar, guardando && estilos.deshabilitado]}
          >
            {guardando ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={estilos.botonGuardarTexto}>Guardar</Text>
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
  estilos,
}: {
  etiqueta: string;
  error?: string;
  icono: 'wallet' | 'catalogo' | 'nota' | 'usuario';
  children: React.ReactNode;
  estilos: EstilosDatosCobro;
}) {
  const { tema } = useTema();
  return (
    <View style={estilos.grupo}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <View style={[estilos.entradaContenedor, error && estilos.entradaError]}>
        <View style={estilos.iconoCaja}>
          <IconoLinea color={error ? tema.error : tema.textoSecundario} nombre={icono} size={18} />
        </View>
        {children}
      </View>
      {error ? <Text style={estilos.errorTexto}>{error}</Text> : null}
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    encabezado: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.sm },
    volver: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 12,
    },
    volverPresionado: { opacity: 0.75, transform: [{ scale: 0.98 }] },
    volverIcono: { alignItems: 'center', height: 20, justifyContent: 'center', width: 20 },
    volverChevron: { transform: [{ rotate: '180deg' }] },
    volverTexto: { color: tema.primario, ...tipografia.cuerpoGrande, fontWeight: '700' },
    titulo: { color: tema.textoPrincipal, ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5, marginTop: 4 },
    subtitulo: { color: tema.textoSecundario, ...tipografia.apoyo, marginTop: 2 },
    contenido: { padding: espaciado.xl, paddingBottom: espaciado.xxhuge },
    avisoSinConexion: {
      alignItems: 'center',
      backgroundColor: tema.advertenciaFondo,
      borderRadius: radios.md,
      flexDirection: 'row',
      gap: espaciado.sm,
      marginBottom: espaciado.md,
      padding: espaciado.md,
    },
    avisoSinConexionTexto: { color: tema.advertencia, flex: 1, ...tipografia.cuerpo, fontWeight: '600' },
    aviso: { color: tema.textoSecundario, ...tipografia.cuerpo, marginBottom: espaciado.md },
    errorTexto: { color: tema.error, ...tipografia.cuerpo, marginTop: 6 },
    estadoCentro: { alignItems: 'center', paddingVertical: espaciado.xxxl },
    estadoTitulo: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      textAlign: 'center',
    },
    estadoTexto: {
      color: tema.textoSecundario,
      ...tipografia.cuerpo,
      lineHeight: 21,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    botonReintentar: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      justifyContent: 'center',
      marginTop: espaciado.lg,
      minHeight: 44,
      paddingHorizontal: espaciado.xl,
    },
    botonReintentarTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    lista: { gap: espaciado.md },
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      padding: espaciado.lg,
    },
    tarjetaCabecera: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
    tarjetaIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    tarjetaTituloTexto: { flex: 1 },
    tarjetaBanco: { color: tema.textoPrincipal, fontSize: 17, fontWeight: '800' },
    tarjetaTipo: { color: tema.textoSecundario, ...tipografia.cuerpo, marginTop: 2 },
    tarjetaDato: { marginTop: espaciado.sm },
    tarjetaEtiqueta: { color: tema.textoSecundario, fontSize: 12, fontWeight: '700' },
    tarjetaValor: { color: tema.textoPrincipal, fontSize: 15, marginTop: 2 },
    tarjetaNumeroCuenta: { fontWeight: '700' },
    tarjetaAcciones: {
      borderTopColor: tema.bordeSuave,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'flex-end',
      marginTop: 10,
      paddingTop: 8,
    },
    accionBoton: { justifyContent: 'center', minHeight: 44, paddingHorizontal: espaciado.md },
    accionPresionada: { backgroundColor: tema.superficieSecundaria, borderRadius: 10 },
    accionTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    accionTextoError: { color: tema.error, fontSize: 15, fontWeight: '700' },
    accionDeshabilitada: { opacity: 0.45 },
    botonAgregar: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'center',
      marginTop: espaciado.xl,
      minHeight: 54,
    },
    botonAgregarTexto: { color: '#FFFFFF', ...tipografia.cuerpoGrande, fontWeight: '800' },
    deshabilitado: { opacity: 0.45 },
    ayuda: {
      color: tema.textoSecundario,
      ...tipografia.cuerpo,
      marginTop: espaciado.sm,
      textAlign: 'center',
    },
    modalFondo: {
      backgroundColor: tema.overlay,
      flex: 1,
      padding: espaciado.lg,
    },
    modalLienzo: { flex: 1, justifyContent: 'center' },
    modalTarjeta: {
      backgroundColor: tema.superficie,
      borderColor: tema.bordeSuave,
      borderRadius: radios.xl,
      borderWidth: 1,
      maxHeight: '96%',
      padding: espaciado.xl,
      width: '100%',
    },
    modalCabecera: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
    modalIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.sm,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    modalTituloTexto: { flex: 1 },
    modalTitulo: { color: tema.textoPrincipal, fontSize: 21, fontWeight: '800' },
    modalSubtitulo: { color: tema.textoSecundario, fontSize: 12, marginTop: 2 },
    modalScroll: { flexGrow: 0, flexShrink: 1, marginTop: espaciado.lg },
    modalAcciones: { flexDirection: 'row', gap: espaciado.md, marginTop: espaciado.xl },
    botonSecundario: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderRadius: radios.lg,
      flex: 1,
      justifyContent: 'center',
      minHeight: 50,
    },
    botonSecundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    botonGuardar: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      flex: 1,
      justifyContent: 'center',
      minHeight: 50,
    },
    botonGuardarTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    grupo: { marginBottom: 14 },
    opciones: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      padding: 6,
    },
    opcion: {
      alignItems: 'center',
      borderRadius: 10,
      flex: 1,
      justifyContent: 'center',
      minHeight: 44,
    },
    opcionActiva: { backgroundColor: tema.primario },
    opcionTexto: { color: tema.textoSecundario, fontSize: 15, fontWeight: '700' },
    opcionTextoActivo: { color: '#FFFFFF' },
    etiqueta: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700', marginBottom: 7 },
    entradaContenedor: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 52,
      paddingLeft: 8,
    },
    iconoCaja: { alignItems: 'center', height: 36, justifyContent: 'center', width: 36 },
    entrada: {
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: 8,
    },
    entradaError: { borderColor: tema.error },
  });
}
