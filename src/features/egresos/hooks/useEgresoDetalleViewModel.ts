import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { anularEgresoLocal, obtenerEgreso, type EgresoItem } from '@/db/egresos.repository';
import {
  anularEgresoSchema,
  egresoSchema,
  type EgresoFormulario,
} from '@/features/egresos/schemas/egreso.schema';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import { editarEgresoOnline } from '@/services/egresos.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';

// RF-30 / RF-31: consulta, edición online y anulación offline-first de un egreso.
export function useEgresoDetalleViewModel(id: string) {
  const [egreso, setEgreso] = useState<EgresoItem | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [online, setOnline] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const enCurso = useRef(false);
  const montado = useRef(true);

  useEffect(() => () => {
    montado.current = false;
  }, []);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(false);
    try {
      const encontrado = await obtenerEgreso(id);
      if (!montado.current) return;
      setEgreso(encontrado);
    } catch {
      if (montado.current) setErrorCarga(true);
    } finally {
      if (montado.current) setCargando(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  // RF-30 CA1-CA3: editar exige conexión.
  const guardarEdicion = useCallback(
    async (datos: EgresoFormulario): Promise<boolean> => {
      if (!online) {
        setErrorAccion('Necesitas conexión a internet para editar un egreso.');
        return false;
      }
      const validacion = egresoSchema.safeParse(datos);
      if (!validacion.success) {
        setErrorAccion(validacion.error.issues[0]?.message ?? 'Revisa los datos ingresados.');
        return false;
      }
      if (enCurso.current) return false;
      enCurso.current = true;
      setGuardando(true);
      setErrorAccion(null);
      try {
        const actualizado = await editarEgresoOnline(id, validacion.data);
        if (montado.current) setEgreso(actualizado);
        return true;
      } catch (error) {
        if (montado.current) {
          setErrorAccion(
            esErrorSinConexion(error)
              ? 'No hay conexión con el servidor. Intenta cuando tengas internet.'
              : 'No se pudo actualizar el egreso.',
          );
        }
        return false;
      } finally {
        enCurso.current = false;
        if (montado.current) setGuardando(false);
      }
    },
    [id, online],
  );

  // RF-31 CA1-CA2: anular con motivo obligatorio, funciona sin conexión.
  const anular = useCallback(
    async (motivo: string): Promise<boolean> => {
      const validacion = anularEgresoSchema.safeParse({ motivo });
      if (!validacion.success) {
        setErrorAccion(validacion.error.issues[0]?.message ?? 'Ingresa el motivo de anulación.');
        return false;
      }
      if (enCurso.current) return false;
      enCurso.current = true;
      setGuardando(true);
      setErrorAccion(null);
      try {
        await anularEgresoLocal(id, validacion.data.motivo);
        await cargar();
        if (online) void sincronizarCuenta();
        return true;
      } catch {
        if (montado.current) setErrorAccion('No se pudo anular el egreso.');
        return false;
      } finally {
        enCurso.current = false;
        if (montado.current) setGuardando(false);
      }
    },
    [cargar, id, online],
  );

  return {
    egreso,
    cargando,
    errorCarga,
    online,
    guardando,
    errorAccion,
    setErrorAccion,
    cargar,
    guardarEdicion,
    anular,
  };
}
