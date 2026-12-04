import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { afterAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { AppState, type AppStateStatus } from 'react-native';

import { CuentaCreadaScreen } from '@/features/cuenta/components/CuentaCreadaScreen';
import { RegistroScreen } from '@/features/cuenta/components/RegistroScreen';
import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { registroSchema } from '@/features/cuenta/schemas/registro.schema';
import type {
  ResultadoConfirmacionVerificacion,
  ResultadoRegistro,
  ResultadoSolicitudVerificacion,
} from '@/services/auth.service';

const NOMBRE = 'Comerciante sintetico';
const NEGOCIO = 'Negocio sintetico';
const CORREO = 'Comerciante@Example.Test';
const CORREO_NORMALIZADO = 'comerciante@example.test';
const CONTRASENA = 'Clave-Sintetica-1';
const CODIGO = '123456';
const COMPROBANTE = 'c'.repeat(43);

const DATOS_VALIDOS: RegistroForm = {
  nombre: NOMBRE,
  negocio: NEGOCIO,
  correo: CORREO_NORMALIZADO,
  contrasena: CONTRASENA,
  confirmarContrasena: CONTRASENA,
  aceptaPolitica: true,
  aceptaTerminos: true,
  declaraMayoriaEdad: true,
  comprobanteVerificacion: COMPROBANTE,
};

const REGLAS = [
  'Al menos 10 caracteres',
  'Una letra mayúscula',
  'Una letra minúscula',
  'Un número',
  'Un símbolo',
] as const;

const MENSAJES_REQUISITOS = [
  'La contraseña debe tener al menos 10 caracteres',
  'La contraseña debe incluir una mayúscula',
  'La contraseña debe incluir una minúscula',
  'La contraseña debe incluir un número',
  'La contraseña debe incluir un símbolo',
] as const;

const CASILLAS = [
  'Acepto la política de privacidad',
  'Acepto los términos de uso',
  'Declaro que soy mayor de edad',
] as const;

const CAMPOS_PASO_DATOS = [
  'Nombre y apellido',
  'Nombre del negocio',
  'Contraseña',
  'Confirmar contraseña',
] as const;

type Vista = Awaited<ReturnType<typeof render>>;

type OpcionesMontaje = {
  solicitar?: (correo: string) => Promise<ResultadoSolicitudVerificacion>;
  confirmar?: (correo: string, codigo: string) => Promise<ResultadoConfirmacionVerificacion>;
  registrar?: (datos: RegistroForm) => Promise<ResultadoRegistro>;
};

async function montar({ solicitar, confirmar, registrar }: OpcionesMontaje = {}) {
  const onSolicitarCodigo = jest.fn(
    solicitar ?? (async (): Promise<ResultadoSolicitudVerificacion> => ({ tipo: 'exito' })),
  );
  const onConfirmarCodigo = jest.fn(
    confirmar ??
      (async (): Promise<ResultadoConfirmacionVerificacion> => ({
        tipo: 'exito',
        comprobanteVerificacion: COMPROBANTE,
      })),
  );
  const onRegistrar = jest.fn(
    registrar ?? (async (): Promise<ResultadoRegistro> => ({ tipo: 'exito' })),
  );
  const onExito = jest.fn();
  const onIrLogin = jest.fn();
  const onVolver = jest.fn();
  const vista = await render(
    <RegistroScreen
      onConfirmarCodigo={onConfirmarCodigo}
      onExito={onExito}
      onIrLogin={onIrLogin}
      onRegistrar={onRegistrar}
      onSolicitarCodigo={onSolicitarCodigo}
      onVolver={onVolver}
    />,
  );
  return { vista, onSolicitarCodigo, onConfirmarCodigo, onRegistrar, onExito, onIrLogin, onVolver };
}

async function irAPasoCodigo(vista: Vista, correo: string = CORREO) {
  await fireEvent.changeText(vista.getByLabelText('Correo'), correo);
  await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));
  await vista.findByText('Revisa tu correo');
}

async function irAPasoDatos(vista: Vista) {
  await irAPasoCodigo(vista);
  await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), CODIGO);
  await fireEvent.press(vista.getByRole('button', { name: 'Verificar código' }));
  await vista.findByText('Completa tu cuenta');
}

async function completarDatos(
  vista: Vista,
  opciones: {
    contrasena?: string;
    confirmar?: string;
    casillas?: boolean;
  } = {},
) {
  const { contrasena = CONTRASENA, confirmar = contrasena, casillas = true } = opciones;
  await fireEvent.changeText(vista.getByLabelText('Nombre y apellido'), NOMBRE);
  await fireEvent.changeText(vista.getByLabelText('Nombre del negocio'), NEGOCIO);
  await fireEvent.changeText(vista.getByLabelText('Contraseña'), contrasena);
  await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), confirmar);
  if (casillas) {
    for (const etiqueta of CASILLAS) {
      await fireEvent.press(vista.getByRole('checkbox', { name: etiqueta }));
    }
  }
}

async function crearCuenta(vista: Vista) {
  await fireEvent.press(vista.getByRole('button', { name: 'Crear cuenta' }));
}

// Jest Expo no implementa AppState: se reemplaza por una suscripción que sí permite emitir.
const oyentesAppState: ((estado: AppStateStatus) => void)[] = [];
const espiaAppState = jest.spyOn(AppState, 'addEventListener').mockImplementation(((
  tipo: string,
  oyente: (estado: AppStateStatus) => void,
) => {
  if (tipo === 'change') oyentesAppState.push(oyente);
  return { remove: () => undefined };
}) as typeof AppState.addEventListener);

beforeEach(() => {
  oyentesAppState.length = 0;
});

afterAll(() => {
  espiaAppState.mockRestore();
});

async function emitirAppState(estado: AppStateStatus) {
  await act(async () => {
    for (const oyente of oyentesAppState) oyente(estado);
  });
}

describe('RegistroScreen — AM-48/RF-01 CA6, verificación previa del correo', () => {
  test('RF-01 CA6: el primer paso solicita el código y normaliza el correo', async () => {
    const { vista, onSolicitarCodigo, onRegistrar } = await montar();

    expect(vista.getByText('Primero, verifica tu correo')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.queryByLabelText('Código de 6 dígitos')).not.toBeOnTheScreen();

    await irAPasoCodigo(vista, '  COMERCIANTE@Example.Test  ');

    expect(onSolicitarCodigo).toHaveBeenCalledTimes(1);
    expect(onSolicitarCodigo).toHaveBeenCalledWith(CORREO_NORMALIZADO);
    expect(vista.getByText('Código enviado')).toBeOnTheScreen();
    expect(vista.getByText('Paso 2 de 3')).toBeOnTheScreen();
    expect(vista.getByLabelText('Código de 6 dígitos')).toBeOnTheScreen();
    expect(vista.getByText('El código vence en 15 minutos.')).toBeOnTheScreen();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: un correo inválido no solicita el código', async () => {
    const { vista, onSolicitarCodigo } = await montar();

    await fireEvent.changeText(vista.getByLabelText('Correo'), 'correo-invalido');
    await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));

    expect(onSolicitarCodigo).not.toHaveBeenCalled();
    expect(await vista.findByText('Ingresa un correo electrónico válido.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
  });

  test('RF-01 CA6: el código confirma el correo y el comprobante viaja al registrar', async () => {
    const { vista, onSolicitarCodigo, onConfirmarCodigo, onRegistrar, onExito } = await montar();

    await irAPasoDatos(vista);

    expect(onSolicitarCodigo).toHaveBeenCalledWith(CORREO_NORMALIZADO);
    expect(onConfirmarCodigo).toHaveBeenCalledWith(CORREO_NORMALIZADO, CODIGO);
    expect(
      vista.getByText('Tu correo ya está verificado. Completa los datos para crear la cuenta.'),
    ).toBeOnTheScreen();
    expect(vista.getByText(CORREO_NORMALIZADO)).toBeOnTheScreen();
    expect(vista.getByText('Paso 3 de 3')).toBeOnTheScreen();

    await completarDatos(vista);
    await crearCuenta(vista);

    await waitFor(() => expect(onRegistrar).toHaveBeenCalledTimes(1));
    expect(onRegistrar).toHaveBeenCalledWith(DATOS_VALIDOS);
    await waitFor(() => expect(onExito).toHaveBeenCalledTimes(1));
  });

  test('RF-01 CA6: un código que no tiene seis dígitos no se envía', async () => {
    const { vista, onConfirmarCodigo } = await montar();
    await irAPasoCodigo(vista);

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), '123');
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar código' }));

    expect(onConfirmarCodigo).not.toHaveBeenCalled();
    expect(await vista.findByText('Ingresa los 6 dígitos.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 2 de 3')).toBeOnTheScreen();
  });

  test('RF-01 CA6: un código inválido o vencido se informa y no avanza', async () => {
    const { vista, onRegistrar } = await montar({
      confirmar: async () => ({ tipo: 'codigoInvalidoOVencido' }),
    });
    await irAPasoCodigo(vista);

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), CODIGO);
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar código' }));

    expect(await vista.findByText('El código no es válido o venció')).toBeOnTheScreen();
    expect(
      vista.getByText('El código no es válido o venció. Solicita uno nuevo.'),
    ).toBeOnTheScreen();
    expect(vista.getByText('Solicita uno nuevo para continuar.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 2 de 3')).toBeOnTheScreen();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: un 400 del servidor al confirmar marca el campo del código', async () => {
    const { vista, onRegistrar } = await montar({
      confirmar: async () => ({ tipo: 'datosInvalidos' }),
    });
    await irAPasoCodigo(vista);

    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), CODIGO);
    await fireEvent.press(vista.getByRole('button', { name: 'Verificar código' }));

    expect(await vista.findByText('Ingresa los 6 dígitos.')).toBeOnTheScreen();
    expect(vista.getByText('Revisa los datos ingresados')).toBeOnTheScreen();
    expect(vista.getByText('Paso 2 de 3')).toBeOnTheScreen();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: el reenvío espera 60 segundos antes de habilitarse', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));
    try {
      const { vista, onSolicitarCodigo } = await montar();
      await irAPasoCodigo(vista);

      expect(vista.getByRole('button', { name: 'Reenviar en 1 min 0 s' })).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(30000);
      });
      expect(vista.getByRole('button', { name: 'Reenviar en 30 segundos' })).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(30000);
      });
      expect(vista.getByRole('button', { name: 'Reenviar código' })).toBeEnabled();

      await fireEvent.press(vista.getByRole('button', { name: 'Reenviar código' }));

      await waitFor(() => expect(onSolicitarCodigo).toHaveBeenCalledTimes(2));
      expect(onSolicitarCodigo).toHaveBeenLastCalledWith(CORREO_NORMALIZADO);
      expect(await vista.findByText('Código reenviado')).toBeOnTheScreen();
      expect(vista.getByRole('button', { name: 'Reenviar en 1 min 0 s' })).toBeDisabled();
    } finally {
      jest.useRealTimers();
    }
  });

  test('RF-01 CA6: usar otro correo vuelve al paso 1 y descarta el código', async () => {
    const { vista, onSolicitarCodigo } = await montar();
    await irAPasoCodigo(vista);

    await fireEvent.press(vista.getByRole('button', { name: 'Usar otro correo' }));

    expect(vista.getByText('Primero, verifica tu correo')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.queryByLabelText('Código de 6 dígitos')).not.toBeOnTheScreen();
    expect(onSolicitarCodigo).toHaveBeenCalledTimes(1);
  });

  test('RF-01 CA6: pasar a segundo plano invalida el código escrito', async () => {
    const { vista } = await montar();
    await irAPasoCodigo(vista);
    await fireEvent.changeText(vista.getByLabelText('Código de 6 dígitos'), CODIGO);
    expect(vista.getByLabelText('Código de 6 dígitos')).toHaveDisplayValue(CODIGO);

    await emitirAppState('background');

    expect(vista.getByText('Por seguridad, ingresa el código nuevamente.')).toBeOnTheScreen();
    expect(vista.getByLabelText('Código de 6 dígitos')).toHaveDisplayValue('');
    expect(vista.getByText('Paso 2 de 3')).toBeOnTheScreen();
  });

  test('RF-01 CA6: pasar a segundo plano en el paso 3 exige verificar de nuevo', async () => {
    const { vista, onRegistrar } = await montar();
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await emitirAppState('background');

    expect(vista.getByText('Por seguridad, verifica tu correo de nuevo.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.queryByLabelText('Nombre')).not.toBeOnTheScreen();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: un comprobante vencido obliga a verificar el correo otra vez', async () => {
    const { vista, onExito } = await montar({
      registrar: async () => ({ tipo: 'comprobanteVencido' }),
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await crearCuenta(vista);

    expect(await vista.findByText('La verificación venció')).toBeOnTheScreen();
    expect(
      vista.getByText('Verifica tu correo de nuevo para crear la cuenta.'),
    ).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(onExito).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: el 503 al crear la cuenta no se confunde con el envío del código', async () => {
    const { vista, onExito } = await montar({
      registrar: async () => ({ tipo: 'servicioNoDisponible' }),
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await crearCuenta(vista);

    expect(await vista.findByText('No pudimos crear la cuenta')).toBeOnTheScreen();
    expect(vista.getByText('Vuelve a intentarlo en unos momentos.')).toBeOnTheScreen();
    expect(vista.queryByText('No pudimos enviar el código')).not.toBeOnTheScreen();
    expect(vista.getByText('Paso 3 de 3')).toBeOnTheScreen();
    expect(onExito).not.toHaveBeenCalled();
  });

  test('RF-01 CA6: el correo ya registrado se informa desde el primer paso', async () => {
    const { vista } = await montar({
      solicitar: async () => ({ tipo: 'correoYaRegistrado' }),
    });

    await fireEvent.changeText(vista.getByLabelText('Correo'), CORREO);
    await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));

    expect(await vista.findByText('Este correo ya está registrado')).toBeOnTheScreen();
    expect(vista.getByText('Inicia sesión para usar esa cuenta.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.queryByText(/otra-cuenta@example.test|negocio ajeno/i)).not.toBeOnTheScreen();
  });

  test('RF-01 CA6: el servicio de correo caído no se presenta como envío exitoso', async () => {
    const { vista } = await montar({
      solicitar: async () => ({ tipo: 'servicioNoDisponible' }),
    });

    await fireEvent.changeText(vista.getByLabelText('Correo'), CORREO);
    await fireEvent.press(vista.getByRole('button', { name: 'Enviar código' }));

    expect(await vista.findByText('No pudimos enviar el código')).toBeOnTheScreen();
    expect(vista.getByText('Vuelve a intentarlo en unos momentos.')).toBeOnTheScreen();
    expect(vista.getByText('Paso 1 de 3')).toBeOnTheScreen();
    expect(vista.queryByLabelText('Código de 6 dígitos')).not.toBeOnTheScreen();
  });

  test('RF-01 CA1: Volver en el primer paso regresa sin confirmación', async () => {
    const { vista, onVolver } = await montar();

    await fireEvent.press(vista.getByRole('button', { name: 'Volver' }));

    expect(onVolver).toHaveBeenCalledTimes(1);
  });
});

describe('RegistroScreen — RF-01 CA3 y CA5, datos tras verificar el correo', () => {
  test('RF-01 CA3: no crea la cuenta con una contraseña que incumple los requisitos', async () => {
    const { vista, onRegistrar } = await montar();
    await irAPasoDatos(vista);
    await completarDatos(vista, { contrasena: '', confirmar: 'Otra-Clave-123' });

    await crearCuenta(vista);

    expect(onRegistrar).not.toHaveBeenCalled();
    for (const etiqueta of REGLAS) {
      expect(vista.getByLabelText(`${etiqueta}: pendiente`)).toBeOnTheScreen();
    }
    expect(vista.getAllByText(/La contraseña debe/).length).toBeGreaterThan(0);
    expect(vista.getByText('Las contraseñas no coinciden')).toBeOnTheScreen();
    expect(vista.queryByText(/Otra-Clave-123/)).not.toBeOnTheScreen();
  });

  test('RF-01 CA3: el esquema indica cada requisito faltante sin devolver la contraseña', () => {
    const resultado = registroSchema.safeParse({
      ...DATOS_VALIDOS,
      contrasena: '',
      confirmarContrasena: 'Otra-Clave-123',
    });

    expect(resultado.success).toBe(false);
    const mensajes = resultado.success ? [] : resultado.error.issues.map((issue) => issue.message);
    for (const mensaje of MENSAJES_REQUISITOS) {
      expect(mensajes).toContain(mensaje);
    }
    expect(mensajes).toContain('Las contraseñas no coinciden');
    expect(mensajes.join(' ')).not.toContain(CONTRASENA);
  });

  test('RF-01 CA1/CA3: muestra y limpia errores mientras se escriben los datos', async () => {
    const { vista } = await montar();
    await irAPasoDatos(vista);
    const nombre = vista.getByLabelText('Nombre y apellido');
    const negocio = vista.getByLabelText('Nombre del negocio');
    const contrasena = vista.getByLabelText('Contraseña');
    const confirmar = vista.getByLabelText('Confirmar contraseña');

    await fireEvent.changeText(nombre, 'Josthin123');
    expect(await vista.findByText('Usa únicamente letras y espacios.')).toBeOnTheScreen();
    await fireEvent.changeText(nombre, 'Josthin');
    expect(
      await vista.findByText('Ingresa al menos un nombre y un apellido.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(nombre, 'José Muñoz');
    await waitFor(() => {
      expect(vista.queryByText('Ingresa al menos un nombre y un apellido.')).not.toBeOnTheScreen();
    });

    await fireEvent.changeText(negocio, '24/7');
    expect(
      await vista.findByText('El nombre del negocio debe incluir al menos una letra.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(negocio, 'Tienda 24/7');
    await waitFor(() => {
      expect(
        vista.queryByText('El nombre del negocio debe incluir al menos una letra.'),
      ).not.toBeOnTheScreen();
    });
    expect(vista.getByLabelText('11 de 80 caracteres')).toBeOnTheScreen();

    await fireEvent.changeText(contrasena, 'Corta1!');
    expect(
      await vista.findByText('La contraseña debe tener al menos 10 caracteres'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(contrasena, CONTRASENA);
    await waitFor(() => {
      expect(
        vista.queryByText('La contraseña debe tener al menos 10 caracteres'),
      ).not.toBeOnTheScreen();
    });

    await fireEvent.changeText(confirmar, 'Otra-Clave-123');
    expect(await vista.findByText('Las contraseñas no coinciden')).toBeOnTheScreen();
    await fireEvent.changeText(confirmar, CONTRASENA);
    await waitFor(() => {
      expect(vista.queryByText('Las contraseñas no coinciden')).not.toBeOnTheScreen();
      expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeDisabled();
    });

    for (const etiqueta of CASILLAS) {
      await fireEvent.press(vista.getByRole('checkbox', { name: etiqueta }));
    }
    await waitFor(() => {
      expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
    });
  });

  test('RF-01 CA1: normaliza espacios y conserva tildes en nombre y negocio', () => {
    const resultado = registroSchema.safeParse({
      ...DATOS_VALIDOS,
      nombre: '  José   Muñoz  ',
      negocio: '  Panadería   San José  ',
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.nombre).toBe('José Muñoz');
      expect(resultado.data.negocio).toBe('Panadería San José');
    }
  });

  test('RF-01 CA1/CA3: aplica fronteras y normalización Unicode sin modificar contraseña', () => {
    const nombre120 = `A ${'b'.repeat(118)}`;
    const negocio80 = `A${'1'.repeat(79)}`;
    const contrasena10 = 'Abcdefg1!x';
    const contrasena64 = `Aa1!${'x'.repeat(60)}`;
    const contrasenaConEspacios = ' Abcdef1! ';

    for (const datos of [
      { nombre: nombre120 },
      { negocio: 'Ab' },
      { negocio: negocio80 },
      { contrasena: contrasena10, confirmarContrasena: contrasena10 },
      { contrasena: contrasena64, confirmarContrasena: contrasena64 },
      {
        contrasena: contrasenaConEspacios,
        confirmarContrasena: contrasenaConEspacios,
      },
    ]) {
      expect(registroSchema.safeParse({ ...DATOS_VALIDOS, ...datos }).success).toBe(true);
    }

    for (const datos of [
      { nombre: `${nombre120}c` },
      { negocio: `${negocio80}2` },
      { negocio: 'Tienda\u0007' },
      { contrasena: 'Clave1!con\ncontrol', confirmarContrasena: 'Clave1!con\ncontrol' },
    ]) {
      expect(registroSchema.safeParse({ ...DATOS_VALIDOS, ...datos }).success).toBe(false);
    }

    const descompuesto = registroSchema.safeParse({
      ...DATOS_VALIDOS,
      nombre: 'Jose\u0301 Mun\u0303oz',
      negocio: 'Panaderi\u0301a Central',
      contrasena: contrasenaConEspacios,
      confirmarContrasena: contrasenaConEspacios,
    });
    expect(descompuesto.success).toBe(true);
    if (descompuesto.success) {
      expect(descompuesto.data.nombre).toBe('José Muñoz');
      expect(descompuesto.data.negocio).toBe('Panadería Central');
      expect(descompuesto.data.contrasena).toBe(contrasenaConEspacios);
    }
  });

  test('RF-01 CA3: una confirmación distinta bloquea la creación con su mensaje exacto', async () => {
    const { vista, onRegistrar } = await montar();
    await irAPasoDatos(vista);
    await completarDatos(vista, { confirmar: 'Otra-Clave-123' });

    await crearCuenta(vista);

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(vista.getByText('Las contraseñas no coinciden')).toBeOnTheScreen();
    for (const etiqueta of REGLAS) {
      expect(vista.getByLabelText(`${etiqueta}: cumplido`)).toBeOnTheScreen();
    }
  });

  test('RF-01 CA3: los dos ojitos son independientes y no se sincronizan', async () => {
    const { vista } = await montar();
    await irAPasoDatos(vista);
    const contrasena = vista.getByLabelText('Contraseña');
    const confirmar = vista.getByLabelText('Confirmar contraseña');

    expect(contrasena).toHaveProp('secureTextEntry', true);
    expect(confirmar).toHaveProp('secureTextEntry', true);
    expect(vista.getByRole('button', { name: 'Mostrar contraseña' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Mostrar confirmar contraseña' })).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('button', { name: 'Mostrar contraseña' }));

    expect(vista.getByLabelText('Contraseña')).toHaveProp('secureTextEntry', false);
    expect(vista.getByLabelText('Confirmar contraseña')).toHaveProp('secureTextEntry', true);
    expect(vista.getByRole('button', { name: 'Ocultar contraseña' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Mostrar confirmar contraseña' })).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('button', { name: 'Mostrar confirmar contraseña' }));

    expect(vista.getByLabelText('Contraseña')).toHaveProp('secureTextEntry', false);
    expect(vista.getByLabelText('Confirmar contraseña')).toHaveProp('secureTextEntry', false);
    expect(vista.getByRole('button', { name: 'Ocultar confirmar contraseña' })).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('button', { name: 'Ocultar contraseña' }));

    expect(vista.getByLabelText('Contraseña')).toHaveProp('secureTextEntry', true);
    expect(vista.getByLabelText('Confirmar contraseña')).toHaveProp('secureTextEntry', false);

    await fireEvent.press(vista.getByRole('button', { name: 'Ocultar confirmar contraseña' }));

    expect(vista.getByLabelText('Contraseña')).toHaveProp('secureTextEntry', true);
    expect(vista.getByLabelText('Confirmar contraseña')).toHaveProp('secureTextEntry', true);
    expect(vista.getByRole('button', { name: 'Mostrar contraseña' })).toBeOnTheScreen();
    expect(vista.getByRole('button', { name: 'Mostrar confirmar contraseña' })).toBeOnTheScreen();
  });

  test('RF-01 CA5: exige tres casillas accesibles antes de crear la cuenta', async () => {
    const { vista, onRegistrar } = await montar();
    await irAPasoDatos(vista);
    await completarDatos(vista, { casillas: false });

    for (const etiqueta of CASILLAS) {
      const casilla = vista.getByRole('checkbox', { name: etiqueta });
      expect(casilla).toHaveProp('accessibilityRole', 'checkbox');
      expect(casilla).toHaveProp('accessibilityState', { checked: false });
    }

    expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeDisabled();
    expect(onRegistrar).not.toHaveBeenCalled();

    for (const etiqueta of CASILLAS) {
      await fireEvent.press(vista.getByRole('checkbox', { name: etiqueta }));
      expect(vista.getByRole('checkbox', { name: etiqueta })).toHaveProp('accessibilityState', {
        checked: true,
      });
    }
    await waitFor(() => {
      expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
    });
  });

  test('RF-01 CA6: un doble toque en Crear cuenta no envía dos registros', async () => {
    let resolver: (resultado: ResultadoRegistro) => void = () => undefined;
    const { vista, onRegistrar } = await montar({
      registrar: () =>
        new Promise<ResultadoRegistro>((resolve) => {
          resolver = resolve;
        }),
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);
    const boton = vista.getByRole('button', { name: 'Crear cuenta' });

    // RF-01 CA6/H-14: un segundo toque no puede iniciar otro registro.
    await fireEvent.press(boton);
    await fireEvent.press(boton);

    await waitFor(() => expect(onRegistrar).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolver({ tipo: 'exito' });
    });
  });

  test('RF-01 CA1: bloquea el formulario mientras crea la cuenta y avisa del éxito', async () => {
    let resolver: (resultado: ResultadoRegistro) => void = () => undefined;
    const { vista, onRegistrar, onExito } = await montar({
      registrar: () =>
        new Promise<ResultadoRegistro>((resolve) => {
          resolver = resolve;
        }),
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await crearCuenta(vista);

    await waitFor(() => expect(onRegistrar).toHaveBeenCalledTimes(1));
    expect(onRegistrar).toHaveBeenCalledWith(DATOS_VALIDOS);
    expect(await vista.findByText('Creando cuenta…')).toBeOnTheScreen();
    for (const etiqueta of CAMPOS_PASO_DATOS) {
      expect(vista.getByLabelText(etiqueta)).not.toBeEnabled();
    }
    expect(vista.getByRole('button', { name: 'Creando cuenta…' })).toBeDisabled();
    expect(vista.getByRole('button', { name: 'Mostrar contraseña' })).toBeDisabled();
    expect(vista.getByRole('button', { name: 'Mostrar confirmar contraseña' })).toBeDisabled();
    expect(onExito).not.toHaveBeenCalled();

    await act(async () => {
      resolver({ tipo: 'exito' });
    });

    await waitFor(() => expect(onExito).toHaveBeenCalledTimes(1));
  });

  const CASOS: {
    resultado: ResultadoRegistro;
    titulo: string;
    detalle?: string;
  }[] = [
    {
      resultado: { tipo: 'correoYaRegistrado' },
      titulo: 'Este correo ya está registrado',
      detalle: 'Inicia sesión para usar esa cuenta.',
    },
    {
      resultado: { tipo: 'tokenExpoEnUso' },
      titulo: 'No pudimos crear la cuenta en este dispositivo',
      detalle: 'Inténtalo de nuevo.',
    },
    {
      resultado: { tipo: 'dispositivoEnUso' },
      titulo: 'No pudimos crear la cuenta en este dispositivo',
      detalle: 'Inténtalo nuevamente más tarde.',
    },
    {
      resultado: { tipo: 'datosInvalidos' },
      titulo: 'Revisa los datos ingresados',
    },
    {
      resultado: { tipo: 'sinConexion' },
      titulo: 'Necesitas conexión',
      detalle: 'Conéctate a internet y vuelve a intentarlo.',
    },
    {
      resultado: { tipo: 'limiteSolicitudes', reintentarEnSegundos: 45 },
      titulo: 'Demasiadas solicitudes. Intenta nuevamente más tarde',
      detalle: 'Podrás intentarlo nuevamente en 45 segundos.',
    },
    {
      resultado: { tipo: 'bloqueado', reintentarEnSegundos: 900 },
      titulo: 'Registro bloqueado temporalmente',
      detalle: 'Intenta nuevamente más tarde. Podrás intentarlo nuevamente en 15 min 0 s.',
    },
    {
      resultado: { tipo: 'errorTecnico' },
      titulo: 'No pudimos completar la solicitud. Intenta nuevamente más tarde',
    },
  ];

  test.each(CASOS)(
    'RF-01 CA2: el estado $resultado.tipo muestra un mensaje semántico sin contraseñas',
    async ({ resultado, titulo, detalle }) => {
      const { vista, onExito } = await montar({ registrar: async () => resultado });
      await irAPasoDatos(vista);
      await completarDatos(vista);

      await crearCuenta(vista);

      expect(await vista.findByText(titulo)).toBeOnTheScreen();
      if (detalle) {
        expect(vista.getByText(detalle)).toBeOnTheScreen();
      }
      if (resultado.tipo === 'correoYaRegistrado') {
        expect(vista.queryByText(/otra-cuenta@example.test|negocio ajeno/i)).not.toBeOnTheScreen();
      }
      if (resultado.tipo === 'dispositivoEnUso') {
        expect(
          vista.queryByText(/cerrar sesión|cuenta existente|otra cuenta/i),
        ).not.toBeOnTheScreen();
      }
      expect(vista.queryByText(CONTRASENA)).not.toBeOnTheScreen();
      expect(vista.queryByText(/Clave-Sintetica/)).not.toBeOnTheScreen();
      expect(onExito).not.toHaveBeenCalled();
    },
  );

  test('RF-01 CA2: un campo marcado por el servidor se muestra junto al campo', async () => {
    const { vista } = await montar({
      registrar: async () => ({ tipo: 'datosInvalidos', campos: ['contrasena'] }),
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await crearCuenta(vista);

    expect(
      await vista.findByText('La contraseña no cumple todos los requisitos indicados.'),
    ).toBeOnTheScreen();
    expect(
      vista.getByText('Corrige los campos marcados e inténtalo nuevamente.'),
    ).toBeOnTheScreen();
  });

  test('RF-01 CA2: el contador de bloqueo baja cada segundo y habilita Crear cuenta al llegar a cero', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));
    try {
      const { vista } = await montar({
        registrar: async () => ({ tipo: 'limiteSolicitudes', reintentarEnSegundos: 2 }),
      });
      await irAPasoDatos(vista);
      await completarDatos(vista);
      await crearCuenta(vista);

      expect(
        await vista.findByText('Podrás intentarlo nuevamente en 2 segundos.'),
      ).toBeOnTheScreen();
      expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(vista.getByText('Podrás intentarlo nuevamente en 1 segundo.')).toBeOnTheScreen();

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(vista.queryByText(/Podrás intentarlo nuevamente/)).not.toBeOnTheScreen();
      expect(vista.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
    } finally {
      jest.useRealTimers();
    }
  });

  test('RF-01 CA2: un rechazo técnico del callback no expone el detalle interno', async () => {
    const { vista } = await montar({
      registrar: async () => {
        throw new Error('detalle interno sintetico');
      },
    });
    await irAPasoDatos(vista);
    await completarDatos(vista);

    await crearCuenta(vista);

    expect(
      await vista.findByText('No pudimos completar la solicitud. Intenta nuevamente más tarde'),
    ).toBeOnTheScreen();
    expect(vista.queryByText('detalle interno sintetico')).not.toBeOnTheScreen();
  });
});

describe('CuentaCreadaScreen — RF-01 CA1', () => {
  test('RF-01 CA1: confirma la sesión activa y ofrece entrar al panel', async () => {
    const onIrPanel = jest.fn();
    const vista = await render(<CuentaCreadaScreen onIrPanel={onIrPanel} />);

    expect(
      vista.getByText('Tu cuenta de comerciante ya está lista y tu sesión está activa.'),
    ).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Ir al panel' }));
    expect(onIrPanel).toHaveBeenCalledTimes(1);
  });
});
