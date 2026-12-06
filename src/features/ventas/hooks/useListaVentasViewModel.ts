import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { listarVentas, type VentaLista } from '@/db/ventas.repository';

export type FiltroVentas = 'todas' | 'credito' | 'abonadas' | 'sin_abono' | 'contado';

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
      // Decisión del 05/12/2026: incluye créditos con pagos y saldo, aunque estén vencidos.
      return venta.modalidad === 'credito' && venta.estado !== 'anulada' && venta.pagado > 0 && venta.saldo > 0;
    case 'sin_abono':
      return venta.modalidad === 'credito' && venta.estado !== 'anulada' && venta.pagado === 0;
    case 'contado':
      return venta.modalidad === 'contado';
    default:
      return true;
  }
}

export function useListaVentasViewModel() {
  const [ventas, setVentas] = useState<VentaLista[]>([]);
  const [filtro, setFiltro] = useState<FiltroVentas>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  const cargar = useCallback(async () => {
    setError(false);
    try {
      setVentas(await listarVentas());
    } catch {
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  // RF-19 CA1: al volver de registrar una venta, la lista se refresca al recuperar el foco.
  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase('es-EC');
    return ventas.filter(
      (venta) =>
        coincideFiltro(venta, filtro) &&
        (texto === '' || venta.clienteNombre.toLocaleLowerCase('es-EC').includes(texto)),
    );
  }, [ventas, filtro, busqueda]);

  return { ventas, visibles, filtro, setFiltro, busqueda, setBusqueda, cargando, error, cargar };
}
