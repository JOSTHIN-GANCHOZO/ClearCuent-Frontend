import { useCallback, useEffect, useRef } from 'react';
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
import { colores } from '@/shared/theme/colores';

type PerfilScreenProps = { onRecuperar: () => void };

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

function EncabezadoSeccion({ titulo, conDivisor = false }: { titulo: string; conDivisor?: boolean }) {
  if (conDivisor) {
    return (
      <View style={styles.seccionRiesgo}>
        <View accessibilityElementsHidden style={styles.divisorRiesgo} />
        <Text accessibilityRole="header" style={styles.riesgoTitulo}>
          {titulo}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.seccionTitulo}>
      <View
        accessibilityElementsHidden
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={styles.acento}
      />
      <Text accessibilityRole="header" style={styles.subtitulo}>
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
}: {
  icono: 'privacidad' | 'logout' | 'wallet';
  titulo: string;
  detalle: string;
  deshabilitada?: boolean;
  onPress?: () => void;
  procesando?: boolean;
  tituloError?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ busy: procesando, disabled: deshabilitada }}
      disabled={deshabilitada}
      onPress={onPress}
      style={({ pressed }) => [styles.filaAjuste, pressed && styles.filaAjustePresionada]}
    >
      <View accessibilityElementsHidden style={styles.contenedorIconoAjuste}>
        {procesando ? (
          <ActivityIndicator color={colores.primario} size="small" />
        ) : (
          <IconoLinea color={colores.textoSecundario} nombre={icono} size={20} />
        )}
      </View>
      <View style={styles.textoAjuste}>
        <Text style={[styles.tituloAjuste, tituloError && styles.tituloAjusteError]}>{titulo}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.detalleAjuste}>
          {detalle}
        </Text>
      </View>
    </Pressable>
  );
}

export function PerfilScreen({ onRecuperar }: PerfilScreenProps) {
  const perfilViewModel = usePerfilViewModel();
  const router = useRouter();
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
    const etiquetas = ['Nombre', 'Negocio', 'Correo', 'Zona horaria'];
    return (
      <SafeAreaView edges={['top']} style={styles.seguro}>
        <ScrollView
          contentContainerStyle={[styles.contenido, { paddingBottom: paddingInferior }]}
          showsVerticalScrollIndicator={false}
        >
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="header"
            ref={(elemento) => {
              tituloRef.current = findNodeHandle(elemento);
            }}
            style={styles.titulo}
          >
            Cargando perfil
          </Text>
          <Text style={styles.cargaDetalle}>Esto tomará solo un momento.</Text>

          <View style={styles.tarjetaIdentidad}>
            <View accessibilityElementsHidden style={styles.avatarCarga} />
            <View style={styles.identidadTextoCarga}>
              <View accessibilityElementsHidden style={styles.lineaCargaLarga} />
              <View accessibilityElementsHidden style={styles.lineaCargaMedia} />
              <View accessibilityElementsHidden style={styles.chipCarga} />
            </View>
          </View>

          <EncabezadoSeccion titulo="Datos de la cuenta" />
          <View accessibilityState={{ busy: true }} style={styles.superficie}>
            {etiquetas.map((etiqueta, indice) => (
              <View
                accessibilityLabel={etiqueta}
                accessible
                key={etiqueta}
                style={[styles.filaDato, indice < etiquetas.length - 1 && styles.divisor]}
              >
                <Text style={styles.etiquetaDato}>{etiqueta}</Text>
                <View accessibilityElementsHidden style={styles.valorCarga} />
              </View>
            ))}
          </View>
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
      <SafeAreaView edges={estado.tipo === 'recuperable' ? ['top', 'bottom'] : ['top']} style={styles.seguro}>
        <ScrollView
          contentContainerStyle={[
            styles.contenidoEstado,
            { paddingBottom: estado.tipo === 'recuperable' ? 34 : paddingInferior },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.estadoCentro}>
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
              ref={(elemento) => {
              tituloRef.current = findNodeHandle(elemento);
            }}
              style={styles.estadoTitulo}
            >
              {contenido.titulo}
            </Text>
            <Text style={styles.estadoDetalle}>{contenido.detalle}</Text>
            {estado.tipo === 'recuperable' ? (
              <Pressable
                accessibilityRole="button"
                onPress={onRecuperar}
                style={({ pressed }) => [styles.botonPrincipal, pressed && styles.botonPresionado]}
              >
                <Text style={styles.botonPrincipalTexto}>Recuperar perfil</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => void reintentar()}
                style={({ pressed }) => [styles.botonPrincipal, pressed && styles.botonPresionado]}
              >
                <Text style={styles.botonPrincipalTexto}>Reintentar</Text>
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
    <SafeAreaView edges={['top']} style={styles.seguro}>
      <ScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: paddingInferior }]}
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" ref={(elemento) => {
              tituloRef.current = findNodeHandle(elemento);
            }} style={styles.titulo}>
          Perfil
        </Text>

        <View style={styles.tarjetaIdentidad}>
          <View
            accessibilityElementsHidden
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={styles.avatar}
          >
            {iniciales ? (
              <Text style={styles.iniciales}>{iniciales}</Text>
            ) : (
              <IconoLinea color={colores.primario} nombre="perfil" size={24} />
            )}
          </View>
          <View style={styles.identidadTexto}>
            <Text style={styles.nombreIdentidad}>{estado.perfil.nombre}</Text>
            <Text style={styles.negocioIdentidad}>{estado.perfil.negocio}</Text>
            <View style={styles.chipComerciante}>
              <Text style={styles.chipComercianteTexto}>Comerciante</Text>
            </View>
          </View>
        </View>

        <EncabezadoSeccion titulo="Datos de la cuenta" />
        <View style={styles.superficie}>
          {datos.map((dato, indice) => (
            <View
              accessibilityLabel={`${dato.etiqueta}: ${dato.valor}`}
              accessible
              key={dato.etiqueta}
              style={[styles.filaDato, indice < datos.length - 1 && styles.divisor]}
            >
              <Text style={styles.etiquetaDato}>{dato.etiqueta}</Text>
              <Text style={styles.valorDato}>{dato.valor}</Text>
            </View>
          ))}
        </View>

        <EncabezadoSeccion titulo="Ajustes" />
        <View style={styles.superficie}>
          <FilaAjuste
            deshabilitada={false}
            icono="wallet"
            titulo="Datos de cobro"
            detalle="Cuentas para tus comprobantes y recordatorios"
            onPress={() => router.push('/cuenta/datos-cobro')}
          />
          <View style={styles.divisor} />
          <FilaAjuste icono="privacidad" titulo="Privacidad y términos" detalle="Próximamente" />
          <View style={styles.divisor} />
          <FilaAjuste
            deshabilitada={cerrandoSesion}
            icono="logout"
            titulo="Cerrar sesión"
            detalle={detalleLogout}
            onPress={confirmarCierre}
            procesando={cerrandoSesion}
          />
        </View>

        <EncabezadoSeccion titulo="Zona de riesgo" conDivisor />
        <View style={styles.superficie}>
          <View accessible accessibilityState={{ disabled: true }} style={styles.filaRiesgo}>
            <Text style={styles.eliminarTitulo}>Eliminar cuenta</Text>
            <Text style={styles.detalleAjuste}>
              Disponible cuando la eliminación segura esté habilitada.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  seguro: { backgroundColor: colores.fondo, flex: 1 },
  contenido: { paddingHorizontal: 22, paddingTop: 18 },
  contenidoEstado: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18 },
  titulo: {
    color: colores.verdeProfundo,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  cargaDetalle: { color: colores.textoSecundario, fontSize: 16, lineHeight: 24, marginTop: 8 },
  tarjetaIdentidad: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 20,
    padding: 18,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colores.mentaClaro,
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  avatarCarga: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 28,
    height: 56,
    width: 56,
  },
  iniciales: { color: colores.primario, fontSize: 20, fontWeight: '800' },
  identidadTexto: { flex: 1, marginLeft: 14 },
  identidadTextoCarga: { flex: 1, justifyContent: 'center', marginLeft: 14 },
  nombreIdentidad: {
    color: colores.verdeProfundo,
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
  },
  negocioIdentidad: { color: colores.textoSecundario, fontSize: 15, lineHeight: 21, marginTop: 2 },
  chipComerciante: {
    alignSelf: 'flex-start',
    backgroundColor: colores.fondoSuave,
    borderRadius: 999,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipComercianteTexto: { color: colores.primario, fontSize: 12, fontWeight: '700' },
  lineaCargaLarga: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 5,
    height: 16,
    width: '72%',
  },
  lineaCargaMedia: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 5,
    height: 14,
    marginTop: 8,
    width: '54%',
  },
  chipCarga: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 999,
    height: 24,
    marginTop: 10,
    width: 96,
  },
  seccionTitulo: { alignItems: 'center', flexDirection: 'row', marginBottom: 12, marginTop: 24 },
  acento: { backgroundColor: colores.esmeralda, borderRadius: 3, height: 24, width: 5 },
  subtitulo: { color: colores.verdeProfundo, fontSize: 20, fontWeight: '700', marginLeft: 11 },
  superficie: {
    backgroundColor: colores.superficie,
    borderColor: colores.borde,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  filaAjustePresionada: { backgroundColor: colores.superficieSecundaria },
  filaDato: { paddingHorizontal: 16, paddingVertical: 14 },
  divisor: { borderBottomColor: colores.borde, borderBottomWidth: 1 },
  etiquetaDato: { color: colores.textoSecundario, fontSize: 14, fontWeight: '600' },
  valorDato: { color: colores.textoPrincipal, fontSize: 16, lineHeight: 23, marginTop: 4 },
  valorCarga: {
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 5,
    height: 18,
    marginTop: 7,
    width: '72%',
  },
  filaAjuste: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  contenedorIconoAjuste: {
    alignItems: 'center',
    backgroundColor: colores.superficieSecundaria,
    borderRadius: 10,
    height: 36,
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 1,
    width: 36,
  },
  textoAjuste: { flex: 1 },
  tituloAjuste: { color: colores.textoPrincipal, fontSize: 16, fontWeight: '600' },
  tituloAjusteError: { color: colores.error, fontWeight: '700' },
  detalleAjuste: { color: colores.textoSecundario, fontSize: 14, lineHeight: 20, marginTop: 4 },
  seccionRiesgo: { marginTop: 28 },
  divisorRiesgo: { backgroundColor: colores.borde, height: 1, marginBottom: 22 },
  riesgoTitulo: { color: colores.textoPrincipal, fontSize: 18, fontWeight: '700', marginBottom: 12 },
  filaRiesgo: { minHeight: 64, paddingHorizontal: 14, paddingVertical: 14 },
  eliminarTitulo: { color: colores.error, fontSize: 16, fontWeight: '700' },
  estadoCentro: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: 36 },
  estadoTitulo: {
    color: colores.verdeProfundo,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 31,
    marginTop: 20,
    textAlign: 'center',
  },
  estadoDetalle: {
    color: colores.textoSecundario,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
    textAlign: 'center',
  },
  botonPrincipal: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colores.primario,
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 26,
    minHeight: 50,
    paddingHorizontal: 18,
  },
  botonPresionado: { backgroundColor: colores.verdeProfundo },
  botonPrincipalTexto: { color: colores.superficie, fontSize: 16, fontWeight: '800' },
});
