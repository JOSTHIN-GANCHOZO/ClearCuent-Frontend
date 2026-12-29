import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  listarProductosActivosCatalogo,
  type ProductoCatalogoLocal,
} from '@/db/productos.repository';
import { obtenerUrlApi } from '@/services/api/configuracionApi';
import { hayConexion } from '@/services/conexion.service';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { BotonCerrarModal, ModalImagenAmpliada } from '@/shared/components/ui/ModalImagenAmpliada';
import { formatearDinero, textoACentavos } from '@/shared/dinero';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';
import {
  sincronizarCuenta,
  suscribirSyncCompletado,
} from '@/sync/coordinadorSync.service';

export type ItemVentaManual = {
  lineaId?: string;
  productoId?: string;
  concepto: string;
  cantidad: number;
  precioUnitario: number;
};

type Props = {
  items: readonly ItemVentaManual[];
  total: number;
  onActualizar: (indice: number, cambio: Partial<ItemVentaManual>) => void;
  onQuitar: (indice: number) => void;
  onAgregar: () => void;
  onReemplazarItems?: (items: ItemVentaManual[]) => void;
};

// RF-15 CA1-CA3 / RF-39: editor de ítems con soporte opcional de catálogo sincronizado.
export function EditorItemsVenta({
  items,
  total,
  onActualizar,
  onQuitar,
  onAgregar,
  onReemplazarItems,
}: Props) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);

  const [catalogo, setCatalogo] = useState<ProductoCatalogoLocal[]>([]);
  const [indiceCatalogo, setIndiceCatalogo] = useState<number | null>(null);
  const [busquedaCatalogo, setBusquedaCatalogo] = useState('');
  const [seleccionados, setSeleccionados] = useState<Record<string, number>>({});
  const [actualizandoCatalogo, setActualizandoCatalogo] = useState(false);
  const [fotoAmpliada, setFotoAmpliada] = useState<{ nombre: string; uri: string } | null>(null);
  const [preciosTexto, setPreciosTexto] = useState<Record<string, string>>({});
  const [focoPrecioClave, setFocoPrecioClave] = useState<string | null>(null);
  const montadoRef = useRef(true);
  const secuenciaRef = useRef(0);

  const obtenerClaveItem = (item: ItemVentaManual, indice: number): string => {
    if (item.lineaId) return item.lineaId;
    return `item-${indice}-${item.productoId ?? 'manual'}`;
  };

  useEffect(() => () => {
    montadoRef.current = false;
  }, []);

  const origenApi = useMemo(() => {
    try {
      return obtenerUrlApi().origin;
    } catch {
      return '';
    }
  }, []);

  const resolverImagenUrl = (url: string | null): string | null => {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/') && origenApi) return `${origenApi}${url}`;
    return url;
  };

  useEffect(() => {
    let activo = true;
    const recargarCatalogo = () => {
      void listarProductosActivosCatalogo()
        .then((productos) => {
          if (activo) setCatalogo(productos);
        })
        .catch(() => {
          // Sin catálogo sincronizado se mantiene la captura manual sin bloquear la venta.
        });
    };
    recargarCatalogo();
    const desuscribir = suscribirSyncCompletado(recargarCatalogo);
    return () => {
      activo = false;
      desuscribir();
    };
  }, []);

  const catalogoFiltrado = useMemo(() => {
    const q = busquedaCatalogo.trim().toLowerCase();
    if (!q) return catalogo;
    return catalogo.filter(
      (p) =>
        p.nombre.toLowerCase().includes(q) ||
        (p.codigo ?? '').toLowerCase().includes(q) ||
        (p.categoria ?? '').toLowerCase().includes(q),
    );
  }, [busquedaCatalogo, catalogo]);

  const totalProductosSeleccionados = useMemo(
    () => Object.values(seleccionados).filter((c) => c > 0).length,
    [seleccionados],
  );

  const alternarProducto = (producto: ProductoCatalogoLocal) => {
    setSeleccionados((prev) => {
      const actual = prev[producto.id] ?? 0;
      if (actual > 0) {
        const copia = { ...prev };
        delete copia[producto.id];
        return copia;
      }
      return { ...prev, [producto.id]: 1 };
    });
  };

  const cambiarCantidadSeleccionada = (productoId: string, delta: number) => {
    setSeleccionados((prev) => {
      const siguiente = (prev[productoId] ?? 0) + delta;
      if (siguiente <= 0) {
        const copia = { ...prev };
        delete copia[productoId];
        return copia;
      }
      return { ...prev, [productoId]: siguiente };
    });
  };

  const confirmarSeleccionCatalogo = () => {
    if (indiceCatalogo === null) return;
    const elegidos = catalogo
      .filter((p) => (seleccionados[p.id] ?? 0) > 0)
      .map((p) => ({
        lineaId: `cat-${p.id}-${++secuenciaRef.current}`,
        productoId: p.id,
        concepto: p.nombre,
        cantidad: seleccionados[p.id],
        precioUnitario: p.precio,
      }));
    if (elegidos.length === 0) return;

    if (onReemplazarItems) {
      const base = [...items];
      base[indiceCatalogo] = elegidos[0];
      const restantes = elegidos.slice(1);
      if (restantes.length > 0) {
        base.splice(indiceCatalogo + 1, 0, ...restantes);
      }
      onReemplazarItems(base);
      const nuevosPrecios: Record<string, string> = {};
      base.forEach((it, idx) => {
        if (it.precioUnitario > 0) {
          nuevosPrecios[obtenerClaveItem(it, idx)] = (it.precioUnitario / 100)
            .toFixed(2)
            .replace('.', ',');
        }
      });
      setPreciosTexto(nuevosPrecios);
    } else {
      const primero = elegidos[0];
      onActualizar(indiceCatalogo, primero);
      const clave = primero.lineaId ?? `cat-${primero.productoId}`;
      setPreciosTexto((prev) => ({
        ...prev,
        [clave]: (primero.precioUnitario / 100).toFixed(2).replace('.', ','),
      }));
    }
    setSeleccionados({});
    setIndiceCatalogo(null);
    setBusquedaCatalogo('');
  };

  const cambiarPrecioTexto = (indice: number, clave: string, texto: string) => {
    setPreciosTexto((prev) => ({ ...prev, [clave]: texto }));
    onActualizar(indice, { precioUnitario: textoACentavos(texto) ?? 0 });
  };

  const resetearAManual = (indice: number, clave: string) => {
    setPreciosTexto((prev) => ({ ...prev, [clave]: '' }));
    onActualizar(indice, {
      lineaId: clave,
      productoId: undefined,
      concepto: '',
      cantidad: 1,
      precioUnitario: 0,
    });
  };

  const abrirCatalogo = (indice: number) => {
    setBusquedaCatalogo('');
    setSeleccionados({});
    setIndiceCatalogo(indice);
    setActualizandoCatalogo(true);
    void (async () => {
      try {
        if (await hayConexion()) {
          await sincronizarCuenta();
        }
        const productos = await listarProductosActivosCatalogo();
        if (montadoRef.current) setCatalogo(productos);
      } catch {
        // Conserva el catálogo local si falla la red o la sincronización.
      } finally {
        if (montadoRef.current) setActualizandoCatalogo(false);
      }
    })();
  };

  return (
    <>
      {items.map((item, indice) => {
        const clave = obtenerClaveItem(item, indice);
        const esDeCatalogo = Boolean(item.productoId);
        const productoCatalogo = item.productoId
          ? catalogo.find((p) => p.id === item.productoId)
          : undefined;
        const stockDisponible = productoCatalogo?.stock ?? null;
        const valorPrecio =
          focoPrecioClave === clave
            ? (preciosTexto[clave] ?? '')
            : item.precioUnitario > 0
              ? (item.precioUnitario / 100).toFixed(2).replace('.', ',')
              : (preciosTexto[clave] ?? '');
        return (
        <View key={clave} style={styles.tarjeta}>
          <View style={styles.tarjetaCabecera}>
            <View style={styles.cabeceraIzquierda}>
              <View style={styles.indiceChip}>
                <Text style={styles.indiceTexto}>Ítem {indice + 1}</Text>
              </View>
              {catalogo.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => abrirCatalogo(indice)}
                  style={styles.catalogoChip}
                >
                  <Text style={styles.catalogoChipTexto}>
                    {esDeCatalogo ? 'Cambiar' : 'Del catálogo'}
                  </Text>
                </Pressable>
              ) : null}
              {esDeCatalogo ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => resetearAManual(indice, clave)}
                  style={styles.manualChip}
                >
                  <Text style={styles.manualChipTexto}>Manual</Text>
                </Pressable>
              ) : null}
            </View>
            {items.length > 1 ? (
              <Pressable accessibilityRole="button" onPress={() => onQuitar(indice)}>
                <Text style={styles.eliminar}>Quitar</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.etiqueta}>Descripción</Text>
          <TextInput
            accessibilityLabel={`Descripción del ítem ${indice + 1}`}
            editable={!esDeCatalogo}
            maxLength={160}
            placeholder="Ej. Camiseta deportiva"
            placeholderTextColor={tema.textoPlaceholder}
            onChangeText={(concepto) => onActualizar(indice, { concepto, productoId: undefined })}
            style={[styles.input, esDeCatalogo && styles.inputBloqueado]}
            value={item.concepto}
          />

          <View style={styles.fila}>
            <View style={styles.mitad}>
              <Text style={styles.etiqueta}>Cantidad</Text>
              <TextInput
                accessibilityLabel={`Cantidad del ítem ${indice + 1}`}
                keyboardType="number-pad"
                placeholder="1"
                placeholderTextColor={tema.textoPlaceholder}
                onChangeText={(v) => onActualizar(indice, { cantidad: Number(v) || 0 })}
                style={styles.input}
                value={item.cantidad ? String(item.cantidad) : ''}
              />
              {item.cantidad <= 0 ? (
                <Text style={styles.error}>Debe ser mayor que cero.</Text>
              ) : stockDisponible !== null && stockDisponible <= 0 ? (
                <Text style={styles.avisoStock}>Sin stock local (0 disp.).</Text>
              ) : stockDisponible !== null && item.cantidad > stockDisponible ? (
                <Text style={styles.avisoStock}>
                  Supera el stock local ({stockDisponible} disp.).
                </Text>
              ) : null}
            </View>
            <View style={styles.mitad}>
              <Text style={styles.etiqueta}>Precio unitario</Text>
              <View style={[styles.inputDinero, esDeCatalogo && styles.inputBloqueado]}>
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                  style={styles.simboloDinero}
                >
                  $
                </Text>
                <TextInput
                  accessibilityLabel={`Precio del item ${indice + 1} en dolares`}
                  editable={!esDeCatalogo}
                  keyboardType="decimal-pad"
                  onBlur={() => setFocoPrecioClave((actual) => (actual === clave ? null : actual))}
                  onChangeText={(v) => cambiarPrecioTexto(indice, clave, v)}
                  onFocus={() => setFocoPrecioClave(clave)}
                  placeholder="0,00"
                  placeholderTextColor={tema.textoPlaceholder}
                  style={styles.inputDineroCampo}
                  value={valorPrecio}
                />
              </View>
              {item.precioUnitario <= 0 ? (
                <Text style={styles.error}>Ingresa un precio válido.</Text>
              ) : null}
            </View>
          </View>

          {item.cantidad > 0 && item.precioUnitario > 0 ? (
            <Text style={styles.subtotal}>
              Subtotal{' '}
              {Number.isSafeInteger(item.cantidad * item.precioUnitario)
                ? formatearDinero(item.cantidad * item.precioUnitario)
                : '—'}
            </Text>
          ) : null}
        </View>
        );
      })}

      <Pressable accessibilityRole="button" onPress={onAgregar} style={styles.agregar}>
        <IconoLinea color={tema.primario} nombre="mas" size={18} />
        <Text style={styles.secundarioTexto}>Agregar ítem</Text>
      </Pressable>

      <View style={styles.totalTarjeta}>
        <Text style={styles.totalEtiqueta}>Total de la venta</Text>
        <Text accessibilityLiveRegion="polite" style={styles.totalMonto}>
          {formatearDinero(total)}
        </Text>
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setIndiceCatalogo(null)}
        statusBarTranslucent
        transparent
        visible={indiceCatalogo !== null}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalFondo}
        >
          <View style={styles.modalCaja}>
            <View style={styles.modalCabecera}>
              <Text style={styles.modalTitulo}>Catálogo de productos</Text>
              <BotonCerrarModal
                accessibilityLabel="Cerrar catálogo de productos"
                onPress={() => setIndiceCatalogo(null)}
              />
            </View>

            <TextInput
              accessibilityLabel="Buscar producto en catálogo"
              onChangeText={setBusquedaCatalogo}
              placeholder="Buscar por nombre, código o categoría..."
              placeholderTextColor={tema.textoPlaceholder}
              style={styles.modalBuscador}
              value={busquedaCatalogo}
            />

            {actualizandoCatalogo ? (
              <View style={styles.modalActualizando}>
                <ActivityIndicator color={tema.primario} size="small" />
                <Text style={styles.modalActualizandoTexto}>Actualizando catálogo...</Text>
              </View>
            ) : null}

            <FlatList
              data={catalogoFiltrado}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                <Text style={styles.modalVacio}>No hay productos que coincidan.</Text>
              }
              renderItem={({ item }) => {
                const uriImagen = resolverImagenUrl(item.imagenUrl);
                const cantSel = seleccionados[item.id] ?? 0;
                const marcado = cantSel > 0;
                return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: marcado }}
                  onPress={() => alternarProducto(item)}
                  style={[styles.productoFila, marcado && styles.productoFilaMarcada]}
                >
                  {uriImagen ? (
                    <Pressable
                      accessibilityLabel={`Ver foto de ${item.nombre}`}
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => setFotoAmpliada({ nombre: item.nombre, uri: uriImagen })}
                    >
                      <Image source={{ uri: uriImagen }} style={styles.productoImagen} />
                    </Pressable>
                  ) : (
                    <View style={styles.productoImagenVacia}>
                      <IconoLinea color={tema.primario} nombre="venta" size={18} />
                    </View>
                  )}
                  <View style={styles.productoInfo}>
                    <Text numberOfLines={1} style={styles.productoNombre}>
                      {item.nombre}
                    </Text>
                    <View style={styles.productoMetaFila}>
                      {item.codigo ? (
                        <Text numberOfLines={1} style={styles.productoCodigo}>
                          {item.codigo}
                        </Text>
                      ) : null}
                      {item.categoria ? (
                        <Text numberOfLines={1} style={styles.productoCategoria}>
                          {item.categoria}
                        </Text>
                      ) : null}
                    </View>
                    {item.stock !== null ? (
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.stockTexto,
                          item.stock <= 0
                            ? styles.stockTextoDanger
                            : item.stockMinimo !== null && item.stock <= item.stockMinimo
                              ? styles.stockTextoWarn
                              : null,
                        ]}
                      >
                        {item.stock <= 0 ? 'Agotado (0)' : `Stock: ${item.stock} disp.`}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.productoDerecha}>
                    <Text style={styles.productoPrecio}>{formatearDinero(item.precio)}</Text>
                    {marcado ? (
                      <View style={styles.cantidadStepper}>
                        <Pressable
                          accessibilityLabel={`Disminuir ${item.nombre}`}
                          accessibilityRole="button"
                          hitSlop={6}
                          onPress={() => cambiarCantidadSeleccionada(item.id, -1)}
                          style={styles.stepperMini}
                        >
                          <Text style={styles.stepperMiniTexto}>-</Text>
                        </Pressable>
                        <Text style={styles.stepperMiniValor}>{cantSel}</Text>
                        <Pressable
                          accessibilityLabel={`Aumentar ${item.nombre}`}
                          accessibilityRole="button"
                          hitSlop={6}
                          onPress={() => cambiarCantidadSeleccionada(item.id, 1)}
                          style={styles.stepperMini}
                        >
                          <Text style={styles.stepperMiniTexto}>+</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
                );
              }}
              style={styles.modalLista}
            />
            {totalProductosSeleccionados > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={confirmarSeleccionCatalogo}
                style={styles.confirmarCatalogoBoton}
              >
                <Text style={styles.confirmarCatalogoTexto}>
                  Agregar {totalProductosSeleccionados}{' '}
                  {totalProductosSeleccionados === 1 ? 'producto' : 'productos'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ModalImagenAmpliada
        onCerrar={() => setFotoAmpliada(null)}
        titulo={fotoAmpliada?.nombre ?? ''}
        uri={fotoAmpliada?.uri ?? null}
        visible={fotoAmpliada !== null}
      />
    </>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    tarjeta: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      marginBottom: espaciado.md,
      padding: 14,
    },
    tarjetaCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    cabeceraIzquierda: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    indiceChip: {
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    indiceTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
    catalogoChip: {
      backgroundColor: tema.fondo,
      borderColor: tema.primario,
      borderRadius: radios.pill,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    catalogoChipTexto: { color: tema.primario, fontSize: 12, fontWeight: '700' },
    manualChip: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    manualChipTexto: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600' },
    inputBloqueado: { opacity: 0.72 },
    etiqueta: {
      color: tema.textoPrincipal,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 6,
      marginTop: 14,
    },
    input: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    inputDinero: {
      alignItems: 'center',
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 50,
      paddingHorizontal: espaciado.md,
    },
    simboloDinero: { color: tema.primario, fontSize: 18, fontWeight: '800', marginRight: 6 },
    inputDineroCampo: {
      color: tema.textoPrincipal,
      flex: 1,
      fontSize: 16,
      minHeight: 48,
      paddingVertical: 0,
    },
    fila: { flexDirection: 'row', gap: 10 },
    mitad: { flex: 1 },
    error: { color: tema.error, fontSize: 13, marginTop: 6 },
    eliminar: { color: tema.error, fontSize: 13, fontWeight: '700' },
    subtotal: {
      color: tema.textoSecundario,
      fontSize: 13,
      fontWeight: '600',
      marginTop: espaciado.md,
      textAlign: 'right',
    },
    agregar: {
      alignItems: 'center',
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderStyle: 'dashed',
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: espaciado.sm,
      justifyContent: 'center',
      marginBottom: espaciado.md,
      minHeight: 50,
    },
    secundarioTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    totalTarjeta: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.lg,
      flexDirection: 'row',
      justifyContent: 'space-between',
      padding: espaciado.lg,
    },
    totalEtiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '600' },
    totalMonto: { color: tema.textoPrincipal, ...tipografia.subtitulo, fontWeight: '800' },
    modalFondo: {
      backgroundColor: 'rgba(0,0,0,0.45)',
      flex: 1,
      justifyContent: 'center',
      padding: espaciado.lg,
    },
    modalCaja: {
      backgroundColor: tema.superficieElevada,
      borderColor: tema.borde,
      borderRadius: radios.xl,
      borderWidth: 1,
      flexShrink: 1,
      maxHeight: '85%',
      padding: espaciado.lg,
    },
    modalCabecera: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: espaciado.md,
    },
    modalTitulo: {
      color: tema.textoPrincipal,
      flex: 1,
      marginRight: espaciado.sm,
      ...tipografia.subtitulo,
      fontWeight: '800',
    },
    modalBuscador: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 15,
      marginBottom: espaciado.md,
      minHeight: 44,
      paddingHorizontal: espaciado.md,
    },
    modalLista: { flexGrow: 0 },
    modalActualizando: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      marginBottom: espaciado.sm,
    },
    modalActualizandoTexto: { color: tema.textoSecundario, fontSize: 12, fontWeight: '600' },
    modalVacio: {
      color: tema.textoSecundario,
      paddingVertical: espaciado.xl,
      textAlign: 'center',
    },
    productoFila: {
      alignItems: 'center',
      borderBottomColor: tema.borde,
      borderBottomWidth: 1,
      borderRadius: radios.md,
      flexDirection: 'row',
      gap: espaciado.md,
      paddingHorizontal: 6,
      paddingVertical: 10,
    },
    productoFilaMarcada: {
      backgroundColor: tema.exitoFondo,
    },
    productoImagen: {
      borderRadius: radios.md,
      height: 44,
      width: 44,
    },
    productoImagenVacia: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    productoInfo: { flex: 1 },
    productoNombre: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    productoMetaFila: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
    productoCodigo: {
      backgroundColor: tema.fondo,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      color: tema.textoSecundario,
      fontSize: 11,
      fontWeight: '700',
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    productoCategoria: { color: tema.textoSecundario, fontSize: 12 },
    productoDerecha: { alignItems: 'flex-end', gap: 6 },
    productoPrecio: { color: tema.primario, fontSize: 15, fontWeight: '800' },
    cantidadStepper: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    stepperMini: {
      alignItems: 'center',
      height: 22,
      justifyContent: 'center',
      width: 22,
    },
    stepperMiniTexto: { color: tema.primario, fontSize: 16, fontWeight: '800' },
    stepperMiniValor: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '800', minWidth: 14, textAlign: 'center' },
    confirmarCatalogoBoton: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.pill,
      justifyContent: 'center',
      marginTop: espaciado.md,
      minHeight: 46,
      paddingHorizontal: espaciado.lg,
    },
    confirmarCatalogoTexto: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
    stockTexto: {
      color: tema.exito,
      fontSize: 12,
      fontWeight: '600',
      marginTop: 2,
    },
    stockTextoWarn: {
      color: '#d97706',
    },
    stockTextoDanger: {
      color: tema.error,
    },
    avisoStock: {
      color: '#d97706',
      fontSize: 12,
      fontWeight: '600',
      marginTop: 4,
    },
  });
}
