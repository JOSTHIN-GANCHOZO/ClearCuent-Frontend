import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
  enviarSolicitudOnline,
  listarMisSolicitudesOnline,
  type CategoriaSolicitud,
  type EstadoSolicitud,
  type SolicitudMejora,
} from '@/services/solicitudes.service';
import { Boton } from '@/shared/components/ui/Boton';
import { CargaPantalla } from '@/shared/components/ui/CargaPantalla';
import { EncabezadoPantalla } from '@/shared/components/ui/Encabezado';
import { Halos } from '@/shared/components/ui/Fondo';
import { Tarjeta } from '@/shared/components/ui/Tarjeta';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

const CATEGORIAS: { clave: CategoriaSolicitud; titulo: string }[] = [
  { clave: 'mejora', titulo: 'Mejora' },
  { clave: 'nueva_funcion', titulo: 'Nueva función' },
  { clave: 'fallo', titulo: 'Fallo' },
];

const etiquetaEstado = (estado: EstadoSolicitud): string => {
  if (estado === 'en_revision') return 'En revisión';
  if (estado === 'implementada') return 'Implementada';
  if (estado === 'descartada') return 'Descartada';
  return 'Pendiente';
};

const tonoEstado = (estado: EstadoSolicitud, tema: PaletaTema): { fondo: string; texto: string } => {
  if (estado === 'implementada') return { fondo: tema.exitoFondo, texto: tema.exito };
  if (estado === 'en_revision') return { fondo: tema.advertenciaFondo, texto: tema.advertencia };
  if (estado === 'descartada') return { fondo: tema.errorFondo, texto: tema.error };
  return { fondo: tema.informacionFondo, texto: tema.informacion };
};

export function SolicitudesScreen() {
  const { tema } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);

  const [cargando, setCargando] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);
  const [solicitudes, setSolicitudes] = useState<SolicitudMejora[]>([]);
  const [categoria, setCategoria] = useState<CategoriaSolicitud>('mejora');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    const resp = await listarMisSolicitudesOnline();
    if (resp.tipo === 'sinConexion') {
      setSinConexion(true);
    } else if (resp.tipo === 'exito') {
      setSinConexion(false);
      setSolicitudes(resp.solicitudes);
    }
    setCargando(false);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const valido = titulo.trim().length >= 3 && descripcion.trim().length >= 10;

  const enviar = async () => {
    if (!valido || enviando) return;
    setEnviando(true);
    setAviso(null);
    const resp = await enviarSolicitudOnline({
      categoria,
      titulo: titulo.trim(),
      descripcion: descripcion.trim(),
    });
    setEnviando(false);
    if (resp.tipo === 'exito') {
      setSolicitudes((prev) => [resp.solicitud, ...prev]);
      setTitulo('');
      setDescripcion('');
      setAviso({ tipo: 'ok', texto: 'Tu solicitud fue enviada al administrador.' });
    } else if (resp.tipo === 'sinConexion') {
      setSinConexion(true);
      setAviso({ tipo: 'error', texto: 'Necesitas conexión a internet para enviar solicitudes.' });
    } else if (resp.tipo === 'limiteDiario') {
      setAviso({ tipo: 'error', texto: 'Alcanzaste el límite de 3 solicitudes cada 24 horas.' });
    } else {
      setAviso({ tipo: 'error', texto: 'No se pudo enviar la solicitud. Intenta de nuevo.' });
    }
  };

  if (cargando) {
    return <CargaPantalla titulo="Cargando solicitudes" />;
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={s.segura}>
      <Halos />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={s.flex}
      >
        <ScrollView contentContainerStyle={s.contenido} showsVerticalScrollIndicator={false}>
          <EncabezadoPantalla
            subtitulo="Envía ideas o reportes al administrador de ClearCuent."
            titulo="Sugerencias y mejoras"
          />

          {sinConexion ? (
            <Tarjeta estilo={s.avisoTarjeta}>
              <Text style={s.avisoTexto}>
                Sin conexión: conéctate a internet para enviar o consultar tus solicitudes.
              </Text>
            </Tarjeta>
          ) : null}

          <Tarjeta estilo={s.tarjeta}>
            <Text style={s.seccionTitulo}>Nueva solicitud</Text>
            <View style={s.categorias}>
              {CATEGORIAS.map((c) => {
                const activa = categoria === c.clave;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={c.clave}
                    onPress={() => setCategoria(c.clave)}
                    style={[s.catPill, activa && s.catPillActiva]}
                  >
                    <Text style={[s.catTexto, activa && s.catTextoActivo]}>{c.titulo}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.etiqueta}>Título corto</Text>
            <TextInput
              maxLength={120}
              onChangeText={setTitulo}
              placeholder="Ej. Exportar resumen mensual"
              placeholderTextColor={tema.textoApagado}
              style={s.input}
              value={titulo}
            />

            <Text style={s.etiqueta}>Descripción (mín. 10 caracteres)</Text>
            <TextInput
              maxLength={1000}
              multiline
              onChangeText={setDescripcion}
              placeholder="Cuéntanos qué necesitas y cómo ayudaría a tu negocio..."
              placeholderTextColor={tema.textoApagado}
              style={[s.input, s.textarea]}
              textAlignVertical="top"
              value={descripcion}
            />

            {aviso ? (
              <Text style={[s.feedback, aviso.tipo === 'error' ? s.feedbackError : s.feedbackOk]}>
                {aviso.texto}
              </Text>
            ) : null}

            <Text style={s.itemFecha}>Puedes enviar hasta 3 solicitudes cada 24 horas.</Text>

            <Boton
              cargando={enviando}
              deshabilitado={!valido || sinConexion}
              onPress={() => void enviar()}
              titulo="Enviar solicitud"
            />
          </Tarjeta>

          <Text style={s.listaHeader}>Mis solicitudes ({solicitudes.length})</Text>
          {solicitudes.length === 0 ? (
            <Tarjeta estilo={s.tarjeta}>
              <Text style={s.vacioTexto}>Aún no has enviado solicitudes.</Text>
            </Tarjeta>
          ) : (
            solicitudes.map((item) => {
              const tono = tonoEstado(item.estado, tema);
              return (
              <Tarjeta estilo={s.itemTarjeta} key={item.id}>
                <View style={s.itemCabecera}>
                  <Text style={s.itemTitulo}>{item.titulo}</Text>
                  <View style={[s.badge, { backgroundColor: tono.fondo }]}>
                    <Text style={[s.badgeTexto, { color: tono.texto }]}>
                      {etiquetaEstado(item.estado)}
                    </Text>
                  </View>
                </View>
                <Text style={s.itemDesc}>{item.descripcion}</Text>
                {item.nota_admin ? (
                  <View style={s.notaAdmin}>
                    <Text style={s.notaAdminTexto}>Respuesta: {item.nota_admin}</Text>
                  </View>
                ) : null}
                <Text style={s.itemFecha}>
                  {formatearFechaVisible(item.creado_en.slice(0, 10))}
                </Text>
              </Tarjeta>
              );
            })
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    segura: { backgroundColor: tema.fondo, flex: 1 },
    flex: { flex: 1 },
    contenido: { gap: espaciado.md, padding: espaciado.xl, paddingBottom: espaciado.xxhuge },
    tarjeta: { gap: espaciado.sm },
    avisoTarjeta: { backgroundColor: tema.informacionFondo },
    avisoTexto: { color: tema.informacion, ...tipografia.cuerpo, fontWeight: '600' },
    seccionTitulo: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800' },
    categorias: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    catPill: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    catPillActiva: { backgroundColor: tema.primario, borderColor: tema.primario },
    catTexto: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700' },
    catTextoActivo: { color: '#FFFFFF' },
    etiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700', marginTop: 4 },
    input: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 15,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    textarea: { minHeight: 96 },
    feedback: { fontSize: 13, fontWeight: '700' },
    feedbackOk: { color: tema.exito },
    feedbackError: { color: tema.error },
    listaHeader: {
      color: tema.textoPrincipal,
      ...tipografia.subtitulo,
      fontWeight: '800',
      marginTop: espaciado.sm,
    },
    vacioTexto: { color: tema.textoSecundario, ...tipografia.cuerpo },
    itemTarjeta: { gap: 8 },
    itemCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    itemTitulo: { color: tema.textoPrincipal, flex: 1, fontSize: 15, fontWeight: '800' },
    badge: { backgroundColor: tema.mentaClaro, borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 4 },
    badgeTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
    itemDesc: { color: tema.textoSecundario, ...tipografia.cuerpo },
    notaAdmin: {
      backgroundColor: tema.superficieSecundaria,
      borderLeftColor: tema.primario,
      borderLeftWidth: 3,
      borderRadius: radios.sm,
      padding: 10,
    },
    notaAdminTexto: { color: tema.textoPrincipal, fontSize: 13 },
    itemFecha: { color: tema.textoApagado, fontSize: 12 },
  });
}
