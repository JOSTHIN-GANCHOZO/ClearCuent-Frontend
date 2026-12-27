import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { listarClientes, type ClienteLocal } from '@/db/clientes.repository';
import { crearVentaContadoLocal } from '@/db/ventas.repository';
import { calcularTotalSeguro } from '@/features/ventas/schemas/ventaCredito.schema';
import {
  ventaContadoSchema,
  type VentaContadoFormulario,
} from '@/features/ventas/schemas/ventaContado.schema';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { sincronizarCuentaEnSegundoPlano } from '@/sync/coordinadorSync.service';

export type MetodoPago = 'efectivo' | 'transferencia';

// RF-16/RF-15: ViewModel del registro de venta al contado (DA-02/MVVM).
export function useVentaContadoViewModel(clienteInicial?: string) {
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [clienteId, setClienteId] = useState(clienteInicial ?? '');
  const [clienteNombre, setClienteNombre] = useState('');
  const [items, setItems] = useState<VentaContadoFormulario['items']>([
    { concepto: '', cantidad: 1, precioUnitario: 0 },
  ]);
  const [metodoPago, setMetodoPagoEstado] = useState<MetodoPago | undefined>();
  const [referencia, setReferencia] = useState('');
  const [comprobanteUri, setComprobanteUri] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [cargandoClientes, setCargandoClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState(false);
  const [mostrarResumen, setMostrarResumen] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<'exito' | 'error' | null>(null);
  const [ventaId, setVentaId] = useState<string | null>(null);
  // Prevención de doble toque: ref síncrona además del estado para bloquear pulsaciones dobles.
  const guardandoRef = useRef(false);

  // B-3: con efectivo no se conserva ni se envía la referencia.
  const setMetodoPago = (metodo: MetodoPago) => {
    setMetodoPagoEstado(metodo);
    if (metodo === 'efectivo') {
      setReferencia('');
      setComprobanteUri(null);
    }
  };

  const cargarClientes = useCallback(async (texto = '') => {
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
        // H-1: cliente preseleccionado al volver desde la creación de cliente.
        if (clienteInicial) {
          setClienteNombre(lista.find((cliente) => cliente.id === clienteInicial)?.nombre ?? '');
        }
      })
      .catch(() => setErrorClientes(true))
      .finally(() => setCargandoClientes(false));
    const observar =
      typeof observarConexion === 'function'
        ? observarConexion((estado) => setOnline(estado !== 'desconectado'))
        : () => undefined;
    return observar;
  }, [clienteInicial]);

  const buscar = (texto: string) => {
    setBusqueda(texto);
    void cargarClientes(texto);
  };

  const seleccionarCliente = (id: string) => {
    setClienteId(id);
    setClienteNombre(clientes.find((cliente) => cliente.id === id)?.nombre ?? '');
  };

  const quitarCliente = () => {
    setClienteId('');
    setClienteNombre('');
  };

  const actualizarItem = (
    indice: number,
    cambio: Partial<VentaContadoFormulario['items'][number]>,
  ) =>
    setItems((actuales) =>
      actuales.map((item, i) => (i === indice ? { ...item, ...cambio } : item)),
    );

  const agregarItem = () =>
    setItems((actuales) => [...actuales, { concepto: '', cantidad: 1, precioUnitario: 0 }]);

  const quitarItem = (indice: number) =>
    setItems((actuales) => actuales.filter((_, i) => i !== indice));

  // RF-15 CA1-CA3: los datos parciales nunca desbordan ni lanzan.
  const total = useMemo(() => calcularTotalSeguro(items) ?? 0, [items]);
  const datos = useMemo(
    () => ({
      clienteId: clienteId || undefined,
      items,
      metodoPago,
      // B-3: la referencia solo aplica a transferencia.
      referencia: metodoPago === 'transferencia' ? referencia.trim() || undefined : undefined,
      comprobanteUri: metodoPago === 'transferencia' ? comprobanteUri || undefined : undefined,
    }),
    [clienteId, items, metodoPago, referencia, comprobanteUri],
  );
  const validacion = ventaContadoSchema.safeParse(datos);
  const puedeRevisar = validacion.success;

  const irAResumen = () => {
    if (!validacion.success) return;
    setResultado(null);
    setMostrarResumen(true);
  };

  const volverAEditar = () => {
    setResultado(null);
    setMostrarResumen(false);
  };

  const confirmar = async () => {
    if (!validacion.success || guardandoRef.current) return;
    guardandoRef.current = true;
    setGuardando(true);
    setResultado(null);
    try {
      const creada = await crearVentaContadoLocal(validacion.data);
      // H-3/M-1: se expone el id creado para ofrecer detalle y comprobante.
      setVentaId(creada.id);
      setResultado('exito');
      // RF-48/RF-49: la venta queda local; si hay red se delega al coordinador en
      // segundo plano (una sola llamada que encadena clientes y ventas).
      if (online) void sincronizarCuentaEnSegundoPlano();
    } catch {
      setResultado('error');
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  return {
    clientes,
    busqueda,
    buscar,
    clienteId,
    clienteNombre,
    seleccionarCliente,
    quitarCliente,
    cargandoClientes,
    errorClientes,
    recargarClientes: () => void cargarClientes(busqueda),
    items,
    setItems,
    actualizarItem,
    agregarItem,
    quitarItem,
    metodoPago,
    setMetodoPago,
    referencia,
    setReferencia,
    comprobanteUri,
    setComprobanteUri,
    total,
    puedeRevisar,
    datos,
    mostrarResumen,
    irAResumen,
    volverAEditar,
    online,
    guardando,
    resultado,
    ventaId,
    confirmar,
  };
}
