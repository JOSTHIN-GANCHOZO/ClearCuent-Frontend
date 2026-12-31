import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  BackHandler,
  findNodeHandle,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePerfilViewModel } from '@/features/cuenta/hooks/usePerfilViewModel';
import {
  autenticarDesbloqueoLocal,
  consultarDisponibilidadBloqueo,
  guardarConfigBloqueoLocal,
  leerConfigBloqueoLocal,
  MINUTOS_INACTIVIDAD_DEFECTO,
  OPCIONES_INACTIVIDAD_MINUTOS,
  type MotivoNoDisponibleBloqueo,
} from '@/services/bloqueoLocal.service';
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { ModalOperacionesPendientes } from '@/shared/components/ModalOperacionesPendientes';
import { Boton } from '@/shared/components/ui/Boton';
import { Campo } from '@/shared/components/ui/Campo';
import { ListaTarjetasEsqueleto } from '@/shared/components/ui/Estado';
import { Halos } from '@/shared/components/ui/Fondo';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { Tarjeta, TarjetaHero } from '@/shared/components/ui/Tarjeta';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

type PerfilScreenProps = { onRecuperar: () => void };
type EstilosPerfil = ReturnType<typeof crearEstilos>;

const ZONAS_COMUNES = [
  { clave: 'America/Guayaquil', pais: 'Ecuador', utc: 'UTC-5' },
  { clave: 'America/Bogota', pais: 'Colombia', utc: 'UTC-5' },
  { clave: 'America/Lima', pais: 'Perú', utc: 'UTC-5' },
  { clave: 'America/Mexico_City', pais: 'México', utc: 'UTC-6' },
  { clave: 'America/Caracas', pais: 'Venezuela', utc: 'UTC-4' },
  { clave: 'America/Santiago', pais: 'Chile', utc: 'UTC-3' },
  { clave: 'America/Argentina/Buenos_Aires', pais: 'Argentina', utc: 'UTC-3' },
  { clave: 'Europe/Madrid', pais: 'España', utc: 'UTC+1' },
];

function formatearZonaVisible(zonaHoraria: string): string {
  const encontrada = ZONAS_COMUNES.find((z) => z.clave === zonaHoraria);
  return encontrada ? `${encontrada.pais} (${encontrada.utc})` : zonaHoraria;
}

function obtenerIniciales(nombre: string): string | null {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return null;
  const primera = Array.from(palabras[0])[0];
  const ultima = palabras.length > 1 ? Array.from(palabras[palabras.length - 1])[0] : undefined;
  const iniciales = `${primera ?? ''}${ultima ?? ''}`.toUpperCase();
  return iniciales.length > 0 ? iniciales : null;
}

function EncabezadoSeccion({
  titulo,
  peligro = false,
  estilos,
}: {
  titulo: string;
  peligro?: boolean;
  estilos: EstilosPerfil;
}) {
  return (
    <View style={estilos.seccionTitulo}>
      <View
        accessibilityElementsHidden
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[estilos.acento, peligro && estilos.acentoPeligro]}
      />
      <Text accessibilityRole="header" style={[estilos.subtitulo, peligro && estilos.subtituloPeligro]}>
        {titulo}
      </Text>
    </View>
  );
}

function FilaAjuste({
  icono,
  titulo,
  detalle,
  deshabilitada = false,
  onPress,
  procesando = false,
  tituloError = false,
  estilos,
}: {
  icono: 'apariencia' | 'nota' | 'privacidad' | 'logout' | 'wallet' | 'panel' | 'reloj' | 'usuario';
  titulo: string;
  detalle: string;
  deshabilitada?: boolean;
  onPress?: () => void;
  procesando?: boolean;
  tituloError?: boolean;
  estilos: EstilosPerfil;
}) {
  const { tema } = useTema();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ busy: procesando, disabled: deshabilitada }}
      disabled={deshabilitada}
      onPress={onPress}
      style={({ pressed }) => [estilos.filaAjuste, pressed && estilos.filaAjustePresionada]}
    >
      <View
        accessibilityElementsHidden
        style={[
          estilos.contenedorIconoAjuste,
          tituloError && { backgroundColor: tema.errorFondo },
        ]}
      >
        {procesando ? (
          <ActivityIndicator color={tema.primario} size="small" />
        ) : (
          <IconoLinea
            color={tituloError ? tema.error : tema.primario}
            nombre={icono}
            size={19}
          />
        )}
      </View>
      <View style={estilos.textoAjuste}>
        <Text style={[estilos.tituloAjuste, tituloError && estilos.tituloAjusteError]}>{titulo}</Text>
        <Text accessibilityLiveRegion="polite" style={estilos.detalleAjuste}>
          {detalle}
        </Text>
      </View>
      {onPress && !deshabilitada ? (
        <IconoLinea color={tema.textoApagado} nombre="chevron" size={18} />
      ) : null}
    </Pressable>
  );
}

export function PerfilScreen({ onRecuperar }: PerfilScreenProps) {
  const perfilViewModel = usePerfilViewModel();
  const router = useRouter();
  const { tema } = useTema();
  const estilos = useMemo(() => crearEstilos(tema), [tema]);
  const { estado, reintentar } = perfilViewModel;
  const cerrarSesion = perfilViewModel.cerrarSesion ?? (async () => undefined);
  const estadoLogout = perfilViewModel.estadoLogout ?? { tipo: 'inactivo' as const };
  const online = perfilViewModel.online ?? true;
  const estadoOffline = perfilViewModel.estadoOffline ?? { nivel: 'normal', diasSinSincronizar: 0 };
  const pendientesSync = perfilViewModel.pendientesSync ?? 0;
  const [modalPendientes, setModalPendientes] = useState(false);

  const { altura, setOculta } = useBarraInferior();
  const tituloRef = useRef<number | null | undefined>(null);
  const recuperable = estado.tipo === 'recuperable';
  const cerrandoSesion = estadoLogout.tipo === 'procesando';

  const [modalEditar, setModalEditar] = useState(false);
  const [nombreEdit, setNombreEdit] = useState('');
  const [negocioEdit, setNegocioEdit] = useState('');
  const [zonaEdit, setZonaEdit] = useState('America/Guayaquil');
  const [errorEdit, setErrorEdit] = useState<string | null>(null);

  const [modalPrivacidad, setModalPrivacidad] = useState(false);

  const [modalBloqueo, setModalBloqueo] = useState(false);
  const [bloqueoDisponible, setBloqueoDisponible] = useState(false);
  const [motivoBloqueo, setMotivoBloqueo] = useState<MotivoNoDisponibleBloqueo>('sin_hardware');
  const [bloqueoHabilitado, setBloqueoHabilitado] = useState(false);
  const [bloqueoMinutos, setBloqueoMinutos] = useState(MINUTOS_INACTIVIDAD_DEFECTO);
  const [guardandoBloqueo, setGuardandoBloqueo] = useState(false);
  const [errorBloqueo, setErrorBloqueo] = useState<string | null>(null);

  useEffect(() => {
    if (estado.tipo !== 'listo') return;
    let activo = true;
    void Promise.all([
      consultarDisponibilidadBloqueo(),
      leerConfigBloqueoLocal(estado.perfil.id),
    ]).then(([disp, cfg]) => {
      if (!activo) return;
      setBloqueoDisponible(disp.disponible);
      setMotivoBloqueo(disp.motivo);
      setBloqueoHabilitado(cfg.habilitado);
      setBloqueoMinutos(cfg.minutosInactividad);
    });
    return () => {
      activo = false;
    };
  }, [estado]);

  const [modalEliminar, setModalEliminar] = useState(false);
  const [contrasenaEliminar, setContrasenaEliminar] = useState('');
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);

  useEffect(() => {
    setOculta(recuperable || cerrandoSesion);
    return () => setOculta(false);
  }, [cerrandoSesion, recuperable, setOculta]);

  useFocusEffect(
    useCallback(() => {
      if (!recuperable && !cerrandoSesion) return;
      const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => suscripcion.remove();
    }, [cerrandoSesion, recuperable]),
  );

  useFocusEffect(
    useCallback(() => {
      void estado.tipo;
      const frame = requestAnimationFrame(() => {
        if (tituloRef.current) AccessibilityInfo.setAccessibilityFocus(tituloRef.current);
      });
      return () => cancelAnimationFrame(frame);
    }, [estado.tipo]),
  );

  const paddingInferior = Math.max(40, altura + 32);

  if (estado.tipo === 'cargando') {
    return (
      <SafeAreaView edges={['top']} style={estilos.seguro}>
        <Halos />
        <ScrollView
          contentContainerStyle={[estilos.contenido, { paddingBottom: paddingInferior }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={estilos.cabeceraFila}>
            <View style={estilos.tituloGrupo}>
              <View style={[estilos.iconoTitulo, { backgroundColor: tema.exitoFondo }]}>
                <IconoLinea color={tema.primario} nombre="perfil" size={22} />
              </View>
              <Text accessibilityRole="header" style={estilos.titulo}>
                Perfil
              </Text>
            </View>
          </View>
          <ListaTarjetasEsqueleto cantidad={3} mostrarHero />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (estado.tipo !== 'listo') {
    const contenido =
      estado.tipo === 'recuperable'
        ? {
            titulo: 'Necesitamos recuperar tu perfil',
            detalle: 'Para proteger tus datos, verifica la cuenta de esta sesión.',
          }
        : {
            titulo: 'No pudimos leer tu perfil',
            detalle: 'Vuelve a intentarlo. Tus datos siguen protegidos.',
          };

    return (
      <SafeAreaView
        edges={estado.tipo === 'recuperable' ? ['top', 'bottom'] : ['top']}
        style={estilos.seguro}
      >
        <Halos />
        <ScrollView
          contentContainerStyle={[
            estilos.contenidoEstado,
            { paddingBottom: estado.tipo === 'recuperable' ? 34 : paddingInferior },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={estilos.estadoCentro}>
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
              ref={(elemento) => {
                tituloRef.current = findNodeHandle(elemento);
              }}
              style={estilos.estadoTitulo}
            >
              {contenido.titulo}
            </Text>
            <Text style={estilos.estadoDetalle}>{contenido.detalle}</Text>
            {estado.tipo === 'recuperable' ? (
              <Boton onPress={onRecuperar} titulo="Recuperar perfil" />
            ) : (
              <Boton onPress={() => void reintentar()} titulo="Reintentar" />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const iniciales = obtenerIniciales(estado.perfil.nombre);
  const datos = [
    { etiqueta: 'Nombre', valor: estado.perfil.nombre },
    { etiqueta: 'Negocio', valor: estado.perfil.negocio },
    { etiqueta: 'Correo', valor: estado.perfil.correo },
    { etiqueta: 'Zona horaria', valor: formatearZonaVisible(estado.perfil.zonaHoraria) },
  ];
  const mensajesLogout = {
    sinConexion: 'Conéctate a internet para cerrar sesión y sincronizar tus cambios.',
    sincronizacionFallida:
      'No pudimos sincronizar tus cambios. Revisa tu conexión e inténtalo de nuevo.',
    colaNoDisponible: 'No pudimos comprobar tus cambios pendientes. Reintenta en un momento.',
    sesionNoDisponible: 'No pudimos confirmar esta sesión. Vuelve a iniciar la aplicación.',
    limiteSolicitudes: 'Espera un momento antes de volver a intentarlo.',
    errorTecnico: 'No pudimos confirmar el cierre. Reintenta para proteger tu sesión.',
    errorLimpieza: 'La sesión fue bloqueada, pero falta terminar la limpieza local.',
  } as const;
  const detalleLogout =
    estadoLogout.tipo === 'inactivo'
      ? 'Revoca esta sesión y vuelve al inicio.'
      : estadoLogout.tipo === 'procesando'
        ? 'Cerrando sesión de forma segura…'
        : estadoLogout.tipo === 'pendientes'
          ? `Tienes ${estadoLogout.pendientes} ${estadoLogout.pendientes === 1 ? 'cambio pendiente' : 'cambios pendientes'}. Sincroniza antes de cerrar sesión.`
          : mensajesLogout[estadoLogout.tipo];

  const confirmarCierre = () => {
    Alert.alert(
      '¿Cerrar sesión?',
      'Si tienes cambios pendientes, se sincronizarán antes de cerrar. Podrás iniciar sesión nuevamente con esta u otra cuenta.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cerrar sesión', style: 'destructive', onPress: () => void cerrarSesion() },
      ],
    );
  };

  const abrirEdicion = () => {
    setNombreEdit(estado.perfil.nombre);
    setNegocioEdit(estado.perfil.negocio);
    setZonaEdit(estado.perfil.zonaHoraria);
    setErrorEdit(null);
    setModalEditar(true);
  };

  const guardarEdicion = async () => {
    if (!online) {
      setErrorEdit('Necesitas conexión a internet para editar tu perfil.');
      return;
    }
    if (!nombreEdit.trim() || !negocioEdit.trim()) {
      setErrorEdit('Nombre y negocio son obligatorios.');
      return;
    }
    if (/\d/.test(nombreEdit)) {
      setErrorEdit('El nombre no puede contener números.');
      return;
    }
    setErrorEdit(null);
    const res = await perfilViewModel.editarPerfil({
      nombre: nombreEdit,
      negocio: negocioEdit,
      zonaHoraria: zonaEdit,
    });
    if (res.tipo === 'exito') {
      setModalEditar(false);
    } else if (res.tipo === 'sinConexion') {
      setErrorEdit('Sin conexión a internet.');
    } else {
      setErrorEdit('No pudimos guardar los cambios.');
    }
  };

  const confirmarEliminacion = async () => {
    if (!online) {
      setErrorEliminar('Necesitas conexión a internet para eliminar tu cuenta.');
      return;
    }
    if (contrasenaEliminar.length < 10) {
      setErrorEliminar('Ingresa tu contraseña actual.');
      return;
    }
    setErrorEliminar(null);
    const res = await perfilViewModel.eliminarCuenta(contrasenaEliminar);
    if (res.tipo === 'exito') {
      setModalEliminar(false);
      setContrasenaEliminar('');
    } else if (res.tipo === 'credencialesIncorrectas') {
      setErrorEliminar('Contraseña incorrecta.');
    } else if (res.tipo === 'sinConexion') {
      setErrorEliminar('Sin conexión a internet.');
    } else {
      setErrorEliminar('No pudimos eliminar la cuenta. Intenta más tarde.');
    }
  };

  return (
    <SafeAreaView edges={['top']} style={estilos.seguro}>
      <Halos />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingBottom: paddingInferior }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={estilos.cabeceraFila}>
          <View style={estilos.tituloGrupo}>
            <View style={[estilos.iconoTitulo, { backgroundColor: tema.exitoFondo }]}>
              <IconoLinea color={tema.primario} nombre="perfil" size={22} />
            </View>
            <Text
              accessibilityRole="header"
              ref={(elemento) => {
                tituloRef.current = findNodeHandle(elemento);
              }}
              style={estilos.titulo}
            >
              Perfil
            </Text>
          </View>
          <View
            style={[
              estilos.estadoRedChip,
              {
                backgroundColor: online ? tema.exitoFondo : tema.advertenciaFondo,
                borderColor: online ? tema.exito : tema.advertencia,
              },
            ]}
          >
            <Text
              style={[
                estilos.estadoRedTexto,
                { color: online ? tema.exito : tema.advertencia },
              ]}
            >
              {online ? 'En línea' : 'Sin conexión'}
            </Text>
          </View>
        </View>

        <TarjetaHero estilo={estilos.heroIdentidad}>
          <View style={estilos.heroFila}>
            <View
              accessibilityElementsHidden
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={estilos.avatar}
            >
              {iniciales ? (
                <Text style={estilos.iniciales}>{iniciales}</Text>
              ) : (
                <IconoLinea color={tema.heroTexto} nombre="perfil" size={24} />
              )}
            </View>
            <View style={estilos.identidadTexto}>
              <Text numberOfLines={2} style={estilos.nombreIdentidad}>
                {estado.perfil.nombre}
              </Text>
              <Text numberOfLines={1} style={estilos.negocioIdentidad}>
                {estado.perfil.negocio}
              </Text>
              <View style={estilos.chipComerciante}>
                <Text style={estilos.chipComercianteTexto}>Comerciante</Text>
              </View>
            </View>
            <Pressable
              accessibilityLabel="Editar perfil"
              accessibilityRole="button"
              onPress={abrirEdicion}
              style={({ pressed }) => [estilos.botonEditarHero, pressed && { opacity: 0.75 }]}
            >
              <Text style={estilos.botonEditarHeroTexto}>Editar</Text>
            </Pressable>
          </View>
        </TarjetaHero>

        {estadoOffline.nivel !== 'normal' ? (
          <View
            style={[
              estilos.avisoOffline,
              {
                backgroundColor:
                  estadoOffline.nivel === 'bloqueado' ? tema.errorFondo : tema.advertenciaFondo,
                borderLeftColor:
                  estadoOffline.nivel === 'bloqueado' ? tema.error : tema.advertencia,
              },
            ]}
          >
            <Text
              style={[
                estilos.avisoOfflineTitulo,
                {
                  color: estadoOffline.nivel === 'bloqueado' ? tema.error : tema.advertencia,
                },
              ]}
            >
              {estadoOffline.nivel === 'bloqueado'
                ? `Registro bloqueado (${estadoOffline.diasSinSincronizar} días sin sincronizar)`
                : `Aviso: ${estadoOffline.diasSinSincronizar} días sin sincronizar`}
            </Text>
            <Text style={estilos.avisoOfflineTexto}>
              Sincroniza tus datos con internet para mantener tu cuenta activa (límite 7 días).
            </Text>
          </View>
        ) : null}

        <EncabezadoSeccion estilos={estilos} titulo="Datos de la cuenta" />
        <Tarjeta sinRelleno>
          {datos.map((dato, indice) => (
            <View
              accessibilityLabel={`${dato.etiqueta}: ${dato.valor}`}
              accessible
              key={dato.etiqueta}
              style={[estilos.filaDato, indice < datos.length - 1 && estilos.divisor]}
            >
              <Text style={estilos.etiquetaDato}>{dato.etiqueta}</Text>
              <Text style={estilos.valorDato}>{dato.valor}</Text>
            </View>
          ))}
        </Tarjeta>

        <EncabezadoSeccion estilos={estilos} titulo="Ajustes" />
        <Tarjeta sinRelleno>
          <FilaAjuste
            estilos={estilos}
            icono="wallet"
            titulo="Datos de cobro"
            detalle="Cuentas para tus comprobantes y recordatorios"
            onPress={() => empujarRutaUnica(router, '/cuenta/datos-cobro')}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            estilos={estilos}
            icono="reloj"
            titulo="Recordatorios"
            detalle="Días de aviso, horario y plantilla"
            onPress={() => empujarRutaUnica(router, '/cuenta/recordatorios' as never)}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            estilos={estilos}
            icono="apariencia"
            titulo="Apariencia"
            detalle="Claro, oscuro o sistema"
            onPress={() => empujarRutaUnica(router, '/cuenta/tema' as never)}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            estilos={estilos}
            icono="privacidad"
            titulo="Bloqueo de la app"
            detalle={
              !bloqueoDisponible
                ? motivoBloqueo === 'sin_modulo_nativo'
                  ? 'Requiere instalar una nueva compilación nativa para usar huella o PIN'
                  : motivoBloqueo === 'sin_registro'
                    ? 'Configura huella, rostro o PIN en los ajustes de tu dispositivo'
                    : 'Tu dispositivo no cuenta con bloqueo biométrico o de pantalla disponible'
                : bloqueoHabilitado
                  ? `Activo · ${bloqueoMinutos} min de inactividad`
                  : 'Desactivado · protege saldos al salir o por inactividad'
            }
            onPress={() => {
              setErrorBloqueo(null);
              setModalBloqueo(true);
            }}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            estilos={estilos}
            icono="nota"
            titulo="Sugerencias y mejoras"
            detalle="Envía ideas o reportes al administrador"
            onPress={() => empujarRutaUnica(router, '/cuenta/solicitudes' as never)}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            estilos={estilos}
            icono="privacidad"
            titulo="Privacidad y términos"
            detalle="Datos guardados y uso de tu información"
            onPress={() => setModalPrivacidad(true)}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            deshabilitada={cerrandoSesion}
            estilos={estilos}
            icono="logout"
            titulo="Cerrar sesión"
            detalle={detalleLogout}
            onPress={confirmarCierre}
            procesando={cerrandoSesion}
            tituloError={estadoLogout.tipo !== 'inactivo' && estadoLogout.tipo !== 'procesando'}
          />
          {(estadoLogout.tipo === 'pendientes' || pendientesSync > 0) && (
            <>
              <View style={estilos.divisor} />
              <FilaAjuste
                estilos={estilos}
                icono="reloj"
                titulo="Ver movimientos pendientes"
                detalle="Revisa, corrige o reintenta las operaciones guardadas en este celular."
                onPress={() => setModalPendientes(true)}
              />
            </>
          )}
        </Tarjeta>

        <EncabezadoSeccion estilos={estilos} peligro titulo="Zona de riesgo" />
        <Tarjeta sinRelleno>
          <FilaAjuste
            estilos={estilos}
            icono="usuario"
            titulo="Eliminar cuenta y datos"
            detalle="Borra definitivamente tu cuenta y registros del servidor y este dispositivo."
            onPress={() => {
              setContrasenaEliminar('');
              setErrorEliminar(null);
              setModalEliminar(true);
            }}
            tituloError
          />
        </Tarjeta>
      </ScrollView>

      <HojaInferior
        onCerrar={() => setModalEditar(false)}
        pie={
          <Boton
            cargando={perfilViewModel.editandoPerfil}
            deshabilitado={!online}
            onPress={() => void guardarEdicion()}
            titulo="Guardar cambios"
          />
        }
        titulo="Editar perfil"
        visible={modalEditar}
      >
        {!online ? (
          <Text style={[estilos.avisoModal, { color: tema.informacion }]}>
            Necesitas conexión a internet para editar tu perfil.
          </Text>
        ) : null}
        <View style={estilos.modalCampos}>
          <Campo
            editable={online}
            etiqueta="Nombre"
            maxLength={120}
            onChangeText={(texto) => setNombreEdit(texto.replace(/\d+/g, ''))}
            value={nombreEdit}
          />
          <Campo
            editable={online}
            etiqueta="Negocio"
            maxLength={160}
            onChangeText={setNegocioEdit}
            value={negocioEdit}
          />
          <View style={[estilos.zonaTarjeta, { backgroundColor: tema.superficieElevada, borderColor: tema.borde }]}>
            <View style={[estilos.zonaCabecera, { backgroundColor: tema.exitoFondo, borderBottomColor: tema.bordeSuave }]}>
              <View style={[estilos.zonaIcono, { backgroundColor: tema.superficieElevada }]}>
                <IconoLinea color={tema.primario} nombre="reloj" size={16} />
              </View>
              <Text style={estilos.etiquetaZona}>Zona horaria</Text>
            </View>
            {ZONAS_COMUNES.map((zona, indice) => {
              const activa = zonaEdit === zona.clave;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: activa }}
                  key={zona.clave}
                  onPress={() => setZonaEdit(zona.clave)}
                  style={({ pressed }) => [
                    estilos.zonaFila,
                    indice < ZONAS_COMUNES.length - 1 && {
                      borderBottomColor: tema.bordeSuave,
                      borderBottomWidth: 1,
                    },
                    activa && { backgroundColor: tema.mentaClaro },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text
                    style={[
                      estilos.zonaTexto,
                      { color: activa ? tema.primario : tema.textoPrincipal },
                    ]}
                  >
                    {zona.pais}
                  </Text>
                  <View style={estilos.zonaDerecha}>
                    <Text
                      style={[
                        estilos.zonaUtcTexto,
                        { color: activa ? tema.primario : tema.textoSecundario },
                      ]}
                    >
                      {zona.utc}
                    </Text>
                    <View
                      style={[
                        estilos.zonaRadio,
                        {
                          borderColor: activa ? tema.primario : tema.textoApagado,
                          backgroundColor: activa ? tema.primario : 'transparent',
                        },
                      ]}
                    >
                      {activa ? <IconoLinea color="#FFFFFF" nombre="check" size={11} /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {errorEdit ? <Text style={estilos.errorModal}>{errorEdit}</Text> : null}
        </View>
      </HojaInferior>

      <HojaInferior
        onCerrar={() => setModalBloqueo(false)}
        pie={
          <Boton
            cargando={guardandoBloqueo}
            deshabilitado={!bloqueoDisponible || guardandoBloqueo}
            onPress={() => {
              void (async () => {
                setGuardandoBloqueo(true);
                setErrorBloqueo(null);
                try {
                  const confirmado = await autenticarDesbloqueoLocal(
                    bloqueoHabilitado
                      ? 'Confirma tu identidad para desactivar el bloqueo'
                      : 'Confirma tu identidad para activar el bloqueo',
                  );
                  if (!confirmado) {
                    setErrorBloqueo('No se confirmó tu identidad. No se aplicaron cambios.');
                    return;
                  }
                  const siguiente = !bloqueoHabilitado;
                  await guardarConfigBloqueoLocal(estado.perfil.id, {
                    habilitado: siguiente,
                    minutosInactividad: bloqueoMinutos,
                  });
                  setBloqueoHabilitado(siguiente);
                  setModalBloqueo(false);
                } finally {
                  setGuardandoBloqueo(false);
                }
              })();
            }}
            titulo={bloqueoHabilitado ? 'Desactivar bloqueo' : 'Activar bloqueo'}
            variante={bloqueoHabilitado ? 'secundario' : 'primario'}
          />
        }
        titulo="Bloqueo de la app"
        visible={modalBloqueo}
      >
        <Text style={estilos.textoPrivacidad}>
          Protege tus saldos y movimientos solicitando huella, rostro o PIN del dispositivo al
          abrir la app, al volver desde segundo plano o tras un tiempo de inactividad.
        </Text>
        <Text style={[estilos.etiquetaZona, { marginTop: espaciado.md, marginBottom: espaciado.xs }]}>
          Tiempo de inactividad
        </Text>
        <View style={{ flexDirection: 'row', gap: espaciado.xs, flexWrap: 'wrap' }}>
          {OPCIONES_INACTIVIDAD_MINUTOS.map((minutos) => {
            const activo = bloqueoMinutos === minutos;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: activo }}
                key={minutos}
                onPress={() => {
                  setBloqueoMinutos(minutos);
                  if (bloqueoHabilitado) {
                    void guardarConfigBloqueoLocal(estado.perfil.id, {
                      habilitado: true,
                      minutosInactividad: minutos,
                    });
                  }
                }}
                style={{
                  paddingHorizontal: espaciado.md,
                  paddingVertical: espaciado.xs,
                  borderRadius: radios.pill,
                  borderWidth: 1,
                  borderColor: activo ? tema.primario : tema.borde,
                  backgroundColor: activo ? tema.mentaClaro : tema.superficieElevada,
                }}
              >
                <Text
                  style={{
                    color: activo ? tema.primario : tema.textoPrincipal,
                    fontWeight: activo ? '700' : '500',
                  }}
                >
                  {minutos} min
                </Text>
              </Pressable>
            );
          })}
        </View>
        {!bloqueoDisponible ? (
          <Text style={estilos.errorModal}>
            {motivoBloqueo === 'sin_modulo_nativo'
              ? 'Esta compilación de la app no incluye el módulo nativo ExpoLocalAuthentication. Genera e instala una nueva compilación Android para habilitar huella o PIN.'
              : motivoBloqueo === 'sin_registro'
                ? 'No se detectó huella, rostro ni PIN registrados en tu teléfono. Configúralos en Ajustes del dispositivo e inténtalo de nuevo.'
                : 'Tu dispositivo no reporta soporte para bloqueo biométrico o credencial de pantalla.'}
          </Text>
        ) : null}
        {errorBloqueo ? <Text style={estilos.errorModal}>{errorBloqueo}</Text> : null}
      </HojaInferior>

      <HojaInferior
        onCerrar={() => setModalPrivacidad(false)}
        titulo="Privacidad y términos"
        visible={modalPrivacidad}
      >
        <Text style={estilos.textoPrivacidad}>
          ClearCuent almacena tus datos de cuenta, clientes, ventas, abonos, egresos, cuentas de
          cobro y configuración de recordatorios en la base local cifrada de tu dispositivo y en el
          servidor para respaldo y sincronización.
        </Text>
        <Text style={[estilos.textoPrivacidad, { marginTop: espaciado.sm }]}>
          Puedes eliminar tu cuenta y todos tus datos en cualquier momento desde Perfil → Zona de
          riesgo.
        </Text>
      </HojaInferior>

      <HojaInferior
        onCerrar={() => setModalEliminar(false)}
        pie={
          <Boton
            cargando={perfilViewModel.eliminandoCuenta}
            deshabilitado={!online}
            onPress={() => void confirmarEliminacion()}
            titulo="Eliminar cuenta definitivamente"
            variante="peligro"
          />
        }
        titulo="Eliminar cuenta"
        visible={modalEliminar}
      >
        <Text style={estilos.textoPrivacidad}>
          Esta acción es definitiva y no tiene periodo de gracia. Se borrarán todos tus clientes,
          ventas, cuotas, abonos, egresos y sesiones del servidor y de este dispositivo.
        </Text>
        {pendientesSync > 0 ? (
          <View
            style={[
              estilos.avisoOffline,
              {
                backgroundColor: tema.advertenciaFondo,
                borderLeftColor: tema.advertencia,
                marginTop: espaciado.sm,
              },
            ]}
          >
            <Text style={[estilos.avisoOfflineTitulo, { color: tema.advertencia }]}>
              Tienes {pendientesSync} operaciones sin sincronizar
            </Text>
            <Text style={estilos.avisoOfflineTexto}>
              Si continúas sin sincronizar, esos cambios se perderán definitivamente.
            </Text>
          </View>
        ) : null}
        <View style={[estilos.modalCampos, { marginTop: espaciado.md }]}>
          <Campo
            accessibilityLabel="Contraseña actual para confirmar"
            etiqueta="Confirma con tu contraseña"
            onChangeText={setContrasenaEliminar}
            placeholder="Mínimo 10 caracteres"
            secureTextEntry
            value={contrasenaEliminar}
          />
          {errorEliminar ? <Text style={estilos.errorModal}>{errorEliminar}</Text> : null}
        </View>
      </HojaInferior>
      <ModalOperacionesPendientes
        visible={modalPendientes}
        onCerrar={() => setModalPendientes(false)}
        onActualizado={() => void reintentar()}
      />
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { paddingHorizontal: espaciado.xl, paddingTop: espaciado.md },
    contenidoEstado: { flexGrow: 1, justifyContent: 'center', padding: espaciado.xxl },
    estadoCentro: { alignItems: 'center', gap: espaciado.md, paddingHorizontal: espaciado.sm },
    estadoTitulo: {
      color: tema.textoPrincipal,
      ...tipografia.titulo,
      fontWeight: '800',
      textAlign: 'center',
    },
    estadoDetalle: {
      color: tema.textoSecundario,
      ...tipografia.cuerpoGrande,
      lineHeight: 23,
      textAlign: 'center',
    },
    cabeceraFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.lg,
    },
    tituloGrupo: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
    iconoTitulo: {
      alignItems: 'center',
      borderRadius: radios.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    titulo: {
      color: tema.textoPrincipal,
      ...tipografia.tituloGrande,
      fontWeight: '800',
      letterSpacing: -0.6,
    },
    estadoRedChip: { borderRadius: radios.pill, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
    estadoRedTexto: { fontSize: 12, fontWeight: '700' },
    heroIdentidad: { marginBottom: espaciado.xl, padding: espaciado.lg },
    heroFila: { alignItems: 'center', flexDirection: 'row', gap: espaciado.md },
    avatar: {
      alignItems: 'center',
      backgroundColor: 'rgba(255, 255, 255, 0.22)',
      borderColor: 'rgba(255, 255, 255, 0.35)',
      borderRadius: 28,
      borderWidth: 1,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    iniciales: { color: tema.heroTexto, fontSize: 20, fontWeight: '800' },
    identidadTexto: { flex: 1 },
    nombreIdentidad: { color: tema.heroTexto, fontSize: 18, fontWeight: '800' },
    negocioIdentidad: { color: tema.heroTextoSuave, fontSize: 14, marginTop: 2 },
    chipComerciante: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255, 255, 255, 0.18)',
      borderRadius: radios.pill,
      marginTop: 6,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    chipComercianteTexto: { color: tema.heroTexto, fontSize: 11, fontWeight: '700' },
    botonEditarHero: {
      backgroundColor: 'rgba(255, 255, 255, 0.2)',
      borderColor: 'rgba(255, 255, 255, 0.35)',
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 38,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    botonEditarHeroTexto: { color: tema.heroTexto, fontSize: 13, fontWeight: '800' },
    avisoOffline: {
      borderLeftWidth: 4,
      borderRadius: radios.md,
      marginBottom: espaciado.lg,
      padding: espaciado.md,
    },
    avisoOfflineTitulo: { fontWeight: '800' },
    avisoOfflineTexto: { color: tema.textoPrincipal, marginTop: 3, ...tipografia.cuerpo },
    seccionTitulo: {
      alignItems: 'center',
      flexDirection: 'row',
      marginBottom: espaciado.sm,
      marginTop: espaciado.md,
    },
    acento: { backgroundColor: tema.esmeralda, borderRadius: 3, height: 20, width: 4 },
    acentoPeligro: { backgroundColor: tema.error },
    subtitulo: { color: tema.textoPrincipal, fontSize: 18, fontWeight: '800', marginLeft: 10 },
    subtituloPeligro: { color: tema.error },
    divisor: { backgroundColor: tema.bordeSuave, height: 1 },
    filaDato: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: espaciado.lg,
      paddingVertical: 13,
    },
    etiquetaDato: { color: tema.textoSecundario, ...tipografia.cuerpo, fontWeight: '600' },
    valorDato: {
      color: tema.textoPrincipal,
      ...tipografia.cuerpoGrande,
      flexShrink: 1,
      fontWeight: '700',
      marginLeft: espaciado.md,
      textAlign: 'right',
    },
    filaAjuste: {
      alignItems: 'center',
      flexDirection: 'row',
      minHeight: 58,
      paddingHorizontal: espaciado.lg,
      paddingVertical: 11,
    },
    filaAjustePresionada: { backgroundColor: tema.superficieSecundaria },
    contenedorIconoAjuste: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.md,
      height: 38,
      justifyContent: 'center',
      marginRight: 14,
      width: 38,
    },
    textoAjuste: { flex: 1, marginRight: 10 },
    tituloAjuste: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    tituloAjusteError: { color: tema.error },
    detalleAjuste: { color: tema.textoSecundario, fontSize: 13, lineHeight: 18, marginTop: 2 },
    modalCampos: { gap: espaciado.md, paddingBottom: espaciado.sm },
    zonaTarjeta: {
      borderRadius: radios.lg,
      borderWidth: 1,
      marginTop: espaciado.xs,
      overflow: 'hidden',
    },
    zonaCabecera: {
      alignItems: 'center',
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      paddingHorizontal: espaciado.md,
      paddingVertical: 10,
    },
    zonaIcono: {
      alignItems: 'center',
      borderRadius: radios.sm,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    etiquetaZona: { color: tema.primario, ...tipografia.cuerpo, fontWeight: '800' },
    zonaFila: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 42,
      paddingHorizontal: espaciado.md,
      paddingVertical: 7,
    },
    zonaTexto: { ...tipografia.cuerpo, fontWeight: '600' },
    zonaDerecha: { alignItems: 'center', flexDirection: 'row', gap: espaciado.sm },
    zonaUtcTexto: { fontSize: 12, fontWeight: '700' },
    zonaRadio: {
      alignItems: 'center',
      borderRadius: 999,
      borderWidth: 2,
      height: 18,
      justifyContent: 'center',
      width: 18,
    },
    avisoModal: { fontWeight: '600', marginBottom: espaciado.sm },
    errorModal: { color: tema.error, fontWeight: '700' },
    textoPrivacidad: { color: tema.textoSecundario, ...tipografia.cuerpo, lineHeight: 21 },
  });
}
