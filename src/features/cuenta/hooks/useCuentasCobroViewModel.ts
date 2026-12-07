import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import {
  listarCuentasCobroLocal,
  obtenerEstadoCopiaCuentasCobro,
  type CuentaCobroLocal,
} from '@/db/cuentasCobro.repository';
import {
  cuentaCobroFormularioSchema,
  type DatosCuentaCobro,
} from '@/features/cuenta/schemas/cuentaCobro.schema';
import { observarConexion, type EstadoConexion } from '@/services/conexion.service';
import {
  crearCuentaCobroOnline,
  editarCuentaCobroOnline,
  eliminarCuentaCobroOnline,
  gestionDisponible,
  listarCuentasCobroOnline,
  type ResultadoMutacionCuentaCobro,
} from '@/services/cuentasCobro.service';

// RF-06/RF-50: mensaje legible por código de resultado de una gestión online.
export function mensajeResultadoCuenta(codigo: ResultadoMutacionCuentaCobro): string {
  switch (codigo) {
    case 'sinConexion':
      return 'Necesitas conexión para gestionar tus cuentas de cobro';
    case 'limiteAlcanzado':
      return 'Puedes registrar hasta cinco cuentas de cobro.';
    case 'inexistente':
      return 'Esta cuenta ya no está disponible. Actualiza la lista.';
    case 'datosInvalidos':
      return 'Revisa los datos de la cuenta.';
    case 'limiteSolicitudes':
      return 'Espera un momento antes de volver a intentarlo.';
    case 'sesionNoDisponible':
      return 'No pudimos confirmar tu sesión. Vuelve a iniciar la aplicación.';
    case 'sinConfirmacion':
      return 'No pudimos confirmar el guardado. Revisa la lista antes de volver a intentarlo.';
    case 'copiaDesactualizada':
      return 'Guardamos el cambio, pero no pudimos actualizar la lista. Revisa tu conexión.';
    case 'exito':
      return 'Listo.';
    default:
      return 'No pudimos guardar los cambios. Inténtalo nuevamente.';
  }
}

// RF-06: ViewModel de «Datos de cobro». Lee primero la copia local (lectura
// offline) y, si hay conexión, refresca desde el servidor. La gestión exige
// conexión (RN 5.6.7); el mensaje exacto sin conexión se expone en `aviso`.
export function useCuentasCobroViewModel() {
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinCopia, setSinCopia] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);
  const [cuentas, setCuentas] = useState<CuentaCobroLocal[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState<ResultadoMutacionCuentaCobro | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const operacionEnCursoRef = useRef(false);
  const conexionPreviaRef = useRef<EstadoConexion | null>(null);

  const leerLocal = useCallback(async () => {
    const [lista, estadoCopia] = await Promise.all([
      listarCuentasCobroLocal(),
      obtenerEstadoCopiaCuentasCobro(),
    ]);
    setCuentas(lista);
    setSinCopia(estadoCopia.tipo === 'sinCopia');
    return lista;
  }, []);

  // RF-06: local primero; si hay red, se descarga la lista autoritativa.
  const cargar = useCallback(async () => {
    setError(null);
    try {
      await leerLocal();
      if (!(await gestionDisponible())) {
        setSinConexion(true);
        return;
      }
      setSinConexion(false);
      const resultado = await listarCuentasCobroOnline();
      if (resultado.tipo === 'exito') {
        setCuentas(resultado.cuentas);
        setSinCopia(false);
        return;
      }
      if (resultado.tipo === 'sinConexion') {
        setSinConexion(true);
        return;
      }
      if (resultado.tipo === 'sesionNoDisponible') {
        setAviso('No pudimos confirmar tu sesión. Vuelve a iniciar la aplicación.');
        return;
      }
      setError('No pudimos actualizar tus cuentas. Se muestra la última copia guardada.');
    } catch {
      setError('No pudimos leer tus cuentas guardadas.');
    } finally {
      setCargando(false);
    }
  }, [leerLocal]);

  const reintentar = useCallback(async () => {
    setCargando(true);
    setAviso(null);
    await cargar();
  }, [cargar]);

  const cerrarContextoGuardado = useCallback(() => {
    setErrorGuardado(null);
    setAviso(null);
  }, []);

  const ejecutarMutacion = useCallback(
    async (
      operacion: () => Promise<ResultadoMutacionCuentaCobro>,
    ): Promise<boolean> => {
      if (operacionEnCursoRef.current) return false;
      operacionEnCursoRef.current = true;
      setGuardando(true);
      cerrarContextoGuardado();
      let resultado: ResultadoMutacionCuentaCobro;
      try {
        resultado = await operacion();
      } catch {
        resultado = 'error';
      } finally {
        setGuardando(false);
        operacionEnCursoRef.current = false;
      }
      if (
        resultado === 'exito' ||
        resultado === 'sinConfirmacion' ||
        resultado === 'copiaDesactualizada'
      ) {
        await leerLocal();
        if (resultado !== 'exito') {
          setAviso(mensajeResultadoCuenta(resultado));
        }
        return true;
      }
      setErrorGuardado(resultado);
      return false;
    },
    [cerrarContextoGuardado, leerLocal],
  );

  const crear = useCallback(
    async (datos: DatosCuentaCobro): Promise<boolean> => {
      const validacion = cuentaCobroFormularioSchema.safeParse(datos);
      if (!validacion.success) {
        setErrorGuardado('datosInvalidos');
        return false;
      }
      return ejecutarMutacion(() => crearCuentaCobroOnline(validacion.data));
    },
    [ejecutarMutacion],
  );

  const editar = useCallback(
    async (cuenta: CuentaCobroLocal, datos: DatosCuentaCobro): Promise<boolean> => {
      const validacion = cuentaCobroFormularioSchema.safeParse(datos);
      if (!validacion.success) {
        setErrorGuardado('datosInvalidos');
        return false;
      }
      const cambios: Partial<DatosCuentaCobro> = {};
      if (validacion.data.banco !== cuenta.banco) cambios.banco = validacion.data.banco;
      if (validacion.data.tipoCuenta !== cuenta.tipoCuenta) {
        cambios.tipoCuenta = validacion.data.tipoCuenta;
      }
      if (validacion.data.numeroCuenta !== cuenta.numeroCuenta) {
        cambios.numeroCuenta = validacion.data.numeroCuenta;
      }
      if (validacion.data.titular !== cuenta.titular) cambios.titular = validacion.data.titular;
      if (Object.keys(cambios).length === 0) {
        setAviso('No hay cambios para guardar.');
        return true;
      }
      return ejecutarMutacion(() => editarCuentaCobroOnline(cuenta.id, cambios));
    },
    [ejecutarMutacion],
  );

  const eliminar = useCallback(
    async (cuenta: CuentaCobroLocal): Promise<boolean> => {
      return ejecutarMutacion(() => eliminarCuentaCobroOnline(cuenta.id));
    },
    [ejecutarMutacion],
  );

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  // Recarga al recuperar conexión (transición desconectado → conectado).
  useEffect(
    () =>
      observarConexion((estadoConexion) => {
        const conectado = estadoConexion !== 'desconectado';
        setSinConexion(!conectado);
        if (conexionPreviaRef.current === 'desconectado' && conectado) {
          void cargar();
        }
        conexionPreviaRef.current = estadoConexion;
      }),
    [cargar],
  );

  return {
    cargando,
    error,
    sinCopia,
    sinConexion,
    cuentas,
    contador: `${cuentas.length} de 5`,
    guardando,
    errorGuardado,
    aviso,
    cargar,
    crear,
    editar,
    eliminar,
    reintentar,
  };
}
