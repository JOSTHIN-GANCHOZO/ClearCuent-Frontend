import { format, parseISO, startOfMonth } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  listarHistorialMovimientos,
  type FiltroTipoMovimiento,
  type MovimientoHistorial,
} from '@/db/panel.repository';
import { rangoValido, type RangoFechas } from '@/features/panel/periodos';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';

async function obtenerHoyNegocio(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Respaldo con la fecha del dispositivo si el perfil no está disponible.
  }
  return format(new Date(), 'yyyy-MM-dd');
}

const rangoMesActual = (hoy: string): RangoFechas => ({
  desde: format(startOfMonth(parseISO(hoy)), 'yyyy-MM-dd'),
  hasta: hoy,
});

export type HistorialViewModel = {
  tipo: FiltroTipoMovimiento;
  cambiarTipo: (tipo: FiltroTipoMovimiento) => void;
  rango: RangoFechas;
  cambiarDesde: (desde: string) => void;
  cambiarHasta: (hasta: string) => void;
  errorRango: boolean;
  movimientos: MovimientoHistorial[];
  cargando: boolean;
  error: boolean;
  cargar: () => Promise<void>;
};

// RF-35: ViewModel del historial consolidado. Por defecto muestra el mes
// calendario en curso hasta el día de negocio actual.
export function useHistorialViewModel(): HistorialViewModel {
  const [hoy, setHoy] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [tipo, setTipo] = useState<FiltroTipoMovimiento>('todos');
  const [rango, setRango] = useState<RangoFechas>(() =>
    rangoMesActual(format(new Date(), 'yyyy-MM-dd')),
  );
  const desdeTocadoRef = useRef(false);
  const hastaTocadoRef = useRef(false);
  const tokenRef = useRef(0);
  const yaCargoRef = useRef(false);
  const [movimientos, setMovimientos] = useState<MovimientoHistorial[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  const errorRango = !rangoValido(rango);

  const cargar = useCallback(async () => {
    if (!rangoValido(rango)) {
      setCargando(false);
      setError(false);
      return;
    }
    const token = ++tokenRef.current;
    if (!yaCargoRef.current) setCargando(true);
    setError(false);
    try {
      const lista = await listarHistorialMovimientos(rango.desde, rango.hasta, tipo);
      if (token !== tokenRef.current) return;
      setMovimientos(lista);
      yaCargoRef.current = true;
    } catch {
      if (token === tokenRef.current) setError(true);
    } finally {
      if (token === tokenRef.current) setCargando(false);
    }
  }, [rango, tipo]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  useEffect(() => {
    // Se difiere un microtask para no encadenar renders sincrónicos en el efecto.
    void Promise.resolve().then(cargar);
  }, [cargar]);

  // RES-08: corrige la fecha inicial si el día de negocio de la cuenta difiere
  // del dispositivo; solo si la persona no ha elegido fechas manualmente.
  useEffect(() => {
    let activo = true;
    void obtenerHoyNegocio().then((actual) => {
      if (!activo || actual === hoy) return;
      setHoy(actual);
      setRango((previo) => ({
        desde: desdeTocadoRef.current ? previo.desde : rangoMesActual(actual).desde,
        hasta: hastaTocadoRef.current ? previo.hasta : actual,
      }));
    });
    return () => {
      activo = false;
    };
  }, [hoy]);

  const cambiarTipo = useCallback((nuevo: FiltroTipoMovimiento) => setTipo(nuevo), []);

  const cambiarDesde = useCallback((desde: string) => {
    desdeTocadoRef.current = true;
    setRango((previo) => ({ ...previo, desde }));
  }, []);

  const cambiarHasta = useCallback((hasta: string) => {
    hastaTocadoRef.current = true;
    setRango((previo) => ({ ...previo, hasta }));
  }, []);

  return {
    tipo,
    cambiarTipo,
    rango,
    cambiarDesde,
    cambiarHasta,
    errorRango,
    movimientos,
    cargando,
    error,
    cargar,
  };
}
