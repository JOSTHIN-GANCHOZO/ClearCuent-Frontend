import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { listarVentas, type VentaLista } from '@/db/ventas.repository';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { useSyncEnVivo } from '@/sync/useSyncEnVivo';

export type FiltroVentas = 'todas' | 'credito' | 'abonadas' | 'sin_abono' | 'contado';
export type ModalidadFiltro = 'todas' | 'contado' | 'credito';
export type EstadoFiltro = 'todos' | VentaLista['estado'];

// RF-19 CA2: filtros detallados combinables con búsqueda y filtros rápidos.
export type FiltrosDetallados = {
  modalidad: ModalidadFiltro;
  estado: EstadoFiltro;
  clienteId: string;
  clienteNombre: string;
  desde: string;
  hasta: string;
};

export const FILTROS_DETALLADOS_INICIALES: FiltrosDetallados = {
  modalidad: 'todas',
  estado: 'todos',
  clienteId: '',
  clienteNombre: '',
  desde: '',
  hasta: '',
};

// RF-19 CA1/CA2: filtros rápidos sobre la lista cronológica de ventas.
export const FILTROS_VENTAS: { clave: FiltroVentas; etiqueta: string }[] = [
  { clave: 'todas', etiqueta: 'Todas' },
  { clave: 'credito', etiqueta: 'A crédito' },
  { clave: 'abonadas', etiqueta: 'Abonadas' },
  { clave: 'sin_abono', etiqueta: 'Sin abono' },
  { clave: 'contado', etiqueta: 'Al contado' },
];

export function coincideFiltro(venta: VentaLista, filtro: FiltroVentas): boolean {
  switch (filtro) {
    case 'credito':
      return venta.modalidad === 'credito';
    case 'abonadas':
      // Decisión aprobada en docs/decisiones/filtro-abonadas-rf19.md: incluye créditos
      // con pagos y saldo, aunque estén vencidos; las anuladas quedan fuera.
      return venta.modalidad === 'credito' && venta.estado !== 'anulada' && venta.pagado > 0 && venta.saldo > 0;
    case 'sin_abono':
      return venta.modalidad === 'credito' && venta.estado !== 'anulada' && venta.pagado === 0;
    case 'contado':
      return venta.modalidad === 'contado';
    default:
      return true;
  }
}

// RF-19 CA2: cada criterio detallado se combina con AND; fechas inclusivas YYYY-MM-DD.
export function coincideFiltrosDetallados(
  venta: VentaLista,
  filtros: FiltrosDetallados,
): boolean {
  if (filtros.modalidad !== 'todas' && venta.modalidad !== filtros.modalidad) return false;
  if (filtros.estado !== 'todos' && venta.estado !== filtros.estado) return false;
  if (filtros.clienteId !== '' && venta.clienteId !== filtros.clienteId) return false;
  if (filtros.desde !== '' && venta.fecha < filtros.desde) return false;
  if (filtros.hasta !== '' && venta.fecha > filtros.hasta) return false;
  return true;
}

const ETIQUETA_MODALIDAD: Record<Exclude<ModalidadFiltro, 'todas'>, string> = {
  contado: 'Al contado',
  credito: 'A crédito',
};

const ETIQUETA_ESTADO: Record<Exclude<EstadoFiltro, 'todos'>, string> = {
  pagada: 'Pagada',
  abonada: 'Abonada',
  pendiente: 'Pendiente',
  vencida: 'Vencida',
  anulada: 'Anulada',
};

function resumirFiltros(filtros: FiltrosDetallados): string {
  const partes: string[] = [];
  if (filtros.modalidad !== 'todas') partes.push(ETIQUETA_MODALIDAD[filtros.modalidad]);
  if (filtros.estado !== 'todos') partes.push(ETIQUETA_ESTADO[filtros.estado]);
  if (filtros.clienteNombre !== '') partes.push(filtros.clienteNombre);
  if (filtros.desde !== '' || filtros.hasta !== '') {
    partes.push(`${filtros.desde || 'Inicio'}–${filtros.hasta || 'Hoy'}`);
  }
  return partes.join(' · ');
}

export function hayFiltrosDetallados(filtros: FiltrosDetallados): boolean {
  return (
    filtros.modalidad !== 'todas' ||
    filtros.estado !== 'todos' ||
    filtros.clienteId !== '' ||
    filtros.desde !== '' ||
    filtros.hasta !== ''
  );
}

// Campos nuevos opcionales para no romper mocks/consumidores previos del ViewModel.
export type ListaVentasViewModel = {
  ventas: VentaLista[];
  visibles: VentaLista[];
  filtro: FiltroVentas;
  setFiltro: (filtro: FiltroVentas) => void;
  busqueda: string;
  setBusqueda: (busqueda: string) => void;
  cargando: boolean;
  error: boolean;
  cargar: () => Promise<void>;
  sincronizando?: boolean;
  errorSync?: boolean;
  sincronizar?: () => Promise<void>;
  filtrosDetallados?: FiltrosDetallados;
  filtrosActivos?: boolean;
  resumenFiltros?: string;
  aplicarFiltrosDetallados?: (filtros: FiltrosDetallados) => void;
  limpiarFiltrosDetallados?: () => void;
};

export function useListaVentasViewModel(): ListaVentasViewModel {
  const [ventas, setVentas] = useState<VentaLista[]>([]);
  const [filtro, setFiltro] = useState<FiltroVentas>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [errorSync, setErrorSync] = useState(false);
  const sincronizandoRef = useRef(false);
  const [filtrosDetallados, setFiltrosDetallados] = useState<FiltrosDetallados>(
    FILTROS_DETALLADOS_INICIALES,
  );

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setError(false);
    try {
      setVentas(await listarVentas());
    } catch {
      if (!silencioso) setError(true);
    } finally {
      if (!silencioso) setCargando(false);
    }
  }, []);

  const sincronizar = useCallback(async () => {
    if (sincronizandoRef.current) return;
    sincronizandoRef.current = true;
    setSincronizando(true);
    setErrorSync(false);
    try {
      // RF-19/RF-49: el coordinador encadena clientes y ventas con un único ciclo.
      const resultado = await sincronizarCuenta();
      if (resultado.estado !== 'ok' && resultado.estado !== 'parcial') setErrorSync(true);
      await cargar(true);
    } catch {
      setErrorSync(true);
    } finally {
      sincronizandoRef.current = false;
      setSincronizando(false);
    }
  }, [cargar]);

  const ultimoSyncFocoRef = useRef(0);

  // RF-19/RF-48: al abrir Ventas se lee primero SQLite y se difiere el sync tras pintar la pestaña.
  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const frame = requestAnimationFrame(() => {
        timer = setTimeout(() => {
          if (cancelado) return;
          void (async () => {
            await cargar();
            const ahora = Date.now();
            if (ahora - ultimoSyncFocoRef.current >= 15_000) {
              ultimoSyncFocoRef.current = ahora;
              await sincronizar();
            }
          })();
        }, 0);
      });
      return () => {
        cancelado = true;
        cancelAnimationFrame(frame);
        if (timer) clearTimeout(timer);
      };
    }, [cargar, sincronizar]),
  );

  useSyncEnVivo(useCallback(() => cargar(true), [cargar]));

  // RF-19 CA2: al aplicar modalidad se refleja el mismo criterio en el chip rápido.
  const aplicarFiltrosDetallados = useCallback((filtros: FiltrosDetallados) => {
    setFiltrosDetallados(filtros);
    if (filtros.modalidad !== 'todas') {
      setFiltro(filtros.modalidad);
    } else {
      setFiltro((actual) => (actual === 'contado' || actual === 'credito' ? 'todas' : actual));
    }
  }, []);

  const limpiarFiltrosDetallados = useCallback(() => {
    setFiltrosDetallados(FILTROS_DETALLADOS_INICIALES);
    setFiltro((actual) => (actual === 'contado' || actual === 'credito' ? 'todas' : actual));
  }, []);

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase('es-EC');
    return ventas.filter(
      (venta) =>
        coincideFiltro(venta, filtro) &&
        coincideFiltrosDetallados(venta, filtrosDetallados) &&
        (texto === '' || venta.clienteNombre.toLocaleLowerCase('es-EC').includes(texto)),
    );
  }, [ventas, filtro, busqueda, filtrosDetallados]);

  return {
    ventas,
    visibles,
    filtro,
    setFiltro,
    busqueda,
    setBusqueda,
    cargando,
    error,
    cargar,
    sincronizando,
    errorSync,
    sincronizar,
    filtrosDetallados,
    filtrosActivos: hayFiltrosDetallados(filtrosDetallados),
    resumenFiltros: resumirFiltros(filtrosDetallados),
    aplicarFiltrosDetallados,
    limpiarFiltrosDetallados,
  };
}
