import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useFlujoRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import {
  type CodigoRecuperacionForm,
  codigoRecuperacionSchema,
  type RestablecimientoContrasenaForm,
  restablecimientoContrasenaSchema,
  type SolicitudRecuperacionForm,
  solicitudRecuperacionSchema,
} from '@/features/cuenta/schemas/recuperacionContrasena.schema';
import { useRecuperacionAutenticacionViewModel } from '@/features/cuenta/hooks/useRecuperacionAutenticacionViewModel';

export type EstadoRecuperacionUi =
  | 'inicial'
  | 'procesando'
  | 'exito'
  | 'sinConexion'
  | 'limiteSolicitudes'
  | 'codigoInvalidoOVencido'
  | 'comprobanteInvalidoOVencido'
  | 'datosInvalidos'
  | 'errorTecnico';

function useEspera() {
  const [hasta, setHasta] = useState<number>();
  const [segundos, setSegundos] = useState<number>();
  useEffect(() => {
    if (hasta === undefined) return;
    const actualizar = () => {
      const restantes = Math.max(0, Math.ceil((hasta - Date.now()) / 1000));
      setSegundos(restantes || undefined);
      if (!restantes) setHasta(undefined);
    };
    actualizar();
    const intervalo = setInterval(actualizar, 1000);
    return () => clearInterval(intervalo);
  }, [hasta]);
  const programar = useCallback((valor?: number) => {
    setHasta(valor === undefined ? undefined : Date.now() + Math.max(0, valor) * 1000);
    setSegundos(valor);
  }, []);
  return { bloqueada: hasta !== undefined, programar, segundos };
}

export function useCorreoRecuperacionViewModel(onConfirmarCodigo: () => void) {
  const { guardarCorreo } = useFlujoRecuperacionContrasena();
  const { solicitar } = useRecuperacionAutenticacionViewModel();
  const form = useForm<SolicitudRecuperacionForm>({ defaultValues: { correo: '' }, mode: 'onChange' });
  const [estado, setEstado] = useState<EstadoRecuperacionUi>('inicial');
  const espera = useEspera();

  const actualizarCorreo = useCallback(
    (correo: string) => {
      form.setValue('correo', correo, { shouldDirty: true });
      const resultado = solicitudRecuperacionSchema.safeParse({ correo });
      if (resultado.success) form.clearErrors('correo');
      else form.setError('correo', { message: resultado.error.issues[0]?.message });
    },
    [form],
  );
  const enviar = form.handleSubmit(async (datos) => {
    const validacion = solicitudRecuperacionSchema.safeParse(datos);
    if (!validacion.success || espera.bloqueada) return;
    setEstado('procesando');
    const resultado = await solicitar(validacion.data.correo);
    if (resultado.tipo === 'exito') {
      guardarCorreo(validacion.data.correo);
      setEstado('exito');
      onConfirmarCodigo();
      return;
    }
    if (resultado.tipo === 'limiteSolicitudes') espera.programar(resultado.reintentarEnSegundos);
    setEstado(resultado.tipo);
  });
  return { actualizarCorreo, enviar, espera: espera.segundos, estado, form };
}

export function useCodigoRecuperacionViewModel(onNuevaContrasena: () => void) {
  const flujo = useFlujoRecuperacionContrasena();
  const { confirmar, solicitar } = useRecuperacionAutenticacionViewModel();
  const form = useForm<CodigoRecuperacionForm>({ defaultValues: { codigo: '' }, mode: 'onChange' });
  const [estado, setEstado] = useState<EstadoRecuperacionUi>('inicial');
  const reenviarHasta = useRef(0);
  const [segundosReenvio, setSegundosReenvio] = useState(60);
  const espera = useEspera();

  useEffect(() => {
    reenviarHasta.current = Date.now() + 60_000;
    const actualizar = () =>
      setSegundosReenvio(Math.max(0, Math.ceil((reenviarHasta.current - Date.now()) / 1000)));
    actualizar();
    const intervalo = setInterval(actualizar, 1000);
    return () => clearInterval(intervalo);
  }, []);

  const enviar = form.handleSubmit(async (datos) => {
    if (!flujo.correo || espera.bloqueada) return;
    const validacion = codigoRecuperacionSchema.safeParse(datos);
    if (!validacion.success) {
      form.setError('codigo', {
        message: validacion.error.issues[0]?.message ?? 'Ingresa los 6 dígitos.',
      });
      return;
    }
    setEstado('procesando');
    const resultado = await confirmar(flujo.correo, validacion.data.codigo);
    if (resultado.tipo === 'exito') {
      if (!flujo.guardarComprobante(resultado.comprobanteRecuperacion, resultado.expiraEn)) {
        setEstado('comprobanteInvalidoOVencido');
        return;
      }
      form.reset();
      onNuevaContrasena();
      return;
    }
    if (resultado.tipo === 'codigoInvalidoOVencido') {
      form.setError('codigo', { message: 'El código es inválido o venció. Solicita uno nuevo.' });
    }
    if (resultado.tipo === 'limiteSolicitudes') espera.programar(resultado.reintentarEnSegundos);
    setEstado(resultado.tipo);
  });

  const reenviar = useCallback(async () => {
    if (!flujo.correo || segundosReenvio > 0 || espera.bloqueada) return;
    setEstado('procesando');
    const resultado = await solicitar(flujo.correo);
    if (resultado.tipo === 'exito') {
      form.reset();
      reenviarHasta.current = Date.now() + 60_000;
      setSegundosReenvio(60);
      setEstado('exito');
      return;
    }
    if (resultado.tipo === 'limiteSolicitudes') espera.programar(resultado.reintentarEnSegundos);
    setEstado(resultado.tipo);
  }, [espera, flujo.correo, form, segundosReenvio, solicitar]);

  return { enviar, espera: espera.segundos, estado, form, reenviar, segundosReenvio };
}

export function useNuevaContrasenaViewModel(onExito: () => void) {
  const flujo = useFlujoRecuperacionContrasena();
  const { restablecer } = useRecuperacionAutenticacionViewModel();
  const form = useForm<RestablecimientoContrasenaForm>({
    defaultValues: { nuevaContrasena: '', confirmarContrasena: '' },
    mode: 'onChange',
  });
  const nuevaContrasena = useWatch({ control: form.control, name: 'nuevaContrasena' });
  const confirmarContrasena = useWatch({ control: form.control, name: 'confirmarContrasena' });
  // RF-03 CA2: la coincidencia se avisa al escribir, igual que en el registro.
  useEffect(() => {
    if (confirmarContrasena.length === 0) {
      form.clearErrors('confirmarContrasena');
      return;
    }
    if (confirmarContrasena !== nuevaContrasena) {
      form.setError('confirmarContrasena', { message: 'Las contraseñas no coinciden.' });
      return;
    }
    form.clearErrors('confirmarContrasena');
  }, [confirmarContrasena, form, nuevaContrasena]);
  const [estado, setEstado] = useState<EstadoRecuperacionUi>('inicial');
  const espera = useEspera();
  const enviar = form.handleSubmit(async (datos) => {
    const comprobante = flujo.comprobante;
    if (!comprobante || espera.bloqueada) return;
    const validacion = restablecimientoContrasenaSchema.safeParse(datos);
    if (!validacion.success) {
      for (const error of validacion.error.issues) {
        const campo = error.path[0];
        if (campo === 'nuevaContrasena' || campo === 'confirmarContrasena') {
          form.setError(campo, { message: error.message });
        }
      }
      return;
    }
    setEstado('procesando');
    const resultado = await restablecer(
      comprobante.valor,
      validacion.data.nuevaContrasena,
      validacion.data.confirmarContrasena,
    );
    if (resultado.tipo === 'exito') {
      form.reset();
      // RF-03 CA2: la ruta permite la salida y limpia el comprobante antes de navegar.
      onExito();
      return;
    }
    if (resultado.tipo === 'comprobanteInvalidoOVencido') flujo.limpiarComprobante();
    if (resultado.tipo === 'limiteSolicitudes') espera.programar(resultado.reintentarEnSegundos);
    setEstado(resultado.tipo);
  });
  return { enviar, espera: espera.segundos, estado, form };
}
