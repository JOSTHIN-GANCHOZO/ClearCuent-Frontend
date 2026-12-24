import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import type { RecordatorioItem } from '@/db/recordatorios.repository';
import {
  iniciarRecordatorioWhatsApp,
  listarRecordatoriosCuota,
  type ResultadoWhatsApp,
} from '@/services/recordatorios.service';
import { Boton } from '@/shared/components/ui/Boton';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { formatearFechaVisible } from '@/shared/fechas';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import { empujarRutaUnica } from '@/shared/navegacion';

const ETIQUETA_ESTADO: Record<RecordatorioItem['estado'], string> = {
  pendiente: 'Pendiente',
  enviado: 'Enviado',
  iniciado: 'Iniciado',
  cancelado: 'Cancelado',
};

// RF-42 / RF-43: modal compartido para recordar por WhatsApp y consultar historial por cuota.
export function HojaRecordatorioCuota({
  cuotaId,
  clienteNombre,
  visible,
  onCerrar,
}: {
  cuotaId: string | null;
  clienteNombre: string;
  visible: boolean;
  onCerrar: () => void;
}) {
  const { tema } = useTema();
  const s = useMemo(() => crearEstilos(tema), [tema]);
  const [historial, setHistorial] = useState<RecordatorioItem[]>([]);
  const [cargando, setCargando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoWhatsApp | null>(null);

  const cargarHistorial = useCallback(async (id: string, limpiarResultado = false) => {
    setCargando(true);
    if (limpiarResultado) setResultado(null);
    try {
      setHistorial(await listarRecordatoriosCuota(id));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!visible || !cuotaId) return;
    void Promise.resolve().then(() => cargarHistorial(cuotaId, true));
  }, [cargarHistorial, cuotaId, visible]);

  const alRecordar = async () => {
    if (!cuotaId || enviando) return;
    setEnviando(true);
    setResultado(null);
    try {
      const res = await iniciarRecordatorioWhatsApp(cuotaId);
      setResultado(res);
      if (res.tipo === 'iniciado') {
        await cargarHistorial(cuotaId);
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <HojaInferior onCerrar={onCerrar} titulo={`Recordar a ${clienteNombre}`} visible={visible}>
      <Boton
        cargando={enviando}
        onPress={() => void alRecordar()}
        titulo="Abrir WhatsApp con mensaje"
      />

      {resultado?.tipo === 'sinConexion' ? (
        <View style={[s.aviso, { backgroundColor: tema.informacionFondo, borderLeftColor: tema.informacion }]}>
          <Text style={[s.avisoTexto, { color: tema.informacion }]}>
            Necesitas conexión a internet para iniciar un recordatorio por WhatsApp.
          </Text>
        </View>
      ) : null}

      {resultado?.tipo === 'sinTelefono' ? (
        <View style={[s.aviso, { backgroundColor: tema.advertenciaFondo, borderLeftColor: tema.advertencia }]}>
          <Text style={[s.avisoTexto, { color: tema.advertencia }]}>
            Este cliente no tiene un teléfono registrado.
          </Text>
          {resultado.clienteId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onCerrar();
                empujarRutaUnica(router, `/clientes/${resultado.clienteId}/editar` as never);
              }}
              style={s.enlaceBoton}
            >
              <Text style={s.enlaceTexto}>Completar teléfono del cliente</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {resultado?.tipo === 'sinWhatsapp' ? (
        <View style={[s.aviso, { backgroundColor: tema.advertenciaFondo, borderLeftColor: tema.advertencia }]}>
          <Text style={[s.avisoTexto, { color: tema.textoPrincipal }]}>
            No pudimos abrir WhatsApp. Puedes copiar o compartir el mensaje manualmente:
          </Text>
          <Text selectable style={[s.mensajeCopia, { backgroundColor: tema.superficieElevada, color: tema.textoPrincipal }]}>
            {resultado.mensaje}
          </Text>
          <Boton
            compacto
            onPress={() => void Share.share({ message: resultado.mensaje })}
            titulo="Compartir / copiar mensaje"
            variante="secundario"
          />
        </View>
      ) : null}

      {resultado?.tipo === 'iniciado' ? (
        <View style={[s.aviso, { backgroundColor: tema.exitoFondo, borderLeftColor: tema.exito }]}>
          <Text style={[s.avisoTexto, { color: tema.exito }]}>
            Recordatorio registrado como iniciado.
          </Text>
        </View>
      ) : null}

      <Text style={s.seccion}>Historial de esta cuota</Text>
      {cargando ? (
        <ActivityIndicator color={tema.primario} size="small" />
      ) : historial.length === 0 ? (
        <Text style={s.vacio}>Aún no se han registrado recordatorios para esta cuota.</Text>
      ) : (
        <View style={s.lista}>
          {historial.slice(0, 5).map((item) => (
            <View key={item.id} style={s.fila}>
              <Text style={s.filaCanal}>
                {item.canal === 'whatsapp' ? 'WhatsApp' : 'Push'} · {ETIQUETA_ESTADO[item.estado]}
              </Text>
              <Text style={s.filaFecha}>{formatearFechaVisible(item.fechaEnvio.slice(0, 10))}</Text>
            </View>
          ))}
        </View>
      )}
    </HojaInferior>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    aviso: { borderLeftWidth: 4, borderRadius: radios.md, gap: espaciado.sm, marginTop: espaciado.md, padding: espaciado.md },
    avisoTexto: { fontWeight: '600' },
    enlaceBoton: { alignSelf: 'flex-start', paddingVertical: 4 },
    enlaceTexto: { color: tema.primario, fontWeight: '800' },
    mensajeCopia: { borderRadius: radios.md, padding: espaciado.sm, ...tipografia.cuerpo },
    seccion: { color: tema.textoPrincipal, fontWeight: '800', marginBottom: espaciado.sm, marginTop: espaciado.lg },
    vacio: { color: tema.textoSecundario, ...tipografia.cuerpo },
    lista: { gap: espaciado.sm },
    fila: {
      alignItems: 'center',
      borderBottomColor: tema.bordeSuave,
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    filaCanal: { color: tema.textoPrincipal, fontWeight: '700' },
    filaFecha: { color: tema.textoSecundario, ...tipografia.cuerpo },
  });
}
