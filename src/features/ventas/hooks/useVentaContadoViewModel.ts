import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { listarClientes, type ClienteLocal } from '@/db/clientes.repository';
import { crearVentaContadoLocal } from '@/db/ventas.repository';
import type { ItemCarritoCredito } from '@/features/ventas/hooks/useVentaCreditoViewModel';
import { calcularTotalSeguro } from '@/features/ventas/schemas/ventaCredito.schema';
import { ventaContadoSchema } from '@/features/ventas/schemas/ventaContado.schema';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { sincronizarCuentaEnSegundoPlano } from '@/sync/coordinadorSync.service';

export type MetodoPago = 'efectivo' | 'transferencia';

export type VentaContadoRegistrada = {
  id: string;
  clienteNombre: string;
  total: number;
  metodoPago: MetodoPago;
  cambio: number;
  guardadaOffline: boolean;
};

type SnapshotContado = {
  clienteId: string;
  items: ItemCarritoCredito[];
  metodoPago: MetodoPago | undefined;
  dineroRecibido: number;
  usoExacto: boolean;
  referencia: string;
  comprobanteUri: string | null;
};

type EliminadoReciente = {
  item: ItemCarritoCredito;
  indice: number;
};

// RF-16/RF-15: ViewModel del flujo de venta al contado en 3 pasos (Cliente -> Productos -> Cobro).
export function useVentaContadoViewModel(clienteInicial?: string) {
  const secuenciaRef = useRef(0);
  const guardandoRef = useRef(false);
  const snapshotRef = useRef<SnapshotContado | null>(null);

  const generarLineaId = useCallback(() => `lin-c-${++secuenciaRef.current}`, []);

  const normalizarItems = useCallback(
    (lista: readonly ItemCarritoCredito[]): ItemCarritoCredito[] =>
      lista.map((it) => (it.lineaId ? it : { ...it, lineaId: generarLineaId() })),
    [generarLineaId],
  );

  const [paso, setPaso] = useState<1 | 2 | 3>(clienteInicial ? 2 : 1);
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [clienteId, setClienteId] = useState(clienteInicial ?? '');
  const [items, setItemsEstado] = useState<ItemCarritoCredito[]>([]);
  const [eliminadoReciente, setEliminadoReciente] = useState<EliminadoReciente | null>(null);
  const [metodoPago, setMetodoPagoEstado] = useState<MetodoPago | undefined>();
  const [dineroRecibido, setDineroRecibidoEstado] = useState(0);
  const [usoExacto, setUsoExacto] = useState(false);
  const [referencia, setReferencia] = useState('');
  const [comprobanteUri, setComprobanteUri] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [cargandoClientes, setCargandoClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<'exito' | 'error' | null>(null);
  const [ventaRegistrada, setVentaRegistrada] = useState<VentaContadoRegistrada | null>(null);
  const [editandoDesdeRevision, setEditandoDesdeRevision] = useState(false);

  const setItems = useCallback(
    (nuevos: readonly ItemCarritoCredito[]) => {
      setItemsEstado(normalizarItems(nuevos));
      // Si cambia el total, nunca se ajusta automáticamente lo recibido; se pide reconfirmar Exacto.
      setUsoExacto(false);
    },
    [normalizarItems],
  );

  // B-3: con efectivo se descarta referencia/comprobante; con transferencia se descarta calculadora.
  const setMetodoPago = useCallback((metodo: MetodoPago) => {
    setMetodoPagoEstado(metodo);
    if (metodo === 'efectivo') {
      setReferencia('');
      setComprobanteUri(null);
    } else {
      setDineroRecibidoEstado(0);
      setUsoExacto(false);
    }
  }, []);

  const cargarClientes = useCallback(async (texto = '') => {
    setCargandoClientes(true);
    setErrorClientes(false);
    try {
      setClientes(await listarClientes(texto));
    } catch {
      setErrorClientes(true);
    } finally {
      setCargandoClientes(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([listarClientes(''), hayConexion()])
      .then(([lista, conectado]) => {
        setClientes(lista);
        setOnline(conectado);
        setErrorClientes(false);
      })
      .catch(() => setErrorClientes(true))
      .finally(() => setCargandoClientes(false));
    const observar =
      typeof observarConexion === 'function'
        ? observarConexion((estado) => setOnline(estado !== 'desconectado'))
        : () => undefined;
    return observar;
  }, []);

  const buscar = useCallback(
    (texto: string) => {
      setBusqueda(texto);
      void cargarClientes(texto);
    },
    [cargarClientes],
  );

  const seleccionarCliente = useCallback((id: string) => {
    setClienteId(id);
  }, []);

  const actualizarItem = useCallback((indice: number, cambio: Partial<ItemCarritoCredito>) => {
    setItemsEstado((actuales) =>
      actuales.map((item, i) => (i === indice ? { ...item, ...cambio } : item)),
    );
    setUsoExacto(false);
  }, []);

  const agregarItem = useCallback(
    (nuevo: Omit<ItemCarritoCredito, 'lineaId'> & { lineaId?: string }) => {
      setItemsEstado((actuales) => [
        ...actuales,
        { ...nuevo, lineaId: nuevo.lineaId ?? generarLineaId() },
      ]);
      setUsoExacto(false);
    },
    [generarLineaId],
  );

  const quitarItem = useCallback((indice: number) => {
    setItemsEstado((actuales) => {
      const eliminado = actuales[indice];
      if (eliminado) setEliminadoReciente({ item: eliminado, indice });
      return actuales.filter((_, i) => i !== indice);
    });
    setUsoExacto(false);
  }, []);

  const deshacerEliminacion = useCallback(() => {
    setEliminadoReciente((pendiente) => {
      if (!pendiente) return null;
      setItemsEstado((actuales) => {
        const copia = [...actuales];
        const pos = Math.min(Math.max(0, pendiente.indice), copia.length);
        copia.splice(pos, 0, pendiente.item);
        return copia;
      });
      setUsoExacto(false);
      return null;
    });
  }, []);

  const limpiarEliminadoReciente = useCallback(() => setEliminadoReciente(null), []);

  // RF-15 CA1-CA3: los datos parciales nunca desbordan ni lanzan.
  const total = useMemo(() => calcularTotalSeguro(items) ?? 0, [items]);

  const cambiarDineroRecibido = useCallback((centavos: number) => {
    setDineroRecibidoEstado(Math.max(0, centavos));
    setUsoExacto(false);
  }, []);

  const aplicarMontoExacto = useCallback(() => {
    setDineroRecibidoEstado(total);
    setUsoExacto(true);
  }, [total]);

  const cambioEfectivo =
    metodoPago === 'efectivo' && total > 0 && dineroRecibido >= total ? dineroRecibido - total : 0;
  const faltanteEfectivo =
    metodoPago === 'efectivo' && dineroRecibido > 0 && dineroRecibido < total
      ? total - dineroRecibido
      : 0;
  const efectivoListo = metodoPago !== 'efectivo' || (total > 0 && dineroRecibido >= total);

  const datos = useMemo(
    () => ({
      clienteId,
      items: items.map(({ productoId, concepto, cantidad, precioUnitario }) => ({
        ...(productoId ? { productoId } : {}),
        concepto,
        cantidad,
        precioUnitario,
      })),
      metodoPago,
      referencia: metodoPago === 'transferencia' ? referencia.trim() || undefined : undefined,
      comprobanteUri: metodoPago === 'transferencia' ? comprobanteUri || undefined : undefined,
    }),
    [clienteId, items, metodoPago, referencia, comprobanteUri],
  );

  const validacion = ventaContadoSchema.safeParse(datos);
  const puedeConfirmar = validacion.success && efectivoListo;

  const iniciarEdicionDesdeRevision = useCallback(
    (pasoDestino: 1 | 2) => {
      snapshotRef.current = {
        clienteId,
        items: items.map((it) => ({ ...it })),
        metodoPago,
        dineroRecibido,
        usoExacto,
        referencia,
        comprobanteUri,
      };
      setEditandoDesdeRevision(true);
      setPaso(pasoDestino);
    },
    [clienteId, comprobanteUri, dineroRecibido, items, metodoPago, referencia, usoExacto],
  );

  const cancelarEdicionDesdeRevision = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap) {
      setClienteId(snap.clienteId);
      setItemsEstado(snap.items);
      setMetodoPagoEstado(snap.metodoPago);
      setDineroRecibidoEstado(snap.dineroRecibido);
      setUsoExacto(snap.usoExacto);
      setReferencia(snap.referencia);
      setComprobanteUri(snap.comprobanteUri);
      snapshotRef.current = null;
    }
    setEditandoDesdeRevision(false);
    setPaso(3);
  }, []);

  const guardarEdicionDesdeRevision = useCallback(() => {
    snapshotRef.current = null;
    setEditandoDesdeRevision(false);
    setPaso(3);
  }, []);

  const reiniciarNuevaVenta = useCallback(() => {
    snapshotRef.current = null;
    setPaso(1);
    setBusqueda('');
    setClienteId('');
    setItemsEstado([]);
    setEliminadoReciente(null);
    setMetodoPagoEstado(undefined);
    setDineroRecibidoEstado(0);
    setUsoExacto(false);
    setReferencia('');
    setComprobanteUri(null);
    setEditandoDesdeRevision(false);
    setResultado(null);
    setVentaRegistrada(null);
  }, []);

  const tieneCambios =
    Boolean(clienteId && clienteId !== (clienteInicial ?? '')) ||
    items.length > 0 ||
    Boolean(metodoPago) ||
    dineroRecibido > 0 ||
    referencia.trim() !== '';

  const confirmar = useCallback(async () => {
    if (!validacion.success || !efectivoListo || guardandoRef.current || resultado === 'exito') {
      return;
    }
    guardandoRef.current = true;
    setGuardando(true);
    setResultado(null);
    try {
      const creada = await crearVentaContadoLocal(validacion.data);
      const cli = clientes.find((c) => c.id === clienteId);
      setVentaRegistrada({
        id: creada.id,
        clienteNombre: cli?.nombre ?? 'Cliente',
        total,
        metodoPago: validacion.data.metodoPago,
        cambio: validacion.data.metodoPago === 'efectivo' ? cambioEfectivo : 0,
        guardadaOffline: !online,
      });
      setResultado('exito');
      if (online) void sincronizarCuentaEnSegundoPlano();
    } catch {
      setResultado('error');
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }, [
    cambioEfectivo,
    clienteId,
    clientes,
    efectivoListo,
    online,
    resultado,
    total,
    validacion,
  ]);

  return {
    paso,
    setPaso,
    clientes,
    busqueda,
    buscar,
    cargarClientes,
    cargandoClientes,
    errorClientes,
    clienteId,
    seleccionarCliente,
    items,
    setItems,
    actualizarItem,
    agregarItem,
    quitarItem,
    eliminadoReciente,
    deshacerEliminacion,
    limpiarEliminadoReciente,
    metodoPago,
    setMetodoPago,
    dineroRecibido,
    usoExacto,
    cambiarDineroRecibido,
    aplicarMontoExacto,
    cambioEfectivo,
    faltanteEfectivo,
    efectivoListo,
    referencia,
    setReferencia,
    comprobanteUri,
    setComprobanteUri,
    total,
    validacion,
    puedeConfirmar,
    online,
    guardando,
    resultado,
    ventaRegistrada,
    confirmar,
    editandoDesdeRevision,
    iniciarEdicionDesdeRevision,
    cancelarEdicionDesdeRevision,
    guardarEdicionDesdeRevision,
    reiniciarNuevaVenta,
    tieneCambios,
  };
}
