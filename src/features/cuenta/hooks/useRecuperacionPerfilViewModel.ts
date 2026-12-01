import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import {
  type RecuperacionPerfilForm,
  recuperacionPerfilSchema,
} from '@/features/cuenta/schemas/recuperacionPerfil.schema';
import {
  prepararRecuperacionPerfil,
  recuperarPerfilSesion,
} from '@/services/perfil-sesion.service';

export type AvisoRecuperacionPerfil =
  | 'credencialesIncorrectas'
  | 'sinConexion'
  | 'errorGuardado'
  | 'errorRecuperable'
  | 'espera';

export type EstadoRecuperacionPerfilUi =
  | { tipo: 'comprobando' }
  | {
      tipo: 'formulario';
      aviso?: AvisoRecuperacionPerfil;
      segundosRestantes?: number;
      esperaHasta?: number;
    }
  | { tipo: 'recuperando' }
  | { tipo: 'noElegible' }
  | { tipo: 'renovacionFallida' };

type UseRecuperacionPerfilParams = { onExito: () => void; onPerfilValido?: () => void };

export function useRecuperacionPerfilViewModel({
  onExito,
  onPerfilValido = onExito,
}: UseRecuperacionPerfilParams) {
  const [estado, setEstado] = useState<EstadoRecuperacionPerfilUi>({ tipo: 'comprobando' });
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const montadoRef = useRef(true);
  const procesandoRef = useRef(false);
  const onExitoRef = useRef(onExito);
  const onPerfilValidoRef = useRef(onPerfilValido);
  const form = useForm<RecuperacionPerfilForm>({ defaultValues: { contrasena: '' } });

  useEffect(() => {
    onExitoRef.current = onExito;
    onPerfilValidoRef.current = onPerfilValido;
  }, [onExito, onPerfilValido]);

  const comprobarSesion = useCallback(async () => {
    if (procesandoRef.current) return;
    procesandoRef.current = true;
    setEstado({ tipo: 'comprobando' });
    try {
      const resultado = await prepararRecuperacionPerfil();
      if (!montadoRef.current) return;
      if (resultado.tipo === 'perfilValido') {
        onPerfilValidoRef.current();
      } else if (resultado.tipo === 'lista') {
        setEstado({ tipo: 'formulario' });
      } else if (resultado.tipo === 'noElegible') {
        setEstado({ tipo: 'noElegible' });
      } else {
        setEstado({ tipo: 'renovacionFallida' });
      }
    } catch {
      if (montadoRef.current) setEstado({ tipo: 'renovacionFallida' });
    } finally {
      procesandoRef.current = false;
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    const inicio = setTimeout(() => void comprobarSesion(), 0);
    return () => {
      clearTimeout(inicio);
      montadoRef.current = false;
    };
  }, [comprobarSesion]);

  const procesarEnvio = useCallback(async (valores: RecuperacionPerfilForm) => {
    form.clearErrors();
    const validacion = recuperacionPerfilSchema.safeParse(valores);
    if (!validacion.success) {
      form.setError('contrasena', {
        message: validacion.error.issues[0]?.message ?? 'Ingresa tu contraseña.',
        type: 'validacion',
      });
      return;
    }
    setEstado({ tipo: 'recuperando' });
    try {
      const resultado = await recuperarPerfilSesion(validacion.data.contrasena);

      switch (resultado.tipo) {
        case 'exito':
          onExito();
          return;
        case 'perfilValido':
          onPerfilValido();
          return;
        case 'noElegible':
          setEstado({ tipo: 'noElegible' });
          return;
        case 'credencialesIncorrectas':
          setEstado({ tipo: 'formulario', aviso: 'credencialesIncorrectas' });
          return;
        case 'espera': {
          const segundos = resultado.reintentarEnSegundos;
          const esperaHasta = segundos === undefined ? undefined : Date.now() + segundos * 1000;
          setEstado({
            tipo: 'formulario',
            aviso: 'espera',
            segundosRestantes: segundos,
            esperaHasta,
          });
          return;
        }
        case 'sinConexion':
          setEstado({ tipo: 'formulario', aviso: 'sinConexion' });
          return;
        case 'errorGuardado':
          setEstado({ tipo: 'formulario', aviso: 'errorGuardado' });
          return;
        case 'renovacionFallida':
          setEstado({ tipo: 'renovacionFallida' });
          return;
        default:
          setEstado({ tipo: 'formulario', aviso: 'errorRecuperable' });
      }
    } catch {
      setEstado({ tipo: 'formulario', aviso: 'errorRecuperable' });
    } finally {
      // Enmienda A3/RF-04: la contraseña se elimina del estado del formulario tras cada solicitud.
      form.resetField('contrasena', { defaultValue: '' });
      setMostrarContrasena(false);
    }
  }, [form, onExito, onPerfilValido]);
  const enviar = form.handleSubmit(procesarEnvio);

  const esperaHastaEstado = estado.tipo === 'formulario' ? estado.esperaHasta : undefined;

  useEffect(() => {
    if (esperaHastaEstado === undefined) return;
    const intervalo = setInterval(() => {
      const segundosRestantes = Math.max(0, Math.ceil((esperaHastaEstado - Date.now()) / 1000));
      if (segundosRestantes === 0) {
        clearInterval(intervalo);
        setEstado({ tipo: 'formulario', aviso: 'espera', segundosRestantes: 0 });
        return;
      }
      setEstado({
        tipo: 'formulario',
        aviso: 'espera',
        segundosRestantes,
        esperaHasta: esperaHastaEstado,
      });
    }, 1000);
    return () => clearInterval(intervalo);
  }, [esperaHastaEstado]);

  const esperaActiva =
    estado.tipo === 'formulario' &&
    estado.aviso === 'espera' &&
    (estado.segundosRestantes === undefined || estado.segundosRestantes > 0);

  return {
    ...form,
    alternarContrasena: () => setMostrarContrasena((visible) => !visible),
    comprobarSesion,
    enviar,
    estado,
    mostrarContrasena,
    envioBloqueado: estado.tipo !== 'formulario' || esperaActiva,
  };
}
