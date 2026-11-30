import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AppState } from 'react-native';

import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { registroSchema } from '@/features/cuenta/schemas/registro.schema';
import type { CampoRegistroInvalido, ResultadoRegistro } from '@/services/auth.service';

export type EstadoRegistroUi =
  | 'inicial'
  | 'procesando'
  | 'correoYaRegistrado'
  | 'tokenExpoEnUso'
  | 'dispositivoEnUso'
  | 'datosInvalidos'
  | 'sinConexion'
  | 'limiteSolicitudes'
  | 'bloqueado'
  | 'errorTecnico'
  | 'exito';

type UseRegistroViewModelParams = {
  onRegistrar: (datos: RegistroForm) => Promise<ResultadoRegistro>;
  onExito: () => void;
};

const MENSAJES_CAMPO_SERVIDOR: Record<CampoRegistroInvalido, string> = {
  nombre: 'Revisa tu nombre.',
  negocio: 'Revisa el nombre de tu negocio.',
  correo: 'Ingresa un correo electrónico válido.',
  contrasena: 'La contraseña no cumple todos los requisitos indicados.',
  confirmarContrasena: 'Las contraseñas no coinciden.',
  aceptaPolitica: 'Debes aceptar la política de privacidad.',
  aceptaTerminos: 'Debes aceptar los términos de uso.',
  declaraMayoriaEdad: 'Debes declarar que eres mayor de edad.',
};

export function useRegistroViewModel({ onRegistrar, onExito }: UseRegistroViewModelParams) {
  const [estado, setEstado] = useState<EstadoRegistroUi>('inicial');
  const [reintentarEnSegundos, setReintentarEnSegundos] = useState<number>();
  const [esperaHasta, setEsperaHasta] = useState<number>();
  const [detalleDatosInvalidos, setDetalleDatosInvalidos] = useState<string>();
  // RF-01 (propuesta UI aprobada): cada contrasena tiene su propio ojo independiente.
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [mostrarConfirmarContrasena, setMostrarConfirmarContrasena] = useState(false);
  const form = useForm<RegistroForm>({
    defaultValues: {
      nombre: '',
      negocio: '',
      correo: '',
      contrasena: '',
      confirmarContrasena: '',
      aceptaPolitica: false,
      aceptaTerminos: false,
      declaraMayoriaEdad: false,
    },
    mode: 'onSubmit',
  });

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

  const procesarEnvio = useCallback(
    async (valores: RegistroForm) => {
      form.clearErrors();
      setDetalleDatosInvalidos(undefined);
      const validacion = registroSchema.safeParse(valores);

      if (!validacion.success) {
        for (const problema of validacion.error.issues) {
          const campo = problema.path[0];
          if (typeof campo === 'string' && campo in valores) {
            form.setError(campo as keyof RegistroForm, {
              message: problema.message,
              type: 'validacion',
            });
          }
        }
        return;
      }

      setEstado('procesando');
      setEsperaHasta(undefined);
      try {
        const resultado = await onRegistrar(validacion.data);
        if (resultado.tipo === 'exito') {
          setEstado('exito');
          onExito();
          return;
        }
        if (resultado.tipo === 'datosInvalidos') {
          for (const campo of resultado.campos ?? []) {
            form.setError(campo, {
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
          const segundos = resultado.reintentarEnSegundos;
          setEsperaHasta(
            segundos === undefined ? undefined : Date.now() + Math.max(0, segundos) * 1000,
          );
          setReintentarEnSegundos(segundos);
        } else {
          setEsperaHasta(undefined);
          setReintentarEnSegundos(undefined);
        }
        setEstado(resultado.tipo);
      } catch {
        setEsperaHasta(undefined);
        setReintentarEnSegundos(undefined);
        setDetalleDatosInvalidos(undefined);
        setEstado('errorTecnico');
      }
    },
    [form, onExito, onRegistrar],
  );
  const enviar = form.handleSubmit(procesarEnvio);

  return {
    ...form,
    enviar,
    estado,
    detalleDatosInvalidos,
    reintentarEnSegundos,
    mostrarContrasena,
    mostrarConfirmarContrasena,
    alternarContrasena: useCallback(() => setMostrarContrasena((visible) => !visible), []),
    alternarConfirmarContrasena: useCallback(
      () => setMostrarConfirmarContrasena((visible) => !visible),
      [],
    ),
  };
}
