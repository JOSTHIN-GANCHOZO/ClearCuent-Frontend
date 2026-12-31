import { format } from 'date-fns';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  listarCuotasAtencion,
  obtenerIndicadoresPanel,
  type CuotasAtencion,
  type IndicadoresPanel,
} from '@/db/panel.repository';
import {
  CONFIG_RECORDATORIOS_DEFECTO,
  obtenerConfigRecordatoriosLocal,
} from '@/db/recordatorios.repository';
import {
  rangoDePeriodo,
  rangoValido,
  type PeriodoPanel,
  type RangoFechas,
} from '@/features/panel/periodos';
import { hayConexion, observarConexion } from '@/services/conexion.service';
import { reconciliarNotificacionesLocales } from '@/services/notificacionesLocales.service';
import { registrarTokenPushActual } from '@/services/recordatorios.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';
import { obtenerEstadoOffline, type EstadoOffline } from '@/sync/estadoOffline.service';
import { useSyncEnVivo } from '@/sync/useSyncEnVivo';

const INDICADORES_VACIOS: IndicadoresPanel = {
  ventas: 0,
  cobrado: 0,
  deuda: 0,
  efectivo: 0,
  transferencia: 0,
  gastos: 0,
  inversiones: 0,
};

const CUOTAS_VACIAS: CuotasAtencion = { hoy: [], proximas: [], vencidas: [] };

// RES-08/RN 5.2.7: fecha de negocio en la zona de la cuenta. Se compone con las
// utilidades existentes (perfil persistido + fechaNegocioEnZona) sin duplicar
// la lógica del repositorio de ventas.
async function obtenerHoyNegocio(): Promise<string> {
  try {
    const perfil = await obtenerPerfilSeguro();
    if (perfil.tipo === 'perfil') {
      return fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria);
    }
  } catch {
    // Sin perfil disponible se conserva la fecha del dispositivo como respaldo.
  }
  return format(new Date(), 'yyyy-MM-dd');
}

export type PanelViewModel = {
  periodo: PeriodoPanel;
  cambiarPeriodo: (periodo: PeriodoPanel) => void;
  personalizado: RangoFechas;
  cambiarPersonalizado: (rango: RangoFechas) => void;
  rango: RangoFechas;
  errorRango: boolean;
  hoy: string;
  indicadores: IndicadoresPanel;
  cuotas: CuotasAtencion;
  cargando: boolean;
  error: boolean;
  sincronizando: boolean;
  errorSync: boolean;
  estadoOffline?: EstadoOffline;
  cargar: () => Promise<void>;
  sincronizar: () => Promise<void>;
};

// RF-32/RF-33/RF-34: ViewModel del panel. Las lecturas son locales (RF-32 CA5);
// la sincronización se lanza en segundo plano al enfocar o recuperar red.
export function usePanelViewModel(): PanelViewModel {
  const [periodo, setPeriodo] = useState<PeriodoPanel>('hoy');
  const [personalizado, setPersonalizado] = useState<RangoFechas>(() => {
    const hoy = format(new Date(), 'yyyy-MM-dd');
    return { desde: hoy, hasta: hoy };
  });
  const [hoy, setHoy] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const hoyRef = useRef(hoy);
  const personalizadoTocadoRef = useRef(false);
  const tokenCargaRef = useRef(0);
  const yaCargoRef = useRef(false);
  const sincronizandoRef = useRef(false);
  const pushRegistradoRef = useRef(false);
  const [indicadores, setIndicadores] = useState<IndicadoresPanel>(INDICADORES_VACIOS);
  const [cuotas, setCuotas] = useState<CuotasAtencion>(CUOTAS_VACIAS);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [errorSync, setErrorSync] = useState(false);
  const [estadoOffline, setEstadoOffline] = useState<EstadoOffline>({
    nivel: 'normal',
    diasSinSincronizar: 0,
  });

  const rango = useMemo(
    () => rangoDePeriodo(periodo, hoy, personalizado),
    [periodo, hoy, personalizado],
  );
  const errorRango = periodo === 'personalizado' && !rangoValido(personalizado);

  const cargar = useCallback(async (silencioso = false) => {
    if (periodo === 'personalizado' && !rangoValido(personalizado)) {
      setCargando(false);
      setError(false);
      return;
    }
    const rangoActual = rangoDePeriodo(periodo, hoy, personalizado);
    const token = ++tokenCargaRef.current;
    if (!silencioso && !yaCargoRef.current) setCargando(true);
    setError(false);
    try {
      const configRecordatorios = await obtenerConfigRecordatoriosLocal().catch(
        () => CONFIG_RECORDATORIOS_DEFECTO,
      );
      const [nuevosIndicadores, nuevasCuotas, estadoOff] = await Promise.all([
        obtenerIndicadoresPanel(rangoActual.desde, rangoActual.hasta),
        listarCuotasAtencion(hoy, configRecordatorios.diasAntes),
        obtenerEstadoOffline(),
      ]);
      if (token !== tokenCargaRef.current) return;
      setIndicadores(nuevosIndicadores);
      setCuotas(nuevasCuotas);
      setEstadoOffline(estadoOff);
      const primeraCarga = !yaCargoRef.current;
      yaCargoRef.current = true;
      if (primeraCarga || silencioso) {
        void reconciliarNotificacionesLocales();
      }
    } catch {
      if (token === tokenCargaRef.current) setError(true);
    } finally {
      if (token === tokenCargaRef.current) setCargando(false);
    }
  }, [periodo, hoy, personalizado]);

  const sincronizar = useCallback(async () => {
    if (sincronizandoRef.current) return;
    sincronizandoRef.current = true;
    setSincronizando(true);
    setErrorSync(false);
    try {
      if (!(await hayConexion())) return;
      if (!pushRegistradoRef.current) {
        pushRegistradoRef.current = true;
        void registrarTokenPushActual();
      }
      // RF-32/RF-49: una sola llamada al coordinador (encadena clientes y ventas).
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

  const cargarRef = useRef(cargar);
  const sincronizarRef = useRef(sincronizar);

  useEffect(() => {
    cargarRef.current = cargar;
    sincronizarRef.current = sincronizar;
  }, [cargar, sincronizar]);

  const ultimoSyncFocoRef = useRef(0);

  // RF-32/RF-49: al entrar al panel se leen los datos locales y se difiere
  // la sincronización para no bloquear la transición de pestaña.
  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      void cargarRef.current(yaCargoRef.current);
      const frame = requestAnimationFrame(() => {
        timer = setTimeout(() => {
          if (cancelado) return;
          const ahora = Date.now();
          if (ahora - ultimoSyncFocoRef.current >= 15_000) {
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
    }, []),
  );

  useSyncEnVivo(useCallback(() => cargar(true), [cargar]));

  // RF-33 CA1: al cambiar periodo o rango personalizado se recalculan los datos sin re-sincronizar.
  useEffect(() => {
    if (!yaCargoRef.current) return;
    void cargar(true);
  }, [cargar]);

  // RF-49: al recuperar la conexión se reintenta empujar/descargar y recargar.
  useEffect(
    () =>
      observarConexion((estado) => {
        if (estado === 'conectado') void sincronizar();
      }),
    [sincronizar],
  );

  // RF-32 CA1/RF-34: si cambia el día de negocio, el panel se recalcula solo,
  // tanto por intervalo como al volver la app al primer plano.
  useEffect(() => {
    let activo = true;
    const revisarDia = async () => {
      try {
        const actual = await obtenerHoyNegocio();
        if (!activo || actual === hoyRef.current) return;
        hoyRef.current = actual;
        setHoy(actual);
        if (!personalizadoTocadoRef.current) {
          setPersonalizado({ desde: actual, hasta: actual });
        }
      } catch {
        // Se conserva la fecha disponible; el siguiente intento la corregirá.
      }
    };
    void revisarDia();
    const intervalo = setInterval(() => void revisarDia(), 60_000);
    const suscripcion = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') {
        void revisarDia();
        void cargar(true);
      }
    });
    return () => {
      activo = false;
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [cargar]);

  const cambiarPeriodo = useCallback(
    (nuevo: PeriodoPanel) => {
      if (nuevo === 'personalizado' && !personalizadoTocadoRef.current) {
        setPersonalizado({ desde: hoy, hasta: hoy });
      }
      setPeriodo(nuevo);
    },
    [hoy],
  );

  const cambiarPersonalizado = useCallback((nuevo: RangoFechas) => {
    personalizadoTocadoRef.current = true;
    setPersonalizado(nuevo);
  }, []);

  return {
    periodo,
    cambiarPeriodo,
    personalizado,
    cambiarPersonalizado,
    rango,
    errorRango,
    hoy,
    indicadores,
    cuotas,
    cargando,
    error,
    sincronizando,
    errorSync,
    estadoOffline,
    cargar,
    sincronizar,
  };
}
