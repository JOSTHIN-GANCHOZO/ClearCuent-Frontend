import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { listarClientes, type ClienteLocal } from '@/db/clientes.repository';
import { crearVentaCreditoLocal } from '@/db/ventas.repository';
import {
  calcularTotalSeguro,
  ventaCreditoSchema,
  type VentaCreditoFormulario,
} from '@/features/ventas/schemas/ventaCredito.schema';
import {
  calcularCronograma,
  siguienteFechaPago,
  type Frecuencia,
} from '@/features/ventas/utils/cronogramaCuotas';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { sincronizarCuentaEnSegundoPlano } from '@/sync/coordinadorSync.service';

export type ItemCarritoCredito = VentaCreditoFormulario['items'][number] & {
  lineaId?: string;
  codigo?: string | null;
  imagenUrl?: string | null;
};

export type VentaRegistradaCredito = {
  id: string;
  clienteNombre: string;
  total: number;
  recibidoHoy: number;
  saldoPendiente: number;
  guardadaOffline: boolean;
};

type SnapshotEdicion = {
  clienteId: string;
  items: ItemCarritoCredito[];
  conPagoInicial: boolean;
  pagoInicial: number;
  metodoPago: 'efectivo' | 'transferencia' | undefined;
  referencia: string;
  comprobanteUri: string | null;
  numeroCuotas: number;
  frecuencia: Frecuencia;
  fechaPrimeraCuota: string;
};

type EliminadoReciente = {
  item: ItemCarritoCredito;
  indice: number;
};

export function useVentaCreditoViewModel(clienteInicial?: string) {
  const secuenciaRef = useRef(0);
  const guardandoRef = useRef(false);
  const snapshotRef = useRef<SnapshotEdicion | null>(null);

  const generarLineaId = useCallback(() => `lin-${++secuenciaRef.current}`, []);

  const normalizarItems = useCallback(
    (lista: readonly ItemCarritoCredito[]): ItemCarritoCredito[] =>
      lista.map((it) => (it.lineaId ? it : { ...it, lineaId: generarLineaId() })),
    [generarLineaId],
  );

  const [paso, setPaso] = useState(1);
  const [zonaHoraria, setZonaHoraria] = useState('America/Guayaquil');
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [cargandoClientes, setCargandoClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [clienteId, setClienteId] = useState(clienteInicial ?? '');
  const [items, setItemsEstado] = useState<ItemCarritoCredito[]>([]);
  const [eliminadoReciente, setEliminadoReciente] = useState<EliminadoReciente | null>(null);
  const [conPagoInicial, setConPagoInicial] = useState(false);
  const [pagoInicial, setPagoInicial] = useState(0);
  const [metodoPago, setMetodoPagoEstado] = useState<'efectivo' | 'transferencia' | undefined>();
  const [referencia, setReferencia] = useState('');
  const [comprobanteUri, setComprobanteUri] = useState<string | null>(null);
  const [numeroCuotas, setNumeroCuotas] = useState(1);
  const [frecuencia, setFrecuenciaEstado] = useState<Frecuencia>('mensual');
  // RF-17 CA3: la primera cuota se sugiere según la frecuencia, contando desde hoy.
  const [fechaPrimeraCuota, setFechaPrimeraCuota] = useState(() => siguienteFechaPago('mensual'));
  const [online, setOnline] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<'exito' | 'error' | null>(null);
  const [ventaRegistrada, setVentaRegistrada] = useState<VentaRegistradaCredito | null>(null);
  const [editandoDesdeRevision, setEditandoDesdeRevision] = useState(false);
  const [avisoRevision, setAvisoRevision] = useState<string | null>(null);

  const setItems = useCallback(
    (nuevos: readonly ItemCarritoCredito[]) => {
      setItemsEstado(normalizarItems(nuevos));
    },
    [normalizarItems],
  );

  // RF-17 CA3/RF-18 CA2-CA3: al cambiar la frecuencia se recalcula la primera cuota.
  const setFrecuencia = useCallback((nueva: Frecuencia) => {
    setFrecuenciaEstado(nueva);
    setFechaPrimeraCuota(siguienteFechaPago(nueva));
  }, []);

  const activarPagoInicial = useCallback((activo: boolean) => {
    setConPagoInicial(activo);
    if (!activo) {
      setPagoInicial(0);
      setMetodoPagoEstado(undefined);
      setReferencia('');
      setComprobanteUri(null);
    }
  }, []);

  const setMetodoPago = useCallback((metodo: 'efectivo' | 'transferencia' | undefined) => {
    setMetodoPagoEstado(metodo);
    if (metodo !== 'transferencia') {
      setReferencia('');
      setComprobanteUri(null);
    }
  }, []);

  const hoyNegocio = useMemo(() => {
    try {
      return fechaNegocioEnZona(new Date(), zonaHoraria);
    } catch {
      return fechaNegocioEnZona(new Date(), 'America/Guayaquil');
    }
  }, [zonaHoraria]);

  const cargarClientes = useCallback(
    async (texto = busqueda) => {
      setCargandoClientes(true);
      setErrorClientes(false);
      try {
        setClientes(await listarClientes(texto));
      } catch {
        setErrorClientes(true);
      } finally {
        setCargandoClientes(false);
      }
    },
    [busqueda],
  );

  useEffect(() => {
    void Promise.all([
      listarClientes(''),
      hayConexion(),
      typeof obtenerPerfilSeguro === 'function'
        ? obtenerPerfilSeguro().catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([lista, conectado, perfil]) => {
        setClientes(lista);
        setOnline(conectado);
        setErrorClientes(false);
        if (perfil && 'zonaHoraria' in perfil && typeof perfil.zonaHoraria === 'string') {
          setZonaHoraria(perfil.zonaHoraria);
        }
      })
      .catch(() => {
        setErrorClientes(true);
      })
      .finally(() => {
        setCargandoClientes(false);
      });

    const observar =
      typeof observarConexion === 'function'
        ? observarConexion((estado) => setOnline(estado !== 'desconectado'))
        : () => undefined;
    return observar;
  }, []);

  const buscar = useCallback((texto: string) => {
    setBusqueda(texto);
    void listarClientes(texto)
      .then((lista) => {
        setClientes(lista);
        setErrorClientes(false);
      })
      .catch(() => {
        setErrorClientes(true);
      });
  }, []);

  const actualizarItem = useCallback(
    (indice: number, cambio: Partial<ItemCarritoCredito>) => {
      setItemsEstado((actuales) =>
        actuales.map((item, i) => (i === indice ? { ...item, ...cambio } : item)),
      );
    },
    [],
  );

  const agregarItem = useCallback(
    (nuevo: Omit<ItemCarritoCredito, 'lineaId'> & { lineaId?: string }) => {
      setItemsEstado((actuales) => [
        ...actuales,
        { ...nuevo, lineaId: nuevo.lineaId ?? generarLineaId() },
      ]);
    },
    [generarLineaId],
  );

  const quitarItem = useCallback((indice: number) => {
    setItemsEstado((actuales) => {
      const eliminado = actuales[indice];
      if (eliminado) {
        setEliminadoReciente({ item: eliminado, indice });
      }
      return actuales.filter((_, i) => i !== indice);
    });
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
      return null;
    });
  }, []);

  const limpiarEliminadoReciente = useCallback(() => setEliminadoReciente(null), []);

  // RF-15 CA1-CA3: los datos parciales del formulario nunca deben desbordar ni lanzar.
  const total = useMemo(() => calcularTotalSeguro(items) ?? 0, [items]);
  const pagoInicialEfectivo = conPagoInicial || pagoInicial > 0 ? pagoInicial : 0;
  const metodoPagoEfectivo = pagoInicialEfectivo > 0 ? metodoPago : undefined;
  const referenciaEfectiva =
    pagoInicialEfectivo > 0 && metodoPagoEfectivo === 'transferencia'
      ? referencia.trim() || undefined
      : undefined;
  const comprobanteEfectivo =
    pagoInicialEfectivo > 0 && metodoPagoEfectivo === 'transferencia'
      ? comprobanteUri || undefined
      : undefined;

  const datos = useMemo(
    () => ({
      clienteId,
      items: items.map(({ productoId, concepto, cantidad, precioUnitario }) => ({
        ...(productoId ? { productoId } : {}),
        concepto,
        cantidad,
        precioUnitario,
      })),
      pagoInicial: pagoInicialEfectivo,
      metodoPago: metodoPagoEfectivo,
      referencia: referenciaEfectiva,
      comprobanteUri: comprobanteEfectivo,
      numeroCuotas,
      frecuencia,
      fechaPrimeraCuota,
    }),
    [
      clienteId,
      items,
      pagoInicialEfectivo,
      metodoPagoEfectivo,
      referenciaEfectiva,
      comprobanteEfectivo,
      numeroCuotas,
      frecuencia,
      fechaPrimeraCuota,
    ],
  );

  const validacion = ventaCreditoSchema.safeParse(datos);
  const cronograma = validacion.success
    ? calcularCronograma(total, pagoInicialEfectivo, numeroCuotas, frecuencia, fechaPrimeraCuota)
    : [];

  const iniciarEdicionDesdeRevision = useCallback(
    (pasoDestino: 1 | 2 | 3) => {
      snapshotRef.current = {
        clienteId,
        items: items.map((it) => ({ ...it })),
        conPagoInicial,
        pagoInicial,
        metodoPago,
        referencia,
        comprobanteUri,
        numeroCuotas,
        frecuencia,
        fechaPrimeraCuota,
      };
      setAvisoRevision(null);
      setEditandoDesdeRevision(true);
      setPaso(pasoDestino);
    },
    [
      clienteId,
      items,
      conPagoInicial,
      pagoInicial,
      metodoPago,
      referencia,
      comprobanteUri,
      numeroCuotas,
      frecuencia,
      fechaPrimeraCuota,
    ],
  );

  const cancelarEdicionDesdeRevision = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap) {
      setClienteId(snap.clienteId);
      setItemsEstado(snap.items);
      setConPagoInicial(snap.conPagoInicial);
      setPagoInicial(snap.pagoInicial);
      setMetodoPagoEstado(snap.metodoPago);
      setReferencia(snap.referencia);
      setComprobanteUri(snap.comprobanteUri);
      setNumeroCuotas(snap.numeroCuotas);
      setFrecuenciaEstado(snap.frecuencia);
      setFechaPrimeraCuota(snap.fechaPrimeraCuota);
      snapshotRef.current = null;
    }
    setAvisoRevision(null);
    setEditandoDesdeRevision(false);
    setPaso(4);
  }, []);

  const guardarEdicionDesdeRevision = useCallback((): boolean => {
    if (total > 0 && pagoInicialEfectivo >= total) {
      setAvisoRevision(
        pagoInicialEfectivo === total
          ? 'El pago inicial cubre el total de la venta. Ajusta el pago inicial o pásala a contado.'
          : 'El nuevo total es menor al pago inicial registrado. Ajusta el pago inicial para continuar.',
      );
      setEditandoDesdeRevision(true);
      setPaso(3);
      return false;
    }
    snapshotRef.current = null;
    setAvisoRevision(null);
    setEditandoDesdeRevision(false);
    setPaso(4);
    return true;
  }, [pagoInicialEfectivo, total]);

  const tieneCambios =
    Boolean(clienteId && clienteId !== (clienteInicial ?? '')) ||
    items.length > 0 ||
    pagoInicialEfectivo > 0 ||
    Boolean(metodoPagoEfectivo) ||
    referencia.trim() !== '';

  const confirmar = useCallback(async () => {
    if (!validacion.success || guardandoRef.current || resultado === 'exito') return;
    guardandoRef.current = true;
    setGuardando(true);
    setResultado(null);
    try {
      const creada = await crearVentaCreditoLocal(validacion.data);
      const cli = clientes.find((c) => c.id === clienteId);
      setVentaRegistrada({
        id: creada?.id ?? '',
        clienteNombre: cli?.nombre ?? 'Cliente',
        total,
        recibidoHoy: pagoInicialEfectivo,
        saldoPendiente: Math.max(0, total - pagoInicialEfectivo),
        guardadaOffline: !online,
      });
      setResultado('exito');
      if (online) {
        // RF-48/RF-49: una sola sincronización en segundo plano; el coordinador
        // encadena clientes y ventas y nunca bloquea la confirmación.
        void sincronizarCuentaEnSegundoPlano();
      }
    } catch {
      setResultado('error');
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }, [clienteId, clientes, online, pagoInicialEfectivo, resultado, total, validacion]);

  return {
    paso,
    setPaso,
    zonaHoraria,
    hoyNegocio,
    clientes,
    cargandoClientes,
    errorClientes,
    cargarClientes,
    busqueda,
    buscar,
    clienteId,
    setClienteId,
    items,
    setItems,
    actualizarItem,
    agregarItem,
    quitarItem,
    eliminadoReciente,
    deshacerEliminacion,
    limpiarEliminadoReciente,
    conPagoInicial,
    activarPagoInicial,
    pagoInicial,
    setPagoInicial,
    metodoPago,
    setMetodoPago,
    referencia,
    setReferencia,
    comprobanteUri,
    setComprobanteUri,
    numeroCuotas,
    setNumeroCuotas,
    frecuencia,
    setFrecuencia,
    fechaPrimeraCuota,
    setFechaPrimeraCuota,
    total,
    cronograma,
    validacion,
    online,
    guardando,
    resultado,
    ventaRegistrada,
    confirmar,
    editandoDesdeRevision,
    avisoRevision,
    iniciarEdicionDesdeRevision,
    cancelarEdicionDesdeRevision,
    guardarEdicionDesdeRevision,
    tieneCambios,
  };
}
