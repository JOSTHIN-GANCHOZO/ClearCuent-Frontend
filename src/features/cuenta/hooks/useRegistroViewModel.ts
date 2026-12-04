import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AppState } from 'react-native';

import type {
  CodigoVerificacionForm,
  CorreoVerificacionForm,
  DatosRegistroForm,
  RegistroForm,
} from '@/features/cuenta/schemas/registro.schema';
import {
  codigoVerificacionSchema,
  correoVerificacionSchema,
  datosRegistroSchema,
} from '@/features/cuenta/schemas/registro.schema';
import type {
  CampoRegistroInvalido,
  ResultadoConfirmacionVerificacion,
  ResultadoRegistro,
  ResultadoSolicitudVerificacion,
} from '@/services/auth.service';

export type PasoRegistro = 'correo' | 'codigo' | 'datos';

export type AccionRegistro = 'solicitar' | 'confirmar' | 'reenviar' | 'registrar';

export type EstadoRegistroUi =
  | 'inicial'
  | 'procesando'
  | 'codigoEnviado'
  | 'codigoReenviado'
  | 'correoYaRegistrado'
  | 'servicioNoDisponible'
  | 'codigoInvalidoOVencido'
  | 'correoVerificado'
  | 'comprobanteVencido'
  | 'tokenExpoEnUso'
  | 'dispositivoEnUso'
  | 'datosInvalidos'
  | 'sinConexion'
  | 'limiteSolicitudes'
  | 'bloqueado'
  | 'errorTecnico'
  | 'exito';

type UseRegistroViewModelParams = {
  onSolicitarCodigo: (correo: string) => Promise<ResultadoSolicitudVerificacion>;
  onConfirmarCodigo: (
    correo: string,
    codigo: string,
  ) => Promise<ResultadoConfirmacionVerificacion>;
  onRegistrar: (datos: RegistroForm) => Promise<ResultadoRegistro>;
  onExito: () => void;
};

const DATOS_INICIALES: DatosRegistroForm = {
  nombre: '',
  negocio: '',
  contrasena: '',
  confirmarContrasena: '',
  aceptaPolitica: false,
  aceptaTerminos: false,
  declaraMayoriaEdad: false,
};

const MENSAJES_CAMPO_SERVIDOR: Record<CampoRegistroInvalido, string> = {
  nombre: 'Revisa tu nombre.',
  negocio: 'Revisa el nombre de tu negocio.',
  contrasena: 'La contraseña no cumple todos los requisitos indicados.',
  confirmarContrasena: 'Las contraseñas no coinciden.',
  aceptaPolitica: 'Debes aceptar la política de privacidad.',
  aceptaTerminos: 'Debes aceptar los términos de uso.',
  declaraMayoriaEdad: 'Debes declarar que eres mayor de edad.',
};

// AM-48/RF-01 CA6: el reenvío solo se habilita después de la espera mínima aprobada.
const ESPERA_REENVIO_MILISEGUNDOS = 60 * 1000;

// H-14: guarda síncrona contra el doble toque en «Crear cuenta». Se liga al objeto estable
// que devuelve useForm, sin mutarlo ni retenerlo: el WeakSet no impide su recolección.
const registrosEnCurso = new WeakSet<object>();

export function useRegistroViewModel({
  onSolicitarCodigo,
  onConfirmarCodigo,
  onRegistrar,
  onExito,
}: UseRegistroViewModelParams) {
  const [paso, setPaso] = useState<PasoRegistro>('correo');
  const [estado, setEstado] = useState<EstadoRegistroUi>('inicial');
  const [accionEnCurso, setAccionEnCurso] = useState<AccionRegistro | null>(null);
  const [correoVerificado, setCorreoVerificado] = useState<string | null>(null);
  const [avisoSeguridad, setAvisoSeguridad] = useState<string>();
  const [detalleDatosInvalidos, setDetalleDatosInvalidos] = useState<string>();
  const [reintentarEnSegundos, setReintentarEnSegundos] = useState<number>();
  const [esperaHasta, setEsperaHasta] = useState<number>();
  const [reenviarDisponibleEn, setReenviarDisponibleEn] = useState<number>();
  const [segundosParaReenviar, setSegundosParaReenviar] = useState<number>();
  // AM-48: el comprobante vive solo en memoria y nunca se muestra ni se persiste.
  const [comprobanteVerificacion, setComprobanteVerificacion] = useState<string | null>(null);
  // RF-01 (propuesta UI aprobada): cada contrasena tiene su propio ojo independiente.
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [mostrarConfirmarContrasena, setMostrarConfirmarContrasena] = useState(false);

  const formCorreo = useForm<CorreoVerificacionForm>({
    defaultValues: { correo: '' },
    mode: 'onSubmit',
  });
  const formCodigo = useForm<CodigoVerificacionForm>({
    defaultValues: { codigo: '' },
    mode: 'onSubmit',
  });
  const formDatos = useForm<DatosRegistroForm>({
    defaultValues: DATOS_INICIALES,
    // RF-01 CA1/CA3: los datos muestran feedback mientras se escriben.
    mode: 'onChange',
    reValidateMode: 'onChange',
  });

  const aplicarEspera = useCallback((segundos?: number) => {
    setEsperaHasta(
      segundos === undefined ? undefined : Date.now() + Math.max(0, segundos) * 1000,
    );
    setReintentarEnSegundos(segundos);
  }, []);

  const programarReenvio = useCallback(() => {
    setReenviarDisponibleEn(Date.now() + ESPERA_REENVIO_MILISEGUNDOS);
    setSegundosParaReenviar(Math.ceil(ESPERA_REENVIO_MILISEGUNDOS / 1000));
  }, []);

  useEffect(() => {
    if (
      (estado !== 'bloqueado' && estado !== 'limiteSolicitudes') ||
      esperaHasta === undefined
    ) {
      return;
    }

    const actualizarEspera = () => {
      const restantes = Math.max(0, Math.ceil((esperaHasta - Date.now()) / 1000));
      setReintentarEnSegundos(restantes);
      if (restantes === 0) {
        setEsperaHasta(undefined);
        setReintentarEnSegundos(undefined);
        setEstado('inicial');
      }
    };

    actualizarEspera();
    const intervalo = setInterval(actualizarEspera, 1000);
    const suscripcion = AppState.addEventListener('change', (siguienteEstado) => {
      if (siguienteEstado === 'active') actualizarEspera();
    });
    return () => {
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [esperaHasta, estado]);

  useEffect(() => {
    if (reenviarDisponibleEn === undefined) return;

    const actualizarReenvio = () => {
      const restantes = Math.max(0, Math.ceil((reenviarDisponibleEn - Date.now()) / 1000));
      setSegundosParaReenviar(restantes > 0 ? restantes : undefined);
      if (restantes === 0) setReenviarDisponibleEn(undefined);
    };

    const intervalo = setInterval(actualizarReenvio, 1000);
    const suscripcion = AppState.addEventListener('change', (siguienteEstado) => {
      if (siguienteEstado === 'active') actualizarReenvio();
    });
    return () => {
      clearInterval(intervalo);
      suscripcion.remove();
    };
  }, [reenviarDisponibleEn]);

  const reiniciarDesdeCorreo = useCallback(
    (mensaje?: string) => {
      setComprobanteVerificacion(null);
      setCorreoVerificado(null);
      setPaso('correo');
      setEstado('inicial');
      setAccionEnCurso(null);
      setAvisoSeguridad(mensaje);
      setDetalleDatosInvalidos(undefined);
      setReenviarDisponibleEn(undefined);
      setSegundosParaReenviar(undefined);
      setEsperaHasta(undefined);
      setReintentarEnSegundos(undefined);
      formCodigo.reset({ codigo: '' });
      formDatos.reset(DATOS_INICIALES);
    },
    [formCodigo, formDatos],
  );

  const usarOtroCorreo = useCallback(
    () => reiniciarDesdeCorreo(undefined),
    [reiniciarDesdeCorreo],
  );

  useEffect(() => {
    const suscripcion = AppState.addEventListener('change', (siguienteEstado) => {
      if (siguienteEstado !== 'background') return;
      if (paso === 'codigo') {
        formCodigo.reset({ codigo: '' });
        setEstado('inicial');
        setAccionEnCurso(null);
        setAvisoSeguridad('Por seguridad, ingresa el código nuevamente.');
        return;
      }
      if (paso === 'datos') {
        reiniciarDesdeCorreo('Por seguridad, verifica tu correo de nuevo.');
      }
    });
    return () => suscripcion.remove();
  }, [formCodigo, paso, reiniciarDesdeCorreo]);

  const enviarCorreo = formCorreo.handleSubmit(async (valores) => {
    formCorreo.clearErrors();
    setAvisoSeguridad(undefined);
    setDetalleDatosInvalidos(undefined);
    const validacion = correoVerificacionSchema.safeParse(valores);

    if (!validacion.success) {
      for (const problema of validacion.error.issues) {
        if (problema.path[0] === 'correo') {
          formCorreo.setError('correo', { message: problema.message, type: 'validacion' });
        }
      }
      return;
    }

    setEstado('procesando');
    setAccionEnCurso('solicitar');
    setEsperaHasta(undefined);
    setReintentarEnSegundos(undefined);
    try {
      const resultado = await onSolicitarCodigo(validacion.data.correo);
      if (resultado.tipo === 'exito') {
        setCorreoVerificado(validacion.data.correo);
        formCodigo.reset({ codigo: '' });
        setPaso('codigo');
        setEstado('codigoEnviado');
        programarReenvio();
        return;
      }
      if (resultado.tipo === 'datosInvalidos') {
        formCorreo.setError('correo', {
          message: 'Ingresa un correo electrónico válido.',
          type: 'servidor',
        });
        setEstado('datosInvalidos');
        return;
      }
      if (resultado.tipo === 'limiteSolicitudes') {
        aplicarEspera(resultado.reintentarEnSegundos);
      }
      setEstado(resultado.tipo);
    } catch {
      setEstado('errorTecnico');
    } finally {
      setAccionEnCurso(null);
    }
  });

  const verificarCodigo = formCodigo.handleSubmit(async (valores) => {
    formCodigo.clearErrors();
    setAvisoSeguridad(undefined);
    const validacion = codigoVerificacionSchema.safeParse(valores);

    if (!validacion.success) {
      formCodigo.setError('codigo', { message: 'Ingresa los 6 dígitos.', type: 'validacion' });
      return;
    }
    if (!correoVerificado) {
      reiniciarDesdeCorreo('Por seguridad, vuelve a solicitar el código.');
      return;
    }

    setEstado('procesando');
    setAccionEnCurso('confirmar');
    try {
      const resultado = await onConfirmarCodigo(correoVerificado, validacion.data.codigo);
      if (resultado.tipo === 'exito') {
        formCodigo.reset({ codigo: '' });
        setComprobanteVerificacion(resultado.comprobanteVerificacion);
        formDatos.reset(DATOS_INICIALES);
        setPaso('datos');
        setEstado('correoVerificado');
        setReenviarDisponibleEn(undefined);
        setSegundosParaReenviar(undefined);
        return;
      }
      if (resultado.tipo === 'codigoInvalidoOVencido') {
        formCodigo.reset({ codigo: '' });
        formCodigo.setError('codigo', {
          message: 'El código no es válido o venció. Solicita uno nuevo.',
          type: 'servidor',
        });
        setEstado('codigoInvalidoOVencido');
        return;
      }
      if (resultado.tipo === 'datosInvalidos') {
        formCodigo.setError('codigo', {
          message: 'Ingresa los 6 dígitos.',
          type: 'servidor',
        });
        setEstado('datosInvalidos');
        return;
      }
      if (resultado.tipo === 'limiteSolicitudes') {
        aplicarEspera(resultado.reintentarEnSegundos);
      }
      setEstado(resultado.tipo);
    } catch {
      setEstado('errorTecnico');
    } finally {
      setAccionEnCurso(null);
    }
  });

  const reenviarCodigo = useCallback(async () => {
    if (!correoVerificado || estado === 'procesando' || reenviarDisponibleEn !== undefined) {
      return;
    }

    formCodigo.clearErrors();
    setAvisoSeguridad(undefined);
    setEstado('procesando');
    setAccionEnCurso('reenviar');
    try {
      const resultado = await onSolicitarCodigo(correoVerificado);
      if (resultado.tipo === 'exito') {
        formCodigo.reset({ codigo: '' });
        setEstado('codigoReenviado');
        programarReenvio();
        return;
      }
      if (resultado.tipo === 'limiteSolicitudes') {
        aplicarEspera(resultado.reintentarEnSegundos);
      }
      setEstado(resultado.tipo);
    } catch {
      setEstado('errorTecnico');
    } finally {
      setAccionEnCurso(null);
    }
  }, [
    aplicarEspera,
    correoVerificado,
    estado,
    formCodigo,
    onSolicitarCodigo,
    programarReenvio,
    reenviarDisponibleEn,
  ]);

  const manejarCrearCuenta = useCallback(async (valores: DatosRegistroForm) => {
    if (registrosEnCurso.has(formDatos)) return;
    registrosEnCurso.add(formDatos);
    formDatos.clearErrors();
    setAvisoSeguridad(undefined);
    setDetalleDatosInvalidos(undefined);
    const validacion = datosRegistroSchema.safeParse(valores);

    if (!validacion.success) {
      for (const problema of validacion.error.issues) {
        const campo = problema.path[0];
        if (typeof campo === 'string' && campo in DATOS_INICIALES) {
          formDatos.setError(campo as keyof DatosRegistroForm, {
            message: problema.message,
            type: 'validacion',
          });
        }
      }
      registrosEnCurso.delete(formDatos);
      return;
    }
    if (!correoVerificado || !comprobanteVerificacion) {
      reiniciarDesdeCorreo('Por seguridad, verifica tu correo de nuevo.');
      registrosEnCurso.delete(formDatos);
      return;
    }

    setEstado('procesando');
    setAccionEnCurso('registrar');
    try {
      const resultado = await onRegistrar({
        ...validacion.data,
        correo: correoVerificado,
        comprobanteVerificacion,
      });
      if (resultado.tipo === 'exito') {
        setComprobanteVerificacion(null);
        setEstado('exito');
        onExito();
        return;
      }
      if (
        resultado.tipo === 'comprobanteVencido' ||
        (resultado.tipo === 'datosInvalidos' && resultado.motivoSistema === 'comprobante')
      ) {
        reiniciarDesdeCorreo();
        setEstado('comprobanteVencido');
        return;
      }
      if (resultado.tipo === 'datosInvalidos') {
        for (const campo of resultado.campos ?? []) {
          formDatos.setError(campo, {
            message: MENSAJES_CAMPO_SERVIDOR[campo],
            type: 'servidor',
          });
        }
        setDetalleDatosInvalidos(
          resultado.motivoSistema === 'dispositivo'
            ? 'No pudimos validar este dispositivo. Reinicia la aplicación e inténtalo de nuevo.'
            : resultado.motivoSistema === 'zonaHoraria'
              ? 'No pudimos validar la zona horaria de la cuenta.'
              : resultado.campos?.length
                ? 'Corrige los campos marcados e inténtalo nuevamente.'
                : undefined,
        );
      }
      if (resultado.tipo === 'bloqueado' || resultado.tipo === 'limiteSolicitudes') {
        aplicarEspera(resultado.reintentarEnSegundos);
      }
      setEstado(resultado.tipo);
    } catch {
      setEstado('errorTecnico');
    } finally {
      registrosEnCurso.delete(formDatos);
      setAccionEnCurso(null);
    }
  }, [
    aplicarEspera,
    comprobanteVerificacion,
    correoVerificado,
    formDatos,
    onExito,
    onRegistrar,
    reiniciarDesdeCorreo,
  ]);

  const crearCuenta = formDatos.handleSubmit(manejarCrearCuenta);

  return {
    paso,
    correoVerificado,
    estado,
    accionEnCurso,
    avisoSeguridad,
    detalleDatosInvalidos,
    reintentarEnSegundos,
    segundosParaReenviar,
    puedeReenviar: reenviarDisponibleEn === undefined,
    mostrarContrasena,
    mostrarConfirmarContrasena,
    formCorreo,
    formCodigo,
    formDatos,
    enviarCorreo,
    verificarCodigo,
    crearCuenta,
    reenviarCodigo,
    usarOtroCorreo,
    alternarContrasena: useCallback(() => setMostrarContrasena((visible) => !visible), []),
    alternarConfirmarContrasena: useCallback(
      () => setMostrarConfirmarContrasena((visible) => !visible),
      [],
    ),
  };
}
