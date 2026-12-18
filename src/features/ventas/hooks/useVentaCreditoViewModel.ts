import { useCallback, useEffect, useMemo, useState } from 'react';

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
import { sincronizarCuentaEnSegundoPlano } from '@/sync/coordinadorSync.service';

export function useVentaCreditoViewModel(clienteInicial?: string) {
  const [paso, setPaso] = useState(1);
  const [clientes, setClientes] = useState<ClienteLocal[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [clienteId, setClienteId] = useState(clienteInicial ?? '');
  const [items, setItems] = useState<VentaCreditoFormulario['items']>([
    { concepto: '', cantidad: 1, precioUnitario: 0 },
  ]);
  const [pagoInicial, setPagoInicial] = useState(0);
  const [metodoPago, setMetodoPago] = useState<'efectivo' | 'transferencia' | undefined>();
  const [referencia, setReferencia] = useState('');
  const [comprobanteUri, setComprobanteUri] = useState<string | null>(null);
  const [numeroCuotas, setNumeroCuotas] = useState(1);
  const [frecuencia, setFrecuenciaEstado] = useState<Frecuencia>('mensual');
  // RF-17 CA3: la primera cuota se sugiere según la frecuencia, contando desde hoy.
  const [fechaPrimeraCuota, setFechaPrimeraCuota] = useState(() => siguienteFechaPago('mensual'));
  // RF-17 CA3/RF-18 CA2-CA3: al cambiar la frecuencia se recalcula la primera cuota.
  const setFrecuencia = useCallback((nueva: Frecuencia) => {
    setFrecuenciaEstado(nueva);
    setFechaPrimeraCuota(siguienteFechaPago(nueva));
  }, []);
  const [online, setOnline] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<'exito' | 'error' | null>(null);
  // RF-15 CA1-CA3: los datos parciales del formulario nunca deben desbordar ni lanzar.
  const total = useMemo(() => calcularTotalSeguro(items) ?? 0, [items]);
  const datos = useMemo(
    () => ({
      clienteId,
      items,
      pagoInicial,
      metodoPago,
      referencia: referencia || undefined,
      comprobanteUri: metodoPago === 'transferencia' ? comprobanteUri || undefined : undefined,
      numeroCuotas,
      frecuencia,
      fechaPrimeraCuota,
    }),
    [
      clienteId,
      items,
      pagoInicial,
      metodoPago,
      referencia,
      comprobanteUri,
      numeroCuotas,
      frecuencia,
      fechaPrimeraCuota,
    ],
  );
  const validacion = ventaCreditoSchema.safeParse(datos);
  const cronograma = validacion.success
    ? calcularCronograma(total, pagoInicial, numeroCuotas, frecuencia, fechaPrimeraCuota)
    : [];
  const cargarClientes = useCallback(
    async (texto = busqueda) => {
      setClientes(await listarClientes(texto));
    },
    [busqueda],
  );
  useEffect(() => {
    void Promise.all([listarClientes(''), hayConexion()]).then(([lista, conectado]) => {
      setClientes(lista);
      setOnline(conectado);
    });
    const observar =
      typeof observarConexion === 'function'
        ? observarConexion((estado) => setOnline(estado !== 'desconectado'))
        : () => undefined;
    return observar;
  }, []);
  const buscar = (texto: string) => {
    setBusqueda(texto);
    void listarClientes(texto).then(setClientes);
  };
  const actualizarItem = (
    indice: number,
    cambio: Partial<VentaCreditoFormulario['items'][number]>,
  ) =>
    setItems((actuales) =>
      actuales.map((item, i) => (i === indice ? { ...item, ...cambio } : item)),
    );
  const confirmar = async () => {
    if (!validacion.success || guardando) return;
    setGuardando(true);
    setResultado(null);
    try {
      await crearVentaCreditoLocal(validacion.data);
      setResultado('exito');
      if (online) {
        // RF-48/RF-49: una sola sincronización en segundo plano; el coordinador
        // encadena clientes y ventas y nunca bloquea la confirmación.
        void sincronizarCuentaEnSegundoPlano();
      }
    } catch {
      setResultado('error');
    } finally {
      setGuardando(false);
    }
  };
  return {
    paso,
    setPaso,
    clientes,
    cargarClientes,
    busqueda,
    buscar,
    clienteId,
    setClienteId,
    items,
    setItems,
    actualizarItem,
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
    confirmar,
  };
}
