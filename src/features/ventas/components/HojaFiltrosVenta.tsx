import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parseISO } from 'date-fns';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, Modal } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { listarClientes, type ClienteLocal } from '@/db/clientes.repository';
import { SelectorClienteVenta } from '@/features/ventas/components/SelectorClienteVenta';
import {
  FILTROS_DETALLADOS_INICIALES,
  type EstadoFiltro,
  type FiltrosDetallados,
  type ModalidadFiltro,
} from '@/features/ventas/hooks/useListaVentasViewModel';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type Props = {
  valorInicial: FiltrosDetallados;
  onAplicar: (filtros: FiltrosDetallados) => void;
  onCerrar: () => void;
};

const MODALIDADES: { clave: ModalidadFiltro; etiqueta: string }[] = [
  { clave: 'todas', etiqueta: 'Todas' },
  { clave: 'contado', etiqueta: 'Al contado' },
  { clave: 'credito', etiqueta: 'A crédito' },
];

const ESTADOS: { clave: EstadoFiltro; etiqueta: string }[] = [
  { clave: 'todos', etiqueta: 'Todos' },
  { clave: 'pendiente', etiqueta: 'Pendiente' },
  { clave: 'abonada', etiqueta: 'Abonada' },
  { clave: 'pagada', etiqueta: 'Pagada' },
  { clave: 'vencida', etiqueta: 'Vencida' },
  { clave: 'anulada', etiqueta: 'Anulada' },
];

const fechaCorta = (fecha: string): string => {
  if (!fecha) return 'Sin límite';
  try {
    return format(parseISO(fecha), 'dd/MM/yyyy');
  } catch {
    return fecha;
  }
};

// RF-19 CA2: hoja de filtros detallados combinables con modalidad, estado, cliente y fechas.
export function HojaFiltrosVenta({ valorInicial, onAplicar, onCerrar }: Props) {
  const insets = useContext(SafeAreaInsetsContext);
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [borrador, setBorrador] = useState<FiltrosDetallados>(valorInicial);
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [cargandoClientes, setCargandoClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState(false);
  const [mostrarDesde, setMostrarDesde] = useState(false);
  const [mostrarHasta, setMostrarHasta] = useState(false);

  useEffect(() => {
    void listarClientes('')
      .then(setClientes)
      .catch(() => setErrorClientes(true))
      .finally(() => setCargandoClientes(false));
  }, []);

  const buscar = (texto: string) => {
    setBusqueda(texto);
    setErrorClientes(false);
    void listarClientes(texto)
      .then(setClientes)
      .catch(() => setErrorClientes(true));
  };

  const seleccionarCliente = (id: string) => {
    const cliente = clientes.find((c) => c.id === id);
    setBorrador((actual) => ({
      ...actual,
      clienteId: id,
      clienteNombre: cliente?.nombre ?? '',
    }));
  };

  const quitarCliente = () =>
    setBorrador((actual) => ({ ...actual, clienteId: '', clienteNombre: '' }));

  // B-2: Limpiar solo resetea el borrador; no aplica ni toca los filtros vigentes.
  const limpiar = () => {
    setBorrador(FILTROS_DETALLADOS_INICIALES);
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={onCerrar}
      statusBarTranslucent
      transparent
      visible
    >
      <View style={styles.fondo}>
        <View accessibilityViewIsModal style={styles.hoja}>
        <View style={styles.cabecera}>
          <Text accessibilityRole="header" style={styles.titulo}>
            Filtrar ventas
          </Text>
          <Pressable accessibilityRole="button" onPress={onCerrar} style={styles.cerrar}>
            <Text style={styles.cerrarTexto}>Cerrar</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.seccion}>Modalidad</Text>
          <View style={styles.opciones}>
            {MODALIDADES.map(({ clave, etiqueta }) => {
              const activa = borrador.modalidad === clave;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: activa }}
                  key={clave}
                  onPress={() => setBorrador((actual) => ({ ...actual, modalidad: clave }))}
                  style={[styles.opcion, activa && styles.opcionActiva]}
                >
                  <Text style={styles.opcionTexto}>{etiqueta}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.seccion}>Estado</Text>
          <View style={styles.opcionesEnvolventes}>
            {ESTADOS.map(({ clave, etiqueta }) => {
              const activa = borrador.estado === clave;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: activa }}
                  key={clave}
                  onPress={() => setBorrador((actual) => ({ ...actual, estado: clave }))}
                  style={[styles.chip, activa && styles.opcionActiva]}
                >
                  <Text style={styles.opcionTexto}>{etiqueta}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.seccion}>Cliente</Text>
          <View style={styles.clienteFila}>
            <Text style={styles.clienteTexto}>{borrador.clienteNombre || 'Todos los clientes'}</Text>
            {borrador.clienteId ? (
              <Pressable accessibilityRole="button" onPress={quitarCliente}>
                <Text style={styles.quitar}>Quitar</Text>
              </Pressable>
            ) : null}
          </View>
          <SelectorClienteVenta
            cargando={cargandoClientes}
            busqueda={busqueda}
            clienteId={borrador.clienteId}
            clientes={clientes}
            error={errorClientes}
            onBuscar={buscar}
            onReintentar={() => buscar(busqueda)}
            onSeleccionar={seleccionarCliente}
            permitirCrear={false}
          />

          <Text style={styles.seccion}>Rango de fechas</Text>
          <View style={styles.fechas}>
            <Pressable
              accessibilityLabel="Elegir fecha desde"
              accessibilityRole="button"
              onPress={() => setMostrarDesde(true)}
              style={styles.fechaBoton}
            >
              <IconoLinea color={tema.primario} nombre="reloj" size={18} />
              <View style={styles.fechaTextoGrupo}>
                <Text style={styles.fechaEtiqueta}>Desde</Text>
                <Text style={styles.fechaValor}>{fechaCorta(borrador.desde)}</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityLabel="Elegir fecha hasta"
              accessibilityRole="button"
              onPress={() => setMostrarHasta(true)}
              style={styles.fechaBoton}
            >
              <IconoLinea color={tema.primario} nombre="reloj" size={18} />
              <View style={styles.fechaTextoGrupo}>
                <Text style={styles.fechaEtiqueta}>Hasta</Text>
                <Text style={styles.fechaValor}>{fechaCorta(borrador.hasta)}</Text>
              </View>
            </Pressable>
          </View>

          {mostrarDesde ? (
            <DateTimePicker
              mode="date"
              onChange={(_, fecha) => {
                setMostrarDesde(Platform.OS === 'ios');
                if (fecha) {
                  setBorrador((actual) => ({ ...actual, desde: format(fecha, 'yyyy-MM-dd') }));
                }
              }}
              value={borrador.desde ? parseISO(borrador.desde) : new Date()}
            />
          ) : null}
          {mostrarHasta ? (
            <DateTimePicker
              mode="date"
              minimumDate={borrador.desde ? parseISO(borrador.desde) : undefined}
              onChange={(_, fecha) => {
                setMostrarHasta(Platform.OS === 'ios');
                if (fecha) {
                  setBorrador((actual) => ({ ...actual, hasta: format(fecha, 'yyyy-MM-dd') }));
                }
              }}
              value={borrador.hasta ? parseISO(borrador.hasta) : new Date()}
            />
          ) : null}
        </ScrollView>

        <View style={[styles.pie, { paddingBottom: Math.max(insets?.bottom ?? 0, 12) + 12 }]}>
          <Pressable accessibilityRole="button" onPress={limpiar} style={styles.limpiar}>
            <Text style={styles.limpiarTexto}>Limpiar</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onAplicar(borrador)}
            style={styles.aplicar}
          >
            <Text style={styles.aplicarTexto}>Aplicar filtros</Text>
          </Pressable>
        </View>
      </View>
      </View>
    </Modal>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    fondo: {
      backgroundColor: tema.overlay,
      bottom: 0,
      justifyContent: 'flex-end',
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
      zIndex: 10,
    },
    hoja: {
      backgroundColor: tema.superficie,
      borderColor: tema.bordeSuave,
      borderTopLeftRadius: radios.xxl,
      borderTopRightRadius: radios.xxl,
      borderTopWidth: 1,
      maxHeight: '88%',
      paddingBottom: 8,
    },
    cabecera: {
      alignItems: 'center',
      borderBottomColor: tema.borde,
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: espaciado.xl,
      paddingVertical: 14,
    },
    titulo: { color: tema.textoPrincipal, fontSize: 20, fontWeight: '800' },
    cerrar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 6 },
    cerrarTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    contenido: { padding: espaciado.xl, paddingBottom: 8 },
    seccion: {
      color: tema.textoPrincipal,
      fontSize: 15,
      fontWeight: '800',
      marginBottom: 8,
      marginTop: espaciado.lg,
    },
    opciones: { flexDirection: 'row', gap: espaciado.sm },
    opcionesEnvolventes: { flexDirection: 'row', flexWrap: 'wrap', gap: espaciado.sm },
    opcion: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 46,
      paddingHorizontal: espaciado.sm,
    },
    chip: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 42,
      paddingHorizontal: 14,
    },
    opcionActiva: { backgroundColor: tema.exitoFondo, borderColor: tema.primario, borderWidth: 2 },
    opcionTexto: { color: tema.textoPrincipal, ...tipografia.cuerpo, fontWeight: '700' },
    clienteFila: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 10,
      minHeight: 48,
      paddingHorizontal: espaciado.md,
    },
    clienteTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 15, fontWeight: '600' },
    quitar: { color: tema.error, fontSize: 13, fontWeight: '700' },
    fechas: { flexDirection: 'row', gap: 10 },
    fechaBoton: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      gap: espaciado.sm,
      minHeight: 54,
      paddingHorizontal: espaciado.sm,
    },
    fechaTextoGrupo: { flex: 1 },
    fechaEtiqueta: { color: tema.textoSecundario, fontSize: 11, fontWeight: '700' },
    fechaValor: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '700', marginTop: 2 },
    pie: {
      borderTopColor: tema.borde,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 10,
      padding: 14,
    },
    limpiar: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 52,
    },
    limpiarTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    aplicar: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      flex: 1.4,
      justifyContent: 'center',
      minHeight: 52,
    },
    aplicarTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  });
}
