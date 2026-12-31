import { format, startOfMonth, startOfWeek } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { listarEgresos, type EgresoItem } from '@/db/egresos.repository';
import type { TipoEgreso } from '@/features/egresos/schemas/egreso.schema';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';

export type FiltroTipoEgreso = 'todos' | TipoEgreso;
export type PeriodoEgresos = 'todo' | 'hoy' | 'semana' | 'mes' | 'personalizado';

async function obtenerHoyCuenta(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Respaldo con fecha del dispositivo si aún no hay perfil disponible.
  }
  return format(new Date(), 'yyyy-MM-dd');
}

// RF-29 CA1-CA3: ViewModel de consulta, filtros por tipo/rango y total del periodo.
export function useEgresosViewModel() {
  const [egresos, setEgresos] = useState<EgresoItem[]>([]);
  const [totalPeriodo, setTotalPeriodo] = useState(0);
  const [tipo, setTipo] = useState<FiltroTipoEgreso>('todos');
  const [periodo, setPeriodo] = useState<PeriodoEgresos>('todo');
  const [hoy, setHoy] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [personalizado, setPersonalizado] = useState(() => {
    const actual = format(new Date(), 'yyyy-MM-dd');
    return { desde: actual, hasta: actual };
  });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [online, setOnline] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [errorSync, setErrorSync] = useState(false);
  const enSync = useRef(false);
  const montado = useRef(true);
  const yaCargo = useRef(false);
  const onlineRef = useRef(online);

  useEffect(() => () => {
    montado.current = false;
  }, []);

  useEffect(() => {
    void obtenerHoyCuenta().then((fechaHoy) => {
      if (!montado.current) return;
      setHoy(fechaHoy);
      setPersonalizado({ desde: fechaHoy, hasta: fechaHoy });
    });
  }, []);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const rango = useMemo(() => {
    if (periodo === 'todo') return { desde: undefined, hasta: undefined };
    if (periodo === 'hoy') return { desde: hoy, hasta: hoy };
    if (periodo === 'semana') {
      const inicio = format(startOfWeek(new Date(`${hoy}T12:00:00`), { weekStartsOn: 1 }), 'yyyy-MM-dd');
      return { desde: inicio, hasta: hoy };
    }
    if (periodo === 'mes') {
      const inicio = format(startOfMonth(new Date(`${hoy}T12:00:00`)), 'yyyy-MM-dd');
      return { desde: inicio, hasta: hoy };
    }
    return personalizado;
  }, [hoy, periodo, personalizado]);

  const errorRango =
    periodo === 'personalizado' &&
    Boolean(rango.desde && rango.hasta && rango.desde > rango.hasta);

  const cargar = useCallback(async () => {
    if (errorRango) {
      setEgresos([]);
      setTotalPeriodo(0);
      setCargando(false);
      return;
    }
    if (!yaCargo.current) setCargando(true);
    setError(false);
    try {
      const resultado = await listarEgresos({
        tipo,
        desde: rango.desde,
        hasta: rango.hasta,
      });
      if (!montado.current) return;
      setEgresos(resultado.egresos);
      setTotalPeriodo(resultado.totalPeriodo);
      yaCargo.current = true;
    } catch {
      if (montado.current) setError(true);
    } finally {
      if (montado.current) setCargando(false);
    }
  }, [errorRango, rango.desde, rango.hasta, tipo]);

  const sincronizar = useCallback(async () => {
    if (enSync.current) return;
    enSync.current = true;
    if (montado.current) {
      setSincronizando(true);
      setErrorSync(false);
    }
    try {
      const resultado = await sincronizarCuenta();
      if (!montado.current) return;
      if (resultado.estado === 'sinConexion') {
        setOnline(false);
      } else if (resultado.estado === 'ok' || resultado.estado === 'parcial') {
        setOnline(true);
        if (resultado.estado === 'parcial') setErrorSync(true);
        await cargar();
      } else {
        setErrorSync(true);
      }
    } catch (err) {
      if (!montado.current) return;
      if (esErrorSinConexion(err)) setOnline(false);
      else setErrorSync(true);
    } finally {
      enSync.current = false;
      if (montado.current) setSincronizando(false);
    }
  }, [cargar]);

  const sincronizarRef = useRef(sincronizar);

  useEffect(() => {
    sincronizarRef.current = sincronizar;
    onlineRef.current = online;
  }, [online, sincronizar]);

  const ultimoSyncFocoRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const frame = requestAnimationFrame(() => {
        timer = setTimeout(() => {
          if (cancelado) return;
          void cargar();
          const ahora = Date.now();
          if (onlineRef.current && ahora - ultimoSyncFocoRef.current >= 15_000) {
            ultimoSyncFocoRef.current = ahora;
            void sincronizarRef.current();
          }
        }, 0);
      });
      return () => {
        cancelado = true;
        cancelAnimationFrame(frame);
        if (timer) clearTimeout(timer);
      };
    }, [cargar]),
  );

  return {
    egresos,
    totalPeriodo,
    tipo,
    setTipo,
    periodo,
    setPeriodo,
    personalizado,
    setPersonalizado,
    rango,
    errorRango,
    cargando,
    error,
    online,
    sincronizando,
    errorSync,
    cargar,
    sincronizar,
  };
}
