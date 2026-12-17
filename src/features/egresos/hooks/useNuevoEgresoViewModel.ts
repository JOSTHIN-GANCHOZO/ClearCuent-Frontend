import { format } from 'date-fns';
import { useEffect, useMemo, useRef, useState } from 'react';

import { crearEgresoLocal } from '@/db/egresos.repository';
import { egresoSchema, type TipoEgreso } from '@/features/egresos/schemas/egreso.schema';
import { observarConexion } from '@/services/conexion.service';
import { obtenerPerfilSeguro } from '@/services/sesion.service';
import { fechaNegocioEnZona } from '@/shared/fechas';

// RF-28 CA1-CA4: registro de gasto o inversión offline-first.
export function useNuevoEgresoViewModel() {
  const [tipo, setTipo] = useState<TipoEgreso>('gasto');
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState(0);
  const [fecha, setFecha] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [online, setOnline] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [tocados, setTocados] = useState<Partial<Record<'concepto' | 'monto' | 'fecha', boolean>>>({});
  const [errorGuardar, setErrorGuardar] = useState(false);
  const enCurso = useRef(false);

  useEffect(() => {
    void obtenerPerfilSeguro()
      .then((perfil) => {
        if (perfil.tipo === 'perfil') {
          setFecha(fechaNegocioEnZona(new Date(), perfil.perfil.zonaHoraria));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => observarConexion((estado) => setOnline(estado !== 'desconectado')), []);

  const validacion = useMemo(
    () => egresoSchema.safeParse({ tipo, concepto, monto, fecha }),
    [concepto, fecha, monto, tipo],
  );

  const errores = useMemo(() => {
    if (validacion.success) return {};
    const mapa: Partial<Record<'concepto' | 'monto' | 'fecha', string>> = {};
    for (const issue of validacion.error.issues) {
      const campo = issue.path[0];
      if (
        (campo === 'concepto' || campo === 'monto' || campo === 'fecha') &&
        (intentado || tocados[campo]) &&
        !mapa[campo]
      ) {
        mapa[campo] = issue.message;
      }
    }
    return mapa;
  }, [intentado, tocados, validacion]);

  const marcarTocado = (campo: 'concepto' | 'monto' | 'fecha') => {
    setTocados((actual) => (actual[campo] ? actual : { ...actual, [campo]: true }));
  };

  const actualizarConcepto = (valor: string) => {
    marcarTocado('concepto');
    setConcepto(valor);
  };

  const actualizarMonto = (valor: number) => {
    marcarTocado('monto');
    setMonto(valor);
  };

  const guardar = async (): Promise<boolean> => {
    setIntentado(true);
    setErrorGuardar(false);
    if (!validacion.success || enCurso.current) return false;
    enCurso.current = true;
    setGuardando(true);
    try {
      await crearEgresoLocal(validacion.data);
      return true;
    } catch {
      setErrorGuardar(true);
      return false;
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  };

  return {
    tipo,
    setTipo,
    concepto,
    setConcepto: actualizarConcepto,
    monto,
    setMonto: actualizarMonto,
    fecha,
    setFecha,
    marcarTocado,
    online,
    guardando,
    errorGuardar,
    errores,
    valido: validacion.success,
    guardar,
  };
}
