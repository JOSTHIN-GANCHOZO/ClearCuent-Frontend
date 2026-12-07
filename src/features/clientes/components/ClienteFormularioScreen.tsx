import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { router } from 'expo-router';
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
import CountryPicker, { type Country, type CountryCode } from 'react-native-country-picker-modal';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode as PaisTelefono,
} from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/examples.mobile.json';

import {
  clienteFormularioSchema,
  normalizarTelefono,
  type ClienteFormulario,
} from '@/features/clientes/schemas/cliente.schema';
import {
  buscarClientePorTelefono,
  crearClienteLocal,
  obtenerCliente,
  type ClienteLocal,
  type DatosCliente,
} from '@/db/clientes.repository';
import { editarClienteOnline } from '@/services/clientes.service';
import { ConfirmacionCliente } from '@/features/clientes/components/ConfirmacionCliente';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { inicialesNombre } from '@/shared/iniciales';
import { colores } from '@/shared/theme/colores';
import { sincronizarClientes } from '@/sync/clientesSync.service';

type Props =
  | { modo: 'crear'; volverAVenta?: boolean; ventaModalidad?: 'contado' | 'credito' }
  | { modo: 'editar'; clienteId: string };
type Errores = Partial<Record<keyof ClienteFormulario, string>>;
type Mensaje = { tono: 'error' | 'advertencia' | 'exito'; titulo: string; detalle?: string };
type Exito = 'creado' | 'editado' | null;

const MAXIMOS = { nombre: 120, direccion: 300, notas: 1000 } as const;

export function ClienteFormularioScreen(props: Props) {
  const editando = props.modo === 'editar';
  const [pais, setPais] = useState<CountryCode>('EC');
  const [cargando, setCargando] = useState(editando);
  const [guardando, setGuardando] = useState(false);
  const [errores, setErrores] = useState<Errores>({});
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [exito, setExito] = useState<Exito>(null);
  const [clienteOriginal, setClienteOriginal] = useState<ClienteLocal | null>(null);
  const [duplicado, setDuplicado] = useState<ClienteLocal | null>(null);
  const [pendienteConfirmacion, setPendienteConfirmacion] = useState<ClienteFormulario | null>(null);
  const [pendienteReconciliar, setPendienteReconciliar] = useState(false);
  const telefonoRef = useRef<ComponentRef<typeof TextInput>>(null);

  const { control, getValues, reset } = useForm<ClienteFormulario>({
    defaultValues: { nombre: '', numeroNacional: '', direccion: '', notas: '' },
  });
  // Contadores accesibles sin `watch()`: React Compiler no puede memoizarlo (A6/H-1).
  const nombre = useWatch({ control, name: 'nombre' }) ?? '';
  const numeroNacional = useWatch({ control, name: 'numeroNacional' }) ?? '';
  const direccion = useWatch({ control, name: 'direccion' }) ?? '';
  const notas = useWatch({ control, name: 'notas' }) ?? '';

  const hayCambios = useMemo(() => {
    if (!editando || !clienteOriginal) return true;
    const telefono = normalizarTelefono(numeroNacional, pais as PaisTelefono);
    const numeroOriginal = parsePhoneNumberFromString(clienteOriginal.telefono)?.nationalNumber;
    const telefonoModificado = telefono
      ? telefono !== clienteOriginal.telefono
      : numeroNacional.trim() !== numeroOriginal;
    return (
      nombre.trim() !== clienteOriginal.nombre ||
      telefonoModificado ||
      (direccion.trim() || null) !== clienteOriginal.direccion ||
      (notas.trim() || null) !== clienteOriginal.notas
    );
  }, [clienteOriginal, direccion, editando, nombre, notas, numeroNacional, pais]);

  useEffect(() => {
    if (props.modo !== 'editar') return;
    void obtenerCliente(props.clienteId)
      .then((cliente) => {
        if (!cliente) {
          setMensaje({ tono: 'error', titulo: 'No pudimos mostrar este cliente' });
          setCargando(false);
          return;
        }
        setClienteOriginal(cliente);
        // RF-11: al editar se recupera el país del E.164 guardado, no se asume Ecuador.
        const telefono = parsePhoneNumberFromString(cliente.telefono);
        if (telefono?.country) setPais(telefono.country as unknown as CountryCode);
        const nacional = telefono?.nationalNumber ?? cliente.telefono.replace(/^\+\d{1,4}/, '');
        reset({
          nombre: cliente.nombre,
          numeroNacional: nacional,
          direccion: cliente.direccion ?? '',
          notas: cliente.notas ?? '',
        });
        setCargando(false);
      })
      .catch(() => {
        setMensaje({ tono: 'error', titulo: 'No pudimos mostrar este cliente' });
        setCargando(false);
      });
  }, [props, reset]);

  const validarCampoTiempoReal = useCallback((
    campo: keyof ClienteFormulario,
    valor: string,
    paisSeleccionado: PaisTelefono = pais as PaisTelefono,
  ) => {
    const datos = { ...getValues(), [campo]: valor };
    const validacion = clienteFormularioSchema.safeParse(datos);
    let error = validacion.success
      ? undefined
      : validacion.error.issues.find((problema) => problema.path[0] === campo)?.message;
    if (campo === 'numeroNacional' && !error && !normalizarTelefono(valor, paisSeleccionado)) {
      error = 'Ingresa un número válido para el país seleccionado.';
    }
    setErrores((actuales) => {
      const siguientes = { ...actuales };
      if (error) siguientes[campo] = error;
      else delete siguientes[campo];
      return siguientes;
    });
  }, [getValues, pais]);

  const prepararDatos = useCallback((datos: ClienteFormulario): DatosCliente | null => {
    const validacion = clienteFormularioSchema.safeParse(datos);
    if (!validacion.success) {
      const nuevos: Errores = {};
      for (const problema of validacion.error.issues) {
        const campo = problema.path[0] as keyof ClienteFormulario | undefined;
        if (campo && !nuevos[campo]) nuevos[campo] = problema.message;
      }
      setErrores(nuevos);
      setMensaje({ tono: 'error', titulo: 'Revisa los campos indicados' });
      return null;
    }
    setErrores({});
    const telefono = normalizarTelefono(validacion.data.numeroNacional, pais as PaisTelefono);
    if (!telefono) {
      setErrores({ numeroNacional: 'Ingresa un número válido para el país seleccionado.' });
      setMensaje({ tono: 'error', titulo: 'Revisa los campos indicados' });
      return null;
    }
    return {
      nombre: validacion.data.nombre,
      telefono,
      direccion: validacion.data.direccion ? validacion.data.direccion : null,
      notas: validacion.data.notas ? validacion.data.notas : null,
    };
  }, [pais]);

  const crear = useCallback(async (datos: ClienteFormulario) => {
    const normalizados = prepararDatos(datos);
    if (!normalizados) return;
    setGuardando(true);
    setMensaje(null);
    try {
      const cliente = await crearClienteLocal(normalizados);
      if (props.modo === 'crear' && props.volverAVenta) {
        // H-1: volver al formulario de la modalidad desde la que se creó el cliente.
        const destino =
          props.ventaModalidad === 'contado' ? '/ventas/nueva-contado' : '/ventas/nueva';
        router.replace(`${destino}?clienteId=${cliente.id}` as never);
        return;
      }
      setExito('creado');
    } catch (error) {
      const detalle =
        error instanceof Error && error.message === 'sqlcipher_no_disponible'
          ? 'Este development build no incluye SQLCipher. Instala una compilación nueva de la app.'
          : error instanceof Error && error.message === 'base_local_incompatible'
            ? 'La base local pertenece a una compilación anterior o a otra clave. En desarrollo, desinstala y vuelve a instalar la app.'
            : error instanceof Error && error.message === 'perfil_no_disponible'
              ? 'Vuelve a iniciar sesión y luego inténtalo otra vez.'
              : 'No pudimos acceder al almacenamiento local. Cierra y abre la app antes de reintentar.';
      setMensaje({ tono: 'error', titulo: 'No pudimos guardar el cliente', detalle });
    } finally {
      setGuardando(false);
    }
  }, [prepararDatos, props]);

  const confirmarDuplicado = useCallback(async (datos: ClienteFormulario) => {
    setDuplicado(null);
    await crear(datos);
  }, [crear]);

  const onSubmit = useCallback(async () => {
    const datos = getValues();
    if (editando && clienteOriginal) {
      const normalizados = prepararDatos(datos);
      if (!normalizados) return;
      const cambios: Partial<DatosCliente> = {};
      if (normalizados.nombre !== clienteOriginal.nombre) cambios.nombre = normalizados.nombre;
      if (normalizados.telefono !== clienteOriginal.telefono) cambios.telefono = normalizados.telefono;
      if ((normalizados.direccion ?? null) !== clienteOriginal.direccion) cambios.direccion = normalizados.direccion;
      if ((normalizados.notas ?? null) !== clienteOriginal.notas) cambios.notas = normalizados.notas;
      if (Object.keys(cambios).length === 0) {
        setMensaje({ tono: 'advertencia', titulo: 'No hay cambios para guardar.' });
        return;
      }
      setGuardando(true);
      setMensaje(null);
      const resultado = await editarClienteOnline(clienteOriginal.id, cambios);
      setGuardando(false);
      if (resultado === 'exito') {
        setExito('editado');
        return;
      }
      if (resultado === 'inexistente') {
        setMensaje({ tono: 'error', titulo: 'Este cliente ya no está disponible', detalle: 'Vuelve a la lista para continuar.' });
        return;
      }
      if (resultado === 'sinConexionAntes') {
        setMensaje({
          tono: 'advertencia',
          titulo: 'Necesitas conexión',
          detalle: 'Conéctate a internet para guardar los cambios.',
        });
        return;
      }
      if (resultado === 'sinConfirmacion') {
        setPendienteReconciliar(true);
        setMensaje({ tono: 'advertencia', titulo: 'No pudimos confirmar los cambios', detalle: 'Tus datos locales no se actualizaron. Conéctate para comprobar el estado y volver a intentarlo.' });
        return;
      }
      setMensaje({ tono: 'error', titulo: 'No pudimos guardar los cambios', detalle: 'Vuelve a intentarlo en unos momentos.' });
      return;
    }

    const normalizados = prepararDatos(datos);
    if (!normalizados) return;
    const existente = await buscarClientePorTelefono(normalizados.telefono);
    if (existente) {
      setPendienteConfirmacion(datos);
      setDuplicado(existente);
      return;
    }
    await crear(datos);
  }, [clienteOriginal, crear, editando, getValues, prepararDatos]);

  const comprobarYReintentar = useCallback(async () => {
    if (!clienteOriginal) return;
    const borrador = prepararDatos(getValues());
    if (!borrador) return;
    setGuardando(true);
    try {
      await sincronizarClientes();
      const reconciliado = await obtenerCliente(clienteOriginal.id);
      const yaAplicado =
        reconciliado?.nombre === borrador.nombre &&
        reconciliado.telefono === borrador.telefono &&
        reconciliado.direccion === (borrador.direccion ?? null) &&
        reconciliado.notas === (borrador.notas ?? null);
      if (yaAplicado) {
        setExito('editado');
        return;
      }
      setPendienteReconciliar(false);
      setMensaje({
        tono: 'advertencia',
        titulo: 'Los cambios no se aplicaron',
        detalle: 'El borrador se conserva. Ya puedes volver a intentar guardarlo.',
      });
    } catch {
      setMensaje({
        tono: 'advertencia',
        titulo: 'Aún no pudimos comprobar los cambios',
        detalle: 'Conéctate a internet y vuelve a intentarlo.',
      });
    } finally {
      setGuardando(false);
    }
  }, [clienteOriginal, getValues, prepararDatos]);

  const irAlPanel = useCallback(() => {
    // Vuelve a la pestaña de Clientes sin dejar el formulario en el historial.
    router.dismissTo('/clientes');
  }, []);

  if (cargando) {
    return (
      <SafeAreaView style={styles.segura}>
        <View style={styles.centro}>
          <ActivityIndicator color={colores.primario} />
          <Text style={styles.tituloEstado}>Cargando cliente</Text>
        </View>
      </SafeAreaView>
    );
  }

  const sinCambios = editando && !hayCambios && !pendienteReconciliar;
  const perfilNombre = nombre.trim() || 'Nombre del cliente';
  const perfilTelefono = numeroNacional.trim() ? `${pais} ${numeroNacional}` : 'Teléfono de contacto';

  return (
    <SafeAreaView style={styles.segura}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.segura}
      >
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <View style={styles.cabecera}>
            <Pressable accessibilityLabel="Volver a clientes" onPress={() => router.back()} style={styles.volver}>
              <Text style={styles.volverTexto}>‹ Clientes</Text>
            </Pressable>
            <View style={styles.tituloGrupo}>
              <View style={styles.riel} />
              <View style={styles.tituloTexto}>
                <Text accessibilityRole="header" style={styles.titulo}>
                  {editando ? 'Editar cliente' : 'Nuevo cliente'}
                </Text>
                <Text style={styles.subtitulo}>
                  {editando ? 'Actualiza sus datos de contacto.' : 'Registra sus datos de contacto.'}
                </Text>
              </View>
            </View>
          </View>

          {mensaje ? (
            <View
              style={[
                styles.mensaje,
                mensaje.tono === 'error'
                  ? styles.mensajeError
                  : mensaje.tono === 'advertencia'
                    ? styles.mensajeAdvertencia
                    : styles.mensajeExito,
              ]}
            >
              <Text style={styles.mensajeTitulo}>{mensaje.titulo}</Text>
              {mensaje.detalle ? <Text style={styles.mensajeTexto}>{mensaje.detalle}</Text> : null}
            </View>
          ) : null}

          <View style={styles.tarjeta}>
            <View style={styles.perfil}>
              <View style={styles.avatar}>
                <Text style={styles.avatarTexto}>{inicialesNombre(nombre)}</Text>
              </View>
              <View style={styles.perfilDatos}>
                <Text numberOfLines={1} style={styles.perfilNombre}>{perfilNombre}</Text>
                <Text numberOfLines={1} style={styles.perfilMeta}>{perfilTelefono}</Text>
              </View>
            </View>

            <Text style={styles.seccion}>Información de contacto</Text>

            <Campo etiqueta="Nombre" error={errores.nombre} icono="usuario" maximo={MAXIMOS.nombre} valor={nombre}>
              <Controller control={control} name="nombre" render={({ field: { onChange, onBlur, value } }) => <TextInput accessibilityLabel="Nombre" onBlur={onBlur} onChangeText={(texto) => { onChange(texto); validarCampoTiempoReal('nombre', texto); }} placeholder="Ej. María González" placeholderTextColor={colores.textoApagado} style={styles.entradaTexto} value={value} />} />
            </Campo>

            <View style={styles.grupo}>
              <Text style={styles.etiqueta}>Teléfono</Text>
              <View style={styles.telefonoFila}>
                <CountryPicker
                  countryCode={pais}
                  onSelect={(country: Country) => { setPais(country.cca2); validarCampoTiempoReal('numeroNacional', numeroNacional, country.cca2 as PaisTelefono); requestAnimationFrame(() => telefonoRef.current?.focus()); }}
                  theme={{ primaryColor: colores.primario, backgroundColor: colores.superficie, onBackgroundTextColor: colores.textoPrincipal, fontSize: 16 }}
                  translation="spa"
                  withCallingCode
                  withCountryNameButton
                  withFilter
                  withFlag
                />
                <View style={[styles.entradaTelefonoContenedor, errores.numeroNacional && styles.entradaError]}>
                  <IconoLinea color={errores.numeroNacional ? colores.error : colores.textoSecundario} nombre="telefono" size={18} />
                  <Controller control={control} name="numeroNacional" render={({ field: { onChange, onBlur, value } }) => <TextInput ref={telefonoRef} accessibilityLabel="Número nacional" keyboardType="phone-pad" onBlur={onBlur} onChangeText={(texto) => { onChange(texto); validarCampoTiempoReal('numeroNacional', texto); }} placeholder={ejemploNacional(pais)} placeholderTextColor={colores.textoApagado} style={styles.entradaTelefono} value={value} />} />
                </View>
              </View>
              <Text style={styles.ayuda}>Elige el país y escribe el número sin prefijo. Teléfono completo: máximo 32 caracteres.</Text>
              {errores.numeroNacional ? <Text style={styles.error}>{errores.numeroNacional}</Text> : null}
            </View>

            <Campo etiqueta="Dirección (opcional)" error={errores.direccion} icono="ubicacion" maximo={MAXIMOS.direccion} multiline valor={direccion}>
              <Controller control={control} name="direccion" render={({ field: { onChange, onBlur, value } }) => <TextInput accessibilityLabel="Dirección (opcional)" multiline onBlur={onBlur} onChangeText={(texto) => { onChange(texto); validarCampoTiempoReal('direccion', texto); }} placeholder="Ej. Av. Principal y Calle 10" placeholderTextColor={colores.textoApagado} style={[styles.entradaTexto, styles.area]} value={value} />} />
            </Campo>

            <Campo etiqueta="Notas (opcional)" error={errores.notas} icono="nota" maximo={MAXIMOS.notas} multiline valor={notas}>
              <Controller control={control} name="notas" render={({ field: { onChange, onBlur, value } }) => <TextInput accessibilityLabel="Notas (opcional)" multiline onBlur={onBlur} onChangeText={(texto) => { onChange(texto); validarCampoTiempoReal('notas', texto); }} placeholder="Ej. Prefiere contacto por la tarde" placeholderTextColor={colores.textoApagado} style={[styles.entradaTexto, styles.areaGrande]} value={value} />} />
            </Campo>
          </View>
        </ScrollView>

        <View style={styles.pie}>
          {sinCambios ? <Text style={styles.ayuda}>No hay cambios para guardar.</Text> : null}
          <Pressable
            accessibilityHint={sinCambios ? 'No hay cambios para guardar.' : undefined}
            accessibilityRole="button"
            disabled={guardando || sinCambios}
            onPress={() => void (pendienteReconciliar ? comprobarYReintentar() : onSubmit())}
            style={[styles.boton, (guardando || sinCambios) && styles.deshabilitado]}
          >
            {guardando ? (
              <>
                <ActivityIndicator color={colores.superficie} />
                <Text style={styles.botonTexto}>{editando ? 'Guardando cambios' : 'Guardando cliente'}</Text>
              </>
            ) : (
              <Text style={styles.botonTexto}>
                {pendienteReconciliar ? 'Comprobar y reintentar' : editando ? 'Guardar cambios' : 'Guardar cliente'}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {duplicado ? (
        <View style={styles.modalFondo}>
          <View accessibilityViewIsModal style={styles.modal}>
            <Text accessibilityRole="header" style={styles.modalTitulo}>Este teléfono ya está registrado</Text>
            <Text style={styles.modalTexto}>Puedes continuar y crear otro cliente, o abrir el que ya existe.</Text>
            <Pressable onPress={() => { setDuplicado(null); router.push(`/clientes/${duplicado.id}`); }} style={styles.boton}><Text style={styles.botonTexto}>Abrir cliente existente</Text></Pressable>
            <Pressable onPress={() => pendienteConfirmacion && void confirmarDuplicado(pendienteConfirmacion)} style={styles.botonSecundario}><Text style={styles.botonSecundarioTexto}>Continuar de todos modos</Text></Pressable>
            <Pressable onPress={() => { setDuplicado(null); setPendienteConfirmacion(null); }} style={styles.botonTextoPlano}><Text style={styles.botonSecundarioTexto}>Volver al formulario</Text></Pressable>
          </View>
        </View>
      ) : null}

      {exito ? <ConfirmacionCliente onContinuar={irAlPanel} tipo={exito} /> : null}
    </SafeAreaView>
  );
}

function ejemploNacional(pais: CountryCode): string {
  const ejemplo = getExampleNumber(pais as PaisTelefono, examples);
  return ejemplo ? ejemplo.formatNational().replace(/\s/g, '') : '';
}

function Campo({ children, error, etiqueta, icono, maximo, multiline = false, valor }: { children: React.ReactNode; error?: string; etiqueta: string; icono: 'usuario' | 'ubicacion' | 'nota'; maximo: number; multiline?: boolean; valor: string }) {
  return (
    <View style={styles.grupo}>
      <View style={styles.filaEtiqueta}>
        <Text style={styles.etiqueta}>{etiqueta}</Text>
        <Text style={styles.contador}>{valor.length}/{maximo}</Text>
      </View>
      <View style={[styles.entradaContenedor, multiline && styles.entradaMultilinea, error && styles.entradaError]}>
        <View style={[styles.iconoCaja, multiline && styles.iconoMultilinea]}>
          <IconoLinea color={error ? colores.error : colores.textoSecundario} nombre={icono} size={18} />
        </View>
        {children}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  segura: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { padding: 20, paddingBottom: 28, paddingTop: 8 },
  cabecera: { marginBottom: 16 },
  volver: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  volverTexto: { color: colores.primario, fontSize: 15, fontWeight: '700' },
  tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 4 },
  riel: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 46, width: 5 },
  tituloTexto: { flex: 1 },
  titulo: { color: colores.verdeProfundo, fontSize: 27, fontWeight: '800' },
  subtitulo: { color: colores.textoSecundario, fontSize: 14, marginTop: 2 },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  perfil: {
    alignItems: 'center',
    borderBottomColor: colores.borde,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    paddingBottom: 16,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  avatarTexto: { color: colores.primario, fontSize: 18, fontWeight: '800' },
  perfilDatos: { flex: 1 },
  perfilNombre: { color: colores.verdeProfundo, fontSize: 18, fontWeight: '800' },
  perfilMeta: { color: colores.textoSecundario, fontSize: 13, marginTop: 3 },
  seccion: {
    color: colores.textoSecundario,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 14,
    textTransform: 'uppercase',
  },
  grupo: { marginBottom: 16 },
  filaEtiqueta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7 },
  etiqueta: { color: colores.textoPrincipal, fontSize: 14, fontWeight: '700' },
  contador: { color: colores.textoSecundario, fontSize: 12 },
  entradaContenedor: {
    alignItems: 'center',
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 54,
    paddingLeft: 8,
  },
  entradaMultilinea: { alignItems: 'flex-start' },
  iconoCaja: {
    alignItems: 'center',
    borderRadius: 10,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  iconoMultilinea: { marginTop: 8 },
  entradaTexto: { color: colores.textoPrincipal, flex: 1, fontSize: 16, minHeight: 52, paddingHorizontal: 8 },
  entradaError: { borderColor: colores.error },
  area: { minHeight: 76, paddingTop: 14, textAlignVertical: 'top' },
  areaGrande: { minHeight: 112, paddingTop: 14, textAlignVertical: 'top' },
  telefonoFila: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  entradaTelefonoContenedor: {
    alignItems: 'center',
    backgroundColor: colores.fondo,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 54,
    paddingLeft: 10,
  },
  entradaTelefono: { color: colores.textoPrincipal, flex: 1, fontSize: 16, minHeight: 52, paddingHorizontal: 4 },
  ayuda: { color: colores.textoSecundario, fontSize: 13, marginBottom: 6, marginTop: 6 },
  error: { color: colores.error, fontSize: 13, marginTop: 6 },
  pie: {
    backgroundColor: colores.superficie,
    borderTopColor: colores.borde,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  boton: {
    alignItems: 'center',
    backgroundColor: colores.primario,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 20,
  },
  botonTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
  deshabilitado: { opacity: 0.5 },
  centro: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  tituloEstado: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginTop: 10 },
  mensaje: { borderRadius: 14, borderWidth: 1, marginBottom: 16, padding: 12 },
  mensajeError: { backgroundColor: colores.errorFondo, borderColor: colores.error },
  mensajeAdvertencia: { backgroundColor: colores.advertenciaFondo, borderColor: colores.advertencia },
  mensajeExito: { backgroundColor: colores.exitoFondo, borderColor: colores.exito },
  mensajeTitulo: { color: colores.textoPrincipal, fontWeight: '700' },
  mensajeTexto: { color: colores.textoPrincipal, marginTop: 4 },
  modalFondo: {
    alignItems: 'center',
    backgroundColor: 'rgba(18, 53, 43, 0.45)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    padding: 24,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  modal: { backgroundColor: colores.superficie, borderRadius: 20, padding: 22, width: '100%' },
  modalTitulo: { color: colores.verdeProfundo, fontSize: 21, fontWeight: '800' },
  modalTexto: { color: colores.textoPrincipal, fontSize: 15, marginBottom: 18, marginTop: 8 },
  botonSecundario: {
    alignItems: 'center',
    backgroundColor: colores.fondoSuave,
    borderRadius: 16,
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 52,
    paddingHorizontal: 20,
  },
  botonSecundarioTexto: { color: colores.primario, fontSize: 16, fontWeight: '700' },
  botonTextoPlano: { alignItems: 'center', justifyContent: 'center', marginTop: 4, minHeight: 48 },
});
