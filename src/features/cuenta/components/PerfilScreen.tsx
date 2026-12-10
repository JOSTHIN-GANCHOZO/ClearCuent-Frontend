import { useCallback, useEffect, useMemo, useRef } from 'react';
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
import { useBarraInferior } from '@/shared/components/BarraInferiorContext';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { Halos } from '@/shared/components/ui/Fondo';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, sombras, tipografia, type PaletaTema } from '@/shared/theme/tema';

type PerfilScreenProps = { onRecuperar: () => void };

type EstilosPerfil = ReturnType<typeof crearEstilos>;

function obtenerIniciales(nombre: string): string | null {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (palabras.length === 0) return null;
  const primera = Array.from(palabras[0])[0];
  const ultima = palabras.length > 1 ? Array.from(palabras[palabras.length - 1])[0] : undefined;
  const iniciales = `${primera ?? ''}${ultima ?? ''}`.toUpperCase();
  return iniciales.length > 0 ? iniciales : null;
}

function EncabezadoSeccion({
  titulo,
  conDivisor = false,
  estilos,
}: {
  titulo: string;
  conDivisor?: boolean;
  estilos: EstilosPerfil;
}) {
  if (conDivisor) {
    return (
      <View style={estilos.seccionRiesgo}>
        <View accessibilityElementsHidden style={estilos.divisorRiesgo} />
        <Text accessibilityRole="header" style={estilos.riesgoTitulo}>
          {titulo}
        </Text>
      </View>
    );
  }

  return (
    <View style={estilos.seccionTitulo}>
      <View
        accessibilityElementsHidden
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={estilos.acento}
      />
      <Text accessibilityRole="header" style={estilos.subtitulo}>
        {titulo}
      </Text>
    </View>
  );
}

function FilaAjuste({
  icono,
  titulo,
  detalle,
  deshabilitada = true,
  onPress,
  procesando = false,
  tituloError = false,
  estilos,
}: {
  icono: 'privacidad' | 'logout' | 'wallet' | 'panel';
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
      <View accessibilityElementsHidden style={estilos.contenedorIconoAjuste}>
        {procesando ? (
          <ActivityIndicator color={tema.primario} size="small" />
        ) : (
          <IconoLinea color={tema.textoSecundario} nombre={icono} size={20} />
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
  // Compatibilidad defensiva para restauraciones/tests de una versión anterior del ViewModel.
  const cerrarSesion = perfilViewModel.cerrarSesion ?? (async () => undefined);
  const estadoLogout = perfilViewModel.estadoLogout ?? { tipo: 'inactivo' as const };
  const { altura, setOculta } = useBarraInferior();
  const tituloRef = useRef<number | null | undefined>(null);
  const recuperable = estado.tipo === 'recuperable';
  const cerrandoSesion = estadoLogout.tipo === 'procesando';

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

  const paddingInferior = Math.max(28, altura + 16);

  if (estado.tipo === 'cargando') {
    return <CargaPantalla titulo="Cargando perfil" />;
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
      <SafeAreaView edges={estado.tipo === 'recuperable' ? ['top', 'bottom'] : ['top']} style={estilos.seguro}>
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
              <Pressable
                accessibilityRole="button"
                onPress={onRecuperar}
                style={({ pressed }) => [estilos.botonPrincipal, pressed && estilos.botonPresionado]}
              >
                <Text style={estilos.botonPrincipalTexto}>Recuperar perfil</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => void reintentar()}
                style={({ pressed }) => [estilos.botonPrincipal, pressed && estilos.botonPresionado]}
              >
                <Text style={estilos.botonPrincipalTexto}>Reintentar</Text>
              </Pressable>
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
    { etiqueta: 'Zona horaria', valor: estado.perfil.zonaHoraria },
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
          ? `Tienes ${estadoLogout.pendientes} ${estadoLogout.pendientes === 1 ? 'cambio que no pudo sincronizarse' : 'cambios que no pudieron sincronizarse'}. Revisa tus clientes antes de cerrar sesión.`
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

  return (
    <SafeAreaView edges={['top']} style={estilos.seguro}>
      <Halos />
      <ScrollView
        contentContainerStyle={[estilos.contenido, { paddingBottom: paddingInferior }]}
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" ref={(elemento) => {
              tituloRef.current = findNodeHandle(elemento);
            }} style={estilos.titulo}>
          Perfil
        </Text>

        <View style={[estilos.tarjetaIdentidad, sombras(tema).media]}>
          <View
            accessibilityElementsHidden
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={estilos.avatar}
          >
            {iniciales ? (
              <Text style={estilos.iniciales}>{iniciales}</Text>
            ) : (
              <IconoLinea color={tema.primario} nombre="perfil" size={24} />
            )}
          </View>
          <View style={estilos.identidadTexto}>
            <Text style={estilos.nombreIdentidad}>{estado.perfil.nombre}</Text>
            <Text style={estilos.negocioIdentidad}>{estado.perfil.negocio}</Text>
            <View style={estilos.chipComerciante}>
              <Text style={estilos.chipComercianteTexto}>Comerciante</Text>
            </View>
          </View>
        </View>

        <EncabezadoSeccion estilos={estilos} titulo="Datos de la cuenta" />
        <View style={estilos.superficie}>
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
        </View>

        <EncabezadoSeccion estilos={estilos} titulo="Ajustes" />
        <View style={estilos.superficie}>
          <FilaAjuste
            deshabilitada={false}
            estilos={estilos}
            icono="wallet"
            titulo="Datos de cobro"
            detalle="Cuentas para tus comprobantes y recordatorios"
            onPress={() => router.push('/cuenta/datos-cobro')}
          />
          <View style={estilos.divisor} />
          <FilaAjuste
            deshabilitada={false}
            estilos={estilos}
            icono="panel"
            titulo="Apariencia"
            detalle="Claro, oscuro o sistema"
            onPress={() => router.push('/cuenta/tema' as never)}
          />
          <View style={estilos.divisor} />
          <FilaAjuste estilos={estilos} icono="privacidad" titulo="Privacidad y términos" detalle="Próximamente" />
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
        </View>

        <EncabezadoSeccion conDivisor estilos={estilos} titulo="Zona de riesgo" />
        <View style={estilos.superficie}>
          <View accessible accessibilityState={{ disabled: true }} style={estilos.filaRiesgo}>
            <Text style={estilos.eliminarTitulo}>Eliminar cuenta</Text>
            <Text style={estilos.detalleAjuste}>
              Disponible cuando la eliminación segura esté habilitada.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    seguro: { backgroundColor: tema.fondo, flex: 1 },
    contenido: { paddingHorizontal: espaciado.xl, paddingTop: 18 },
    contenidoEstado: { flexGrow: 1, paddingHorizontal: espaciado.xl, paddingTop: 18 },
    titulo: {
      color: tema.textoPrincipal,
      ...tipografia.tituloGrande,
      fontWeight: '800',
      letterSpacing: -0.6,
    },
    cargaDetalle: { color: tema.textoSecundario, ...tipografia.cuerpoGrande, lineHeight: 24, marginTop: 8 },
    tarjetaIdentidad: {
      alignItems: 'center',
      backgroundColor: tema.superficieElevada,
      borderColor: tema.vidrioBorde,
      borderRadius: radios.xl,
      borderWidth: 1,
      flexDirection: 'row',
      marginTop: espaciado.xl,
      padding: 18,
    },
    avatar: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 28,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    avatarCarga: {
      backgroundColor: tema.superficieSecundaria,
      borderRadius: 28,
      height: 56,
      width: 56,
    },
    iniciales: { color: tema.primario, fontSize: 20, fontWeight: '800' },
    identidadTexto: { flex: 1, marginLeft: 14 },
    identidadTextoCarga: { flex: 1, justifyContent: 'center', marginLeft: 14 },
    nombreIdentidad: {
      color: tema.textoPrincipal,
      fontSize: 20,
      fontWeight: '800',
      lineHeight: 26,
    },
    negocioIdentidad: { color: tema.textoSecundario, fontSize: 15, lineHeight: 21, marginTop: 2 },
    chipComerciante: {
      alignSelf: 'flex-start',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.pill,
      marginTop: 8,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipComercianteTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
    lineaCargaLarga: {
      backgroundColor: tema.esqueleto,
      borderRadius: 5,
      height: 16,
      width: '72%',
    },
    lineaCargaMedia: {
      backgroundColor: tema.esqueleto,
      borderRadius: 5,
      height: 14,
      marginTop: 8,
      width: '54%',
    },
    chipCarga: {
      backgroundColor: tema.esqueleto,
      borderRadius: 999,
      height: 24,
      marginTop: 10,
      width: 96,
    },
    seccionTitulo: { alignItems: 'center', flexDirection: 'row', marginBottom: 12, marginTop: espaciado.xxl },
    acento: { backgroundColor: tema.esmeralda, borderRadius: 3, height: 24, width: 5 },
    subtitulo: { color: tema.textoPrincipal, fontSize: 20, fontWeight: '800', marginLeft: 11 },
    superficie: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      overflow: 'hidden',
    },
    filaAjustePresionada: { backgroundColor: tema.superficieSecundaria },
    filaDato: { paddingHorizontal: espaciado.lg, paddingVertical: 14 },
    divisor: { borderBottomColor: tema.bordeSuave, borderBottomWidth: 1 },
    etiquetaDato: { color: tema.textoSecundario, fontSize: 14, fontWeight: '600' },
    valorDato: { color: tema.textoPrincipal, fontSize: 16, lineHeight: 23, marginTop: 4 },
    valorCarga: {
      backgroundColor: tema.esqueleto,
      borderRadius: 5,
      height: 18,
      marginTop: 7,
      width: '72%',
    },
    filaAjuste: {
      alignItems: 'center',
      flexDirection: 'row',
      minHeight: 64,
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    contenedorIconoAjuste: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderRadius: radios.sm,
      height: 36,
      justifyContent: 'center',
      marginRight: 12,
      width: 36,
    },
    textoAjuste: { flex: 1 },
    tituloAjuste: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '600' },
    tituloAjusteError: { color: tema.error, fontWeight: '700' },
    detalleAjuste: { color: tema.textoSecundario, fontSize: 14, lineHeight: 20, marginTop: 4 },
    seccionRiesgo: { marginTop: espaciado.xxl },
    divisorRiesgo: { backgroundColor: tema.borde, height: 1, marginBottom: 22 },
    riesgoTitulo: { color: tema.textoPrincipal, fontSize: 18, fontWeight: '700', marginBottom: 12 },
    filaRiesgo: { minHeight: 64, paddingHorizontal: 14, paddingVertical: 14 },
    eliminarTitulo: { color: tema.error, fontSize: 16, fontWeight: '700' },
    estadoCentro: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: 36 },
    estadoTitulo: {
      color: tema.textoPrincipal,
      fontSize: 24,
      fontWeight: '800',
      lineHeight: 31,
      marginTop: 20,
      textAlign: 'center',
    },
    estadoDetalle: {
      color: tema.textoSecundario,
      fontSize: 16,
      lineHeight: 24,
      marginTop: 10,
      textAlign: 'center',
    },
    botonPrincipal: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      marginTop: 26,
      minHeight: 50,
      paddingHorizontal: 18,
    },
    botonPresionado: { backgroundColor: tema.primarioFuerte },
    botonPrincipalTexto: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  });
}
