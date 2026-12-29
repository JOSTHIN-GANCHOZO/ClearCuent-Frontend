import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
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
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import {
  listarProductosActivosCatalogo,
  type ProductoCatalogoLocal,
} from '@/db/productos.repository';
import type { ItemCarritoCredito } from '@/features/ventas/hooks/useVentaCreditoViewModel';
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

type Props = {
  items: readonly ItemCarritoCredito[];
  eliminadoReciente: { item: ItemCarritoCredito; indice: number } | null;
  reducirMovimiento: boolean;
  onActualizar: (indice: number, cambio: Partial<ItemCarritoCredito>) => void;
  onAgregar: (item: Omit<ItemCarritoCredito, 'lineaId'>) => void;
  onQuitar: (indice: number) => void;
  onDeshacerEliminacion: () => void;
  onLimpiarEliminado: () => void;
  onReemplazar: (items: ItemCarritoCredito[]) => void;
};

type EditorEstado =
  | { tipo: 'manualNueva' }
  | { tipo: 'editar'; indice: number; item: ItemCarritoCredito }
  | null;

// RF-15/RF-17: carrito compacto con identidad estable por línea y panel separado de catálogo.
export function CarritoCredito({
  items,
  eliminadoReciente,
  reducirMovimiento,
  onActualizar,
  onAgregar,
  onQuitar,
  onDeshacerEliminacion,
  onLimpiarEliminado,
  onReemplazar,
}: Props) {
  const { tema } = useTema();
  const insets = useContext(SafeAreaInsetsContext);
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const paddingInferiorModal = Math.max(espaciado.lg, (insets?.bottom ?? 0) + espaciado.md);

  const [catalogo, setCatalogo] = useState<ProductoCatalogoLocal[]>([]);
  const [cargandoCatalogo, setCargandoCatalogo] = useState(false);
  const [errorCatalogo, setErrorCatalogo] = useState(false);
  const [catalogoVisible, setCatalogoVisible] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [seleccionados, setSeleccionados] = useState<Record<string, number>>({});
  const [seleccionInicial, setSeleccionInicial] = useState<Record<string, number>>({});
  const [confirmarDescartarCatalogo, setConfirmarDescartarCatalogo] = useState(false);
  const [fotoAmpliada, setFotoAmpliada] = useState<{ nombre: string; uri: string } | null>(null);

  const [editor, setEditor] = useState<EditorEstado>(null);
  const [edConcepto, setEdConcepto] = useState('');
  const [edCantidad, setEdCantidad] = useState(1);
  const [edPrecioTexto, setEdPrecioTexto] = useState('');
  const [edPrecioTocado, setEdPrecioTocado] = useState(false);
  const [edError, setEdError] = useState<string | null>(null);

  const [resaltadoLinea, setResaltadoLinea] = useState<string | null>(null);
  const [pulsoAnim] = useState(() => new Animated.Value(0));
  const montadoRef = useRef(true);

  useEffect(
    () => () => {
      montadoRef.current = false;
    },
    [],
  );

  useEffect(() => {
    if (!eliminadoReciente) return;
    const t = setTimeout(onLimpiarEliminado, 5000);
    return () => clearTimeout(t);
  }, [eliminadoReciente, onLimpiarEliminado]);

  const dispararPulso = (clave: string) => {
    setResaltadoLinea(clave);
    if (reducirMovimiento) {
      setTimeout(() => {
        if (montadoRef.current) setResaltadoLinea(null);
      }, 160);
      return;
    }
    pulsoAnim.setValue(1);
    Animated.timing(pulsoAnim, {
      toValue: 0,
      duration: 160,
      useNativeDriver: false,
    }).start(() => {
      if (montadoRef.current) setResaltadoLinea(null);
    });
  };

  const origenApi = useMemo(() => {
    try {
      return obtenerUrlApi().origin;
    } catch {
      return '';
    }
  }, []);

  const resolverImagenUrl = (url: string | null | undefined): string | null => {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/') && origenApi) return `${origenApi}${url}`;
    return url;
  };

  const cargarCatalogoLocal = async (sincronizar: boolean) => {
    setCargandoCatalogo(true);
    setErrorCatalogo(false);
    try {
      if (sincronizar && (await hayConexion())) {
        await sincronizarCuenta().catch(() => undefined);
      }
      const productos = await listarProductosActivosCatalogo();
      if (montadoRef.current) setCatalogo(productos);
    } catch {
      if (montadoRef.current) setErrorCatalogo(true);
    } finally {
      if (montadoRef.current) setCargandoCatalogo(false);
    }
  };

  useEffect(() => {
    let activo = true;
    const recargar = () => {
      void listarProductosActivosCatalogo()
        .then((productos) => {
          if (activo) setCatalogo(productos);
        })
        .catch(() => {
          if (activo) setErrorCatalogo(true);
        });
    };
    recargar();
    const desuscribir = suscribirSyncCompletado(recargar);
    return () => {
      activo = false;
      desuscribir();
    };
  }, []);

  const catalogoFiltrado = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return catalogo;
    return catalogo.filter(
      (p) =>
        p.nombre.toLowerCase().includes(q) ||
        (p.codigo ?? '').toLowerCase().includes(q) ||
        (p.categoria ?? '').toLowerCase().includes(q),
    );
  }, [busqueda, catalogo]);

  const abrirCatalogo = () => {
    const mapaActual: Record<string, number> = {};
    for (const it of items) {
      if (it.productoId) {
        mapaActual[it.productoId] = (mapaActual[it.productoId] ?? 0) + it.cantidad;
      }
    }
    setSeleccionados(mapaActual);
    setSeleccionInicial(mapaActual);
    setBusqueda('');
    setConfirmarDescartarCatalogo(false);
    setCatalogoVisible(true);
    void cargarCatalogoLocal(true);
  };

  const hayCambiosPendientesCatalogo = useMemo(() => {
    const claves = new Set([...Object.keys(seleccionados), ...Object.keys(seleccionInicial)]);
    for (const k of claves) {
      if ((seleccionados[k] ?? 0) !== (seleccionInicial[k] ?? 0)) return true;
    }
    return false;
  }, [seleccionados, seleccionInicial]);

  const intentarCerrarCatalogo = () => {
    if (hayCambiosPendientesCatalogo) {
      setConfirmarDescartarCatalogo(true);
      return;
    }
    setCatalogoVisible(false);
  };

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

  const cambiarCantidadCatalogo = (productoId: string, delta: number) => {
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

  const resumenSeleccion = useMemo(() => {
    let refs = 0;
    let unidades = 0;
    let monto = 0;
    for (const p of catalogo) {
      const cant = seleccionados[p.id] ?? 0;
      if (cant > 0) {
        refs += 1;
        unidades += cant;
        monto += cant * p.precio;
      }
    }
    return { refs, unidades, monto };
  }, [catalogo, seleccionados]);

  const editandoExistentes = useMemo(
    () => Object.values(seleccionInicial).some((c) => c > 0),
    [seleccionInicial],
  );

  const aplicarSeleccionCatalogo = () => {
    // Mantiene manuales y actualiza/agrega referencias del catálogo sin duplicar al reabrir.
    const manuales = items.filter((it) => !it.productoId);
    const existentesPorProd = new Map(
      items.filter((it) => Boolean(it.productoId)).map((it) => [it.productoId!, it]),
    );
    const elegidos: ItemCarritoCredito[] = [];
    for (const p of catalogo) {
      const cant = seleccionados[p.id] ?? 0;
      if (cant <= 0) continue;
      const previo = existentesPorProd.get(p.id);
      elegidos.push({
        ...(previo?.lineaId ? { lineaId: previo.lineaId } : {}),
        productoId: p.id,
        concepto: p.nombre,
        cantidad: cant,
        precioUnitario: p.precio,
        codigo: p.codigo,
        imagenUrl: p.imagenUrl,
      });
    }
    onReemplazar([...elegidos, ...manuales]);
    setCatalogoVisible(false);
    setConfirmarDescartarCatalogo(false);
  };

  const abrirEditorManualNuevo = () => {
    setEdConcepto('');
    setEdCantidad(1);
    setEdPrecioTexto('');
    setEdPrecioTocado(false);
    setEdError(null);
    setEditor({ tipo: 'manualNueva' });
  };

  const abrirEditorLinea = (indice: number, item: ItemCarritoCredito) => {
    setEdConcepto(item.concepto);
    setEdCantidad(Math.max(1, item.cantidad));
    setEdPrecioTexto(
      item.precioUnitario > 0 ? (item.precioUnitario / 100).toFixed(2).replace('.', ',') : '',
    );
    setEdPrecioTocado(false);
    setEdError(null);
    setEditor({ tipo: 'editar', indice, item });
  };

  const errorPrecioEnVivo = useMemo(() => {
    const crudo = edPrecioTexto.trim();
    if (!crudo) {
      return edPrecioTocado ? 'Ingresa el precio unitario.' : null;
    }
    if (crudo.includes('-')) {
      return 'El precio no puede ser negativo.';
    }
    const centavos = textoACentavos(crudo);
    if (centavos === null) {
      return 'Ingresa un precio válido (máx. 2 decimales, ej. 2,50).';
    }
    if (centavos <= 0) {
      return 'El precio debe ser mayor que $0,00.';
    }
    return null;
  }, [edPrecioTexto, edPrecioTocado]);

  const guardarEditor = () => {
    const concepto = edConcepto.trim();
    const cantidad = Math.max(1, edCantidad);
    const precioCentavos = textoACentavos(edPrecioTexto);

    if (!concepto) {
      setEdError('Ingresa una descripción para el producto.');
      return;
    }
    if (!Number.isSafeInteger(cantidad) || cantidad < 1) {
      setEdError('La cantidad mínima es 1.');
      return;
    }
    if (edPrecioTexto.trim().includes('-')) {
      setEdError('El precio no puede ser negativo.');
      return;
    }
    if (precioCentavos === null || precioCentavos <= 0) {
      setEdPrecioTocado(true);
      setEdError('Ingresa un precio unitario válido mayor que $0,00.');
      return;
    }

    if (editor?.tipo === 'manualNueva') {
      onAgregar({ concepto, cantidad, precioUnitario: precioCentavos });
    } else if (editor?.tipo === 'editar') {
      const esCatalogo = Boolean(editor.item.productoId);
      onActualizar(editor.indice, {
        cantidad,
        ...(esCatalogo ? {} : { concepto, precioUnitario: precioCentavos }),
      });
      if (editor.item.lineaId) dispararPulso(editor.item.lineaId);
    }
    setEditor(null);
  };

  const textoBotonCatalogo = useMemo(() => {
    if (editandoExistentes) return `Aplicar cambios · ${formatearDinero(resumenSeleccion.monto)}`;
    if (resumenSeleccion.refs === 1 && resumenSeleccion.unidades > 1) {
      return `Agregar ${resumenSeleccion.unidades} unidades · ${formatearDinero(resumenSeleccion.monto)}`;
    }
    if (resumenSeleccion.refs === 1) {
      return `Agregar 1 producto · ${formatearDinero(resumenSeleccion.monto)}`;
    }
    return `Agregar ${resumenSeleccion.refs} productos · ${formatearDinero(resumenSeleccion.monto)}`;
  }, [editandoExistentes, resumenSeleccion]);

  const edSubtotal = useMemo(() => {
    const c = Math.max(1, edCantidad);
    const p = textoACentavos(edPrecioTexto);
    if (!Number.isSafeInteger(c) || c < 1 || p === null || p <= 0) return 0;
    return Number.isSafeInteger(c * p) ? c * p : 0;
  }, [edCantidad, edPrecioTexto]);

  const esCatalogoEnEditor = editor?.tipo === 'editar' && Boolean(editor.item.productoId);

  return (
    <View style={styles.contenedor}>
      {items.length === 0 ? (
        <View style={styles.vacioTarjeta}>
          <View style={styles.vacioIcono}>
            <IconoLinea color={tema.primario} nombre="venta" size={24} />
          </View>
          <Text style={styles.vacioTitulo}>Agrega el primer producto</Text>
          <Text style={styles.vacioTexto}>
            Elige artículos de tu catálogo o ingresa un producto manualmente.
          </Text>
          <View style={styles.vacioAcciones}>
            <Pressable
              accessibilityRole="button"
              onPress={abrirCatalogo}
              style={styles.botonPrimarioSuave}
            >
              <IconoLinea color={tema.primario} nombre="buscar" size={18} />
              <Text style={styles.botonPrimarioSuaveTexto}>Buscar en catálogo</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={abrirEditorManualNuevo}
              style={styles.botonSecundario}
            >
              <IconoLinea color={tema.textoPrincipal} nombre="mas" size={18} />
              <Text style={styles.botonSecundarioTexto}>Agregar manualmente</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          {items.map((item, indice) => {
            const clave = item.lineaId ?? `idx-${indice}`;
            const subtotal = Number.isSafeInteger(item.cantidad * item.precioUnitario)
              ? item.cantidad * item.precioUnitario
              : 0;
            const uriImg = resolverImagenUrl(item.imagenUrl);
            const fondoSubtotal =
              resaltadoLinea === clave
                ? pulsoAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['transparent', tema.exitoFondo],
                  })
                : 'transparent';

            return (
              <View key={clave} style={styles.filaCard}>
                <Pressable
                  accessibilityLabel={`Editar ${item.concepto} de ${formatearDinero(item.precioUnitario)}`}
                  accessibilityRole="button"
                  onPress={() => abrirEditorLinea(indice, item)}
                  style={styles.filaContenido}
                >
                  {uriImg ? (
                    <Image source={{ uri: uriImg }} style={styles.miniatura} />
                  ) : (
                    <View style={styles.miniaturaVacia}>
                      <IconoLinea color={tema.primario} nombre="venta" size={16} />
                    </View>
                  )}

                  <View style={styles.filaInfo}>
                    <Text numberOfLines={1} style={styles.filaNombre}>
                      {item.concepto}
                    </Text>
                    <Text numberOfLines={1} style={styles.filaDetalle}>
                      {item.codigo ? `${item.codigo} · ` : ''}
                      {item.cantidad} × {formatearDinero(item.precioUnitario)}
                    </Text>
                  </View>

                  <Animated.View style={[styles.subtotalCaja, { backgroundColor: fondoSubtotal }]}>
                    <Text style={styles.filaSubtotal}>{formatearDinero(subtotal)}</Text>
                  </Animated.View>
                </Pressable>

                <View style={styles.filaControles}>
                  <View style={styles.stepper}>
                    {item.cantidad <= 1 ? (
                      <Pressable
                        accessibilityLabel={`Quitar ${item.concepto} de ${formatearDinero(item.precioUnitario)}`}
                        accessibilityRole="button"
                        onPress={() => onQuitar(indice)}
                        style={styles.stepperBotonQuitar}
                      >
                        <Text style={styles.stepperQuitarTexto}>Quitar</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityLabel={`Reducir cantidad de ${item.concepto} de ${formatearDinero(item.precioUnitario)}`}
                        accessibilityRole="button"
                        onPress={() => {
                          onActualizar(indice, { cantidad: item.cantidad - 1 });
                          dispararPulso(clave);
                        }}
                        style={styles.stepperBoton}
                      >
                        <Text style={styles.stepperSimbolo}>−</Text>
                      </Pressable>
                    )}

                    <Text style={styles.stepperCantidad}>{item.cantidad}</Text>

                    <Pressable
                      accessibilityLabel={`Aumentar cantidad de ${item.concepto} de ${formatearDinero(item.precioUnitario)}`}
                      accessibilityRole="button"
                      onPress={() => {
                        onActualizar(indice, { cantidad: item.cantidad + 1 });
                        dispararPulso(clave);
                      }}
                      style={styles.stepperBoton}
                    >
                      <Text style={styles.stepperSimbolo}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}

          <View style={styles.accionesPieLista}>
            <Pressable
              accessibilityRole="button"
              onPress={abrirCatalogo}
              style={styles.accionCatalogo}
            >
              <IconoLinea color={tema.primario} nombre="buscar" size={16} />
              <Text numberOfLines={1} style={styles.accionCatalogoTexto}>
                Buscar en catálogo
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={abrirEditorManualNuevo}
              style={styles.accionManual}
            >
              <IconoLinea color={tema.textoPrincipal} nombre="mas" size={16} />
              <Text numberOfLines={1} style={styles.accionManualTexto}>
                Agregar manualmente
              </Text>
            </Pressable>
          </View>
        </>
      )}

      {eliminadoReciente ? (
        <View style={styles.deshacerBarra} accessibilityLiveRegion="polite">
          <Text numberOfLines={1} style={styles.deshacerTexto}>
            Quitado: {eliminadoReciente.item.concepto}
          </Text>
          <Pressable accessibilityRole="button" onPress={onDeshacerEliminacion}>
            <Text style={styles.deshacerBoton}>Deshacer</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Modal de Catálogo */}
      <Modal
        animationType={reducirMovimiento ? 'none' : 'slide'}
        onRequestClose={intentarCerrarCatalogo}
        statusBarTranslucent
        transparent
        visible={catalogoVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalFondo}
        >
          <View style={[styles.modalHoja, { paddingBottom: paddingInferiorModal }]}>
            <View style={styles.modalCabecera}>
              <Text style={styles.modalTitulo}>Catálogo de productos</Text>
              <BotonCerrarModal
                accessibilityLabel="Cerrar catálogo de productos"
                onPress={intentarCerrarCatalogo}
              />
            </View>

            <View style={styles.buscadorCaja}>
              <IconoLinea color={tema.textoSecundario} nombre="buscar" size={18} />
              <TextInput
                accessibilityLabel="Buscar producto"
                onChangeText={setBusqueda}
                placeholder="Buscar producto"
                placeholderTextColor={tema.textoPlaceholder}
                style={styles.buscadorCampo}
                value={busqueda}
              />
            </View>

            {cargandoCatalogo ? (
              <View style={styles.estadoFila}>
                <ActivityIndicator color={tema.primario} size="small" />
                <Text style={styles.estadoTexto}>Actualizando catálogo…</Text>
              </View>
            ) : errorCatalogo ? (
              <Text style={styles.error}>No pudimos cargar el catálogo local.</Text>
            ) : null}

            <FlatList
              data={catalogoFiltrado}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(p) => p.id}
              ListEmptyComponent={
                <View style={styles.catalogoVacio}>
                  <Text style={styles.catalogoVacioTitulo}>
                    {catalogo.length === 0
                      ? 'Aún no tienes productos en tu catálogo'
                      : 'No encontramos productos con esa búsqueda'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setCatalogoVisible(false);
                      abrirEditorManualNuevo();
                    }}
                    style={styles.botonSecundario}
                  >
                    <Text style={styles.botonSecundarioTexto}>Agregar manualmente</Text>
                  </Pressable>
                </View>
              }
              renderItem={({ item }) => {
                const cant = seleccionados[item.id] ?? 0;
                const marcado = cant > 0;
                const uri = resolverImagenUrl(item.imagenUrl);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: marcado }}
                    onPress={() => alternarProducto(item)}
                    style={[styles.catFila, marcado && styles.catFilaMarcada]}
                  >
                    {uri ? (
                      <Pressable
                        accessibilityLabel={`Ver foto de ${item.nombre}`}
                        onPress={() => setFotoAmpliada({ nombre: item.nombre, uri })}
                      >
                        <Image source={{ uri }} style={styles.catImagen} />
                      </Pressable>
                    ) : (
                      <View style={styles.catImagenVacia}>
                        <IconoLinea color={tema.primario} nombre="venta" size={18} />
                      </View>
                    )}

                    <View style={styles.catInfo}>
                      <Text numberOfLines={1} style={styles.catNombre}>
                        {item.nombre}
                      </Text>
                      <Text numberOfLines={1} style={styles.catMeta}>
                        {[item.codigo, item.categoria].filter(Boolean).join(' · ') ||
                          formatearDinero(item.precio)}
                      </Text>
                      {item.stock !== null ? (
                        <Text
                          style={[
                            styles.stockTxt,
                            item.stock <= 0 ? styles.stockAgotado : null,
                          ]}
                        >
                          {item.stock <= 0
                            ? 'Sin stock disponible (0)'
                            : `Disponible: ${item.stock}`}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.catDerecha}>
                      <Text style={styles.catPrecio}>{formatearDinero(item.precio)}</Text>
                      {marcado ? (
                        <View style={styles.catStepper}>
                          <Pressable
                            accessibilityLabel={`Restar ${item.nombre}`}
                            onPress={() => cambiarCantidadCatalogo(item.id, -1)}
                            style={styles.catStepBtn}
                          >
                            <Text style={styles.catStepTxt}>−</Text>
                          </Pressable>
                          <Text style={styles.catStepCant}>{cant}</Text>
                          <Pressable
                            accessibilityLabel={`Sumar ${item.nombre}`}
                            onPress={() => cambiarCantidadCatalogo(item.id, 1)}
                            style={styles.catStepBtn}
                          >
                            <Text style={styles.catStepTxt}>+</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <View style={styles.catBadgeAgregar}>
                          <Text style={styles.catBadgeAgregarTxt}>Elegir</Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              }}
              style={styles.listaCatalogo}
            />

            {confirmarDescartarCatalogo ? (
              <View style={styles.avisoDescartar}>
                <Text style={styles.avisoDescartarTxt}>
                  Tienes cambios sin aplicar en el catálogo.
                </Text>
                <View style={styles.avisoDescartarBtns}>
                  <Pressable
                    onPress={() => setConfirmarDescartarCatalogo(false)}
                    style={styles.avisoBtnSeguir}
                  >
                    <Text style={styles.avisoBtnSeguirTxt}>Volver al catálogo</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setConfirmarDescartarCatalogo(false);
                      setCatalogoVisible(false);
                    }}
                    style={styles.avisoBtnSalir}
                  >
                    <Text style={styles.avisoBtnSalirTxt}>Salir sin aplicar</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={resumenSeleccion.refs === 0 && !editandoExistentes}
                onPress={aplicarSeleccionCatalogo}
                style={[
                  styles.modalBotonPrincipal,
                  resumenSeleccion.refs === 0 && !editandoExistentes && styles.deshabilitado,
                ]}
              >
                <Text style={styles.modalBotonPrincipalTxt}>{textoBotonCatalogo}</Text>
              </Pressable>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Editor de Línea / Producto Manual */}
      <Modal
        animationType={reducirMovimiento ? 'none' : 'slide'}
        onRequestClose={() => setEditor(null)}
        statusBarTranslucent
        transparent
        visible={editor !== null}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalFondo}
        >
          <View style={[styles.editorHoja, { paddingBottom: paddingInferiorModal }]}>
            <View style={styles.modalCabecera}>
              <Text style={styles.modalTitulo}>
                {editor?.tipo === 'manualNueva' ? 'Agregar producto manual' : 'Editar producto'}
              </Text>
              <BotonCerrarModal
                accessibilityLabel="Cerrar editor de producto"
                onPress={() => setEditor(null)}
              />
            </View>

            <Text style={styles.etiqueta}>Descripción</Text>
            <TextInput
              accessibilityLabel="Descripción del producto"
              editable={!esCatalogoEnEditor}
              maxLength={160}
              onChangeText={setEdConcepto}
              placeholder="Ej. Colonia floral"
              placeholderTextColor={tema.textoPlaceholder}
              style={[styles.input, esCatalogoEnEditor && styles.inputBloqueado]}
              value={edConcepto}
            />

            <View style={styles.editorFila}>
              <View style={styles.mitad}>
                <Text style={styles.etiqueta}>Cantidad</Text>
                <View style={styles.editorStepper}>
                  <Pressable
                    accessibilityLabel="Disminuir cantidad"
                    accessibilityRole="button"
                    disabled={edCantidad <= 1}
                    onPress={() => setEdCantidad((c) => Math.max(1, c - 1))}
                    style={[styles.editorStepBtn, edCantidad <= 1 && styles.deshabilitado]}
                  >
                    <Text style={styles.stepperSimbolo}>−</Text>
                  </Pressable>
                  <Text accessibilityLabel={`Cantidad ${edCantidad}`} style={styles.editorStepVal}>
                    {edCantidad}
                  </Text>
                  <Pressable
                    accessibilityLabel="Aumentar cantidad"
                    accessibilityRole="button"
                    onPress={() => setEdCantidad((c) => c + 1)}
                    style={styles.editorStepBtn}
                  >
                    <Text style={styles.stepperSimbolo}>+</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.mitad}>
                <Text style={styles.etiqueta}>Precio unitario</Text>
                <View
                  style={[
                    styles.inputDinero,
                    esCatalogoEnEditor && styles.inputBloqueado,
                    errorPrecioEnVivo ? styles.inputDineroError : null,
                  ]}
                >
                  <Text style={styles.simboloDinero}>$</Text>
                  <TextInput
                    accessibilityLabel="Precio unitario del producto"
                    editable={!esCatalogoEnEditor}
                    keyboardType="decimal-pad"
                    onBlur={() => setEdPrecioTocado(true)}
                    onChangeText={(texto) => {
                      setEdPrecioTocado(true);
                      setEdPrecioTexto(texto);
                      setEdError(null);
                    }}
                    placeholder="0,00"
                    placeholderTextColor={tema.textoPlaceholder}
                    style={styles.inputDineroCampo}
                    value={edPrecioTexto}
                  />
                </View>
              </View>
            </View>

            {errorPrecioEnVivo ? (
              <Text accessibilityLiveRegion="polite" style={styles.error}>
                {errorPrecioEnVivo}
              </Text>
            ) : null}

            <View style={styles.editorSubtotalFila}>
              <Text style={styles.editorSubtotalLbl}>Subtotal</Text>
              <Text style={styles.editorSubtotalVal}>{formatearDinero(edSubtotal)}</Text>
            </View>

            {edError ? <Text style={styles.error}>{edError}</Text> : null}

            <View style={styles.editorAcciones}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEditor(null)}
                style={styles.editorBtnSec}
              >
                <Text style={styles.editorBtnSecTxt}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={guardarEditor}
                style={styles.editorBtnPri}
              >
                <Text style={styles.editorBtnPriTxt}>Guardar cambios</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ModalImagenAmpliada
        onCerrar={() => setFotoAmpliada(null)}
        titulo={fotoAmpliada?.nombre ?? ''}
        uri={fotoAmpliada?.uri ?? null}
        visible={fotoAmpliada !== null}
      />
    </View>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    contenedor: { gap: espaciado.sm },
    vacioTarjeta: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: espaciado.sm,
      padding: espaciado.lg,
    },
    vacioIcono: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: 999,
      height: 52,
      justifyContent: 'center',
      width: 52,
    },
    vacioTitulo: {
      ...tipografia.subtitulo,
      color: tema.textoPrincipal,
      fontWeight: '800',
      textAlign: 'center',
    },
    vacioTexto: { ...tipografia.cuerpo, color: tema.textoSecundario, textAlign: 'center' },
    vacioAcciones: { gap: espaciado.sm, marginTop: espaciado.xs, width: '100%' },
    botonPrimarioSuave: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.xs,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 14,
    },
    botonPrimarioSuaveTexto: { color: tema.primario, fontSize: 15, fontWeight: '700' },
    botonSecundario: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: espaciado.xs,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 14,
    },
    botonSecundarioTexto: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    filaCard: {
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      padding: 12,
      gap: 10,
    },
    filaContenido: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    miniatura: { borderRadius: radios.md, height: 42, width: 42 },
    miniaturaVacia: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.md,
      height: 42,
      justifyContent: 'center',
      width: 42,
    },
    filaInfo: { flex: 1, gap: 2 },
    filaNombre: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    filaDetalle: { color: tema.textoSecundario, fontSize: 13 },
    subtotalCaja: { borderRadius: radios.sm, paddingHorizontal: 8, paddingVertical: 4 },
    filaSubtotal: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '800' },
    filaControles: { alignItems: 'flex-end', borderTopColor: tema.bordeSuave, borderTopWidth: 1, paddingTop: 8 },
    stepper: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    stepperBoton: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      height: 40,
      justifyContent: 'center',
      minWidth: 44,
    },
    stepperBotonQuitar: {
      alignItems: 'center',
      backgroundColor: tema.errorFondo,
      borderRadius: radios.md,
      height: 40,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    stepperQuitarTexto: { color: tema.error, fontSize: 13, fontWeight: '700' },
    stepperSimbolo: { color: tema.textoPrincipal, fontSize: 18, fontWeight: '700' },
    stepperCantidad: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '800', minWidth: 24, textAlign: 'center' },
    accionesPieLista: { flexDirection: 'row', flexWrap: 'wrap', gap: espaciado.sm, marginTop: espaciado.xs },
    accionCatalogo: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderColor: tema.primario,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      flexGrow: 1,
      gap: 8,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    accionCatalogoTexto: { color: tema.primario, fontSize: 13.5, fontWeight: '800' },
    accionManual: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      flexGrow: 1,
      gap: 8,
      justifyContent: 'center',
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    accionManualTexto: { color: tema.textoPrincipal, fontSize: 13.5, fontWeight: '700' },
    deshacerBarra: {
      alignItems: 'center',
      backgroundColor: tema.superficieTerciaria,
      borderColor: tema.primario,
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    deshacerTexto: { color: tema.textoPrincipal, flex: 1, fontSize: 13, fontWeight: '600' },
    deshacerBoton: { color: tema.primario, fontSize: 14, fontWeight: '800', marginLeft: 10 },
    modalFondo: { backgroundColor: tema.overlay, flex: 1, justifyContent: 'flex-end' },
    modalHoja: {
      backgroundColor: tema.superficie,
      borderTopLeftRadius: radios.xl,
      borderTopRightRadius: radios.xl,
      maxHeight: '90%',
      padding: espaciado.md,
      gap: espaciado.sm,
    },
    editorHoja: {
      backgroundColor: tema.superficie,
      borderTopLeftRadius: radios.xl,
      borderTopRightRadius: radios.xl,
      padding: espaciado.lg,
      gap: espaciado.sm,
    },
    modalCabecera: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    modalTitulo: { ...tipografia.subtitulo, color: tema.textoPrincipal, fontWeight: '800' },
    buscadorCaja: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    buscadorCampo: { color: tema.textoPrincipal, flex: 1, fontSize: 15, paddingVertical: 10 },
    estadoFila: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    estadoTexto: { color: tema.textoSecundario, fontSize: 13 },
    listaCatalogo: { flexGrow: 0, maxHeight: 420 },
    catalogoVacio: { alignItems: 'center', gap: 10, paddingVertical: 24 },
    catalogoVacioTitulo: { color: tema.textoSecundario, fontSize: 14, textAlign: 'center' },
    catFila: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      marginBottom: 8,
      padding: 10,
    },
    catFilaMarcada: { backgroundColor: tema.exitoFondo, borderColor: tema.primario },
    catImagen: { borderRadius: radios.md, height: 46, width: 46 },
    catImagenVacia: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderRadius: radios.md,
      height: 46,
      justifyContent: 'center',
      width: 46,
    },
    catInfo: { flex: 1, gap: 2 },
    catNombre: { color: tema.textoPrincipal, fontSize: 15, fontWeight: '700' },
    catMeta: { color: tema.textoSecundario, fontSize: 12 },
    stockTxt: { color: tema.primario, fontSize: 12, fontWeight: '600' },
    stockAgotado: { color: tema.advertencia },
    catDerecha: { alignItems: 'flex-end', gap: 6 },
    catPrecio: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800' },
    catStepper: { alignItems: 'center', flexDirection: 'row', gap: 6 },
    catStepBtn: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.primario,
      borderRadius: radios.sm,
      borderWidth: 1,
      height: 34,
      justifyContent: 'center',
      width: 34,
    },
    catStepTxt: { color: tema.primario, fontSize: 16, fontWeight: '800' },
    catStepCant: { color: tema.textoPrincipal, fontSize: 14, fontWeight: '800', minWidth: 20, textAlign: 'center' },
    catBadgeAgregar: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    catBadgeAgregarTxt: { color: tema.textoPrincipal, fontSize: 12, fontWeight: '700' },
    modalBotonPrincipal: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 16,
    },
    modalBotonPrincipalTxt: { color: tema.heroTexto, fontSize: 15, fontWeight: '800' },
    deshabilitado: { opacity: 0.45 },
    avisoDescartar: {
      backgroundColor: tema.advertenciaFondo,
      borderColor: tema.advertencia,
      borderRadius: radios.lg,
      borderWidth: 1,
      gap: 8,
      padding: 12,
    },
    avisoDescartarTxt: { color: tema.textoPrincipal, fontSize: 13, fontWeight: '700' },
    avisoDescartarBtns: { flexDirection: 'row', gap: 8 },
    avisoBtnSeguir: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderRadius: radios.md,
      flex: 1,
      minHeight: 42,
      justifyContent: 'center',
    },
    avisoBtnSeguirTxt: { color: tema.textoPrincipal, fontWeight: '700' },
    avisoBtnSalir: {
      alignItems: 'center',
      backgroundColor: tema.error,
      borderRadius: radios.md,
      flex: 1,
      minHeight: 42,
      justifyContent: 'center',
    },
    avisoBtnSalirTxt: { color: tema.heroTexto, fontWeight: '700' },
    etiqueta: { color: tema.textoSecundario, fontSize: 13, fontWeight: '700', marginTop: 4 },
    input: {
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      color: tema.textoPrincipal,
      fontSize: 15,
      minHeight: 48,
      paddingHorizontal: 12,
    },
    inputBloqueado: { opacity: 0.7 },
    editorFila: { flexDirection: 'row', gap: 10 },
    mitad: { flex: 1 },
    editorStepper: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: 48,
      paddingHorizontal: 6,
    },
    editorStepBtn: {
      alignItems: 'center',
      backgroundColor: tema.superficie,
      borderColor: tema.borde,
      borderRadius: radios.sm,
      borderWidth: 1,
      height: 36,
      justifyContent: 'center',
      width: 38,
    },
    editorStepVal: { color: tema.textoPrincipal, fontSize: 16, fontWeight: '800' },
    inputDineroError: { borderColor: tema.error, backgroundColor: tema.errorFondo },
    inputDinero: {
      alignItems: 'center',
      backgroundColor: tema.superficieSecundaria,
      borderColor: tema.borde,
      borderRadius: radios.md,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: 48,
      paddingHorizontal: 12,
    },
    simboloDinero: { color: tema.textoSecundario, fontSize: 15, fontWeight: '700', marginRight: 4 },
    inputDineroCampo: { color: tema.textoPrincipal, flex: 1, fontSize: 15 },
    editorSubtotalFila: {
      alignItems: 'center',
      backgroundColor: tema.exitoFondo,
      borderRadius: radios.md,
      flexDirection: 'row',
      justifyContent: 'space-between',
      padding: 12,
    },
    editorSubtotalLbl: { color: tema.primario, fontSize: 14, fontWeight: '700' },
    editorSubtotalVal: { color: tema.primario, fontSize: 17, fontWeight: '800' },
    editorAcciones: { flexDirection: 'row', gap: 10, marginTop: 4 },
    editorBtnSec: {
      alignItems: 'center',
      borderColor: tema.borde,
      borderRadius: radios.lg,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: 48,
    },
    editorBtnSecTxt: { color: tema.textoPrincipal, fontWeight: '700' },
    editorBtnPri: {
      alignItems: 'center',
      backgroundColor: tema.primario,
      borderRadius: radios.lg,
      flex: 1.4,
      justifyContent: 'center',
      minHeight: 48,
    },
    editorBtnPriTxt: { color: tema.heroTexto, fontWeight: '800' },
    error: { color: tema.error, fontSize: 13, fontWeight: '600' },
  });
}
