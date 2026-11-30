import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { describe, expect, jest, test } from '@jest/globals';

import { CuentaCreadaScreen } from '@/features/cuenta/components/CuentaCreadaScreen';
import { RegistroScreen } from '@/features/cuenta/components/RegistroScreen';
import type { RegistroForm } from '@/features/cuenta/schemas/registro.schema';
import { registroSchema } from '@/features/cuenta/schemas/registro.schema';
import type { ResultadoRegistro } from '@/services/auth.service';

const NOMBRE = 'Comerciante sintetico';
const NEGOCIO = 'Negocio sintetico';
const CORREO = 'Comerciante@Example.Test';
const CORREO_NORMALIZADO = 'comerciante@example.test';
const CONTRASENA = 'Clave-Sintetica-1';

const DATOS_VALIDOS: RegistroForm = {
  nombre: NOMBRE,
  negocio: NEGOCIO,
  correo: CORREO_NORMALIZADO,
  contrasena: CONTRASENA,
  confirmarContrasena: CONTRASENA,
  aceptaPolitica: true,
  aceptaTerminos: true,
  declaraMayoriaEdad: true,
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

const CAMPOS = [
  'Nombre',
  'Nombre del negocio',
  'Correo electrónico',
  'Contraseña',
  'Confirmar contraseña',
] as const;

type Registrar = (datos: RegistroForm) => Promise<ResultadoRegistro>;

async function montar(registrar: Registrar = async () => ({ tipo: 'exito' })) {
  const onRegistrar = jest.fn(registrar);
  const onExito = jest.fn();
  const onIrLogin = jest.fn();
  const vista = await render(
    <RegistroScreen onExito={onExito} onIrLogin={onIrLogin} onRegistrar={onRegistrar} />,
  );
  return { vista, onRegistrar, onExito, onIrLogin };
}

async function completarDatos(
  vista: Awaited<ReturnType<typeof render>>,
  opciones: {
    correo?: string;
    contrasena?: string;
    confirmar?: string;
    casillas?: boolean;
  } = {},
) {
  const {
    correo = CORREO,
    contrasena = CONTRASENA,
    confirmar = contrasena,
    casillas = true,
  } = opciones;
  await fireEvent.changeText(vista.getByLabelText('Nombre'), NOMBRE);
  await fireEvent.changeText(vista.getByLabelText('Nombre del negocio'), NEGOCIO);
  await fireEvent.changeText(vista.getByLabelText('Correo electrónico'), correo);
  await fireEvent.changeText(vista.getByLabelText('Contraseña'), contrasena);
  await fireEvent.changeText(vista.getByLabelText('Confirmar contraseña'), confirmar);
  if (casillas) {
    for (const etiqueta of CASILLAS) {
      await fireEvent.press(vista.getByRole('checkbox', { name: etiqueta }));
    }
  }
}

async function enviar(vista: Awaited<ReturnType<typeof render>>) {
  await fireEvent.press(vista.getByRole('button', { name: 'Crear cuenta' }));
}

describe('RegistroScreen — RF-01 CA1 a CA5', () => {
  test('RF-01 CA3: no envia una contraseña que incumple los cinco requisitos', async () => {
    const { vista, onRegistrar } = await montar();
    await completarDatos(vista, { contrasena: '', confirmar: 'Otra-Clave-123' });

    await enviar(vista);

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

  test('RF-01 CA3: una confirmacion distinta bloquea el envio con su mensaje exacto', async () => {
    const { vista, onRegistrar } = await montar();
    await completarDatos(vista, { confirmar: 'Otra-Clave-123' });

    await enviar(vista);

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(vista.getByText('Las contraseñas no coinciden')).toBeOnTheScreen();
    for (const etiqueta of REGLAS) {
      expect(vista.getByLabelText(`${etiqueta}: cumplido`)).toBeOnTheScreen();
    }
  });

  test('RF-01 CA3: los dos ojitos son independientes y no se sincronizan', async () => {
    const { vista } = await montar();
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

  test('RF-01 CA5: exige tres casillas accesibles antes de enviar', async () => {
    const { vista, onRegistrar } = await montar();
    await completarDatos(vista, { casillas: false });

    for (const etiqueta of CASILLAS) {
      const casilla = vista.getByRole('checkbox', { name: etiqueta });
      expect(casilla).toHaveProp('accessibilityRole', 'checkbox');
      expect(casilla).toHaveProp('accessibilityState', { checked: false });
    }

    await enviar(vista);

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(vista.getByText('Debes aceptar la política de privacidad')).toBeOnTheScreen();
    expect(vista.getByText('Debes aceptar los términos de uso')).toBeOnTheScreen();
    expect(vista.getByText('Debes declarar que eres mayor de edad')).toBeOnTheScreen();

    await fireEvent.press(vista.getByRole('checkbox', { name: CASILLAS[0] }));
    expect(vista.getByRole('checkbox', { name: CASILLAS[0] })).toHaveProp('accessibilityState', {
      checked: true,
    });
  });

  test('RF-01 CA1: normaliza el correo, bloquea el formulario y avisa del exito', async () => {
    let resolver: (resultado: ResultadoRegistro) => void = () => undefined;
    const { vista, onRegistrar, onExito } = await montar(
      () =>
        new Promise<ResultadoRegistro>((resolve) => {
          resolver = resolve;
        }),
    );
    await completarDatos(vista, { correo: '  COMERCIANTE@Example.Test  ' });

    await enviar(vista);

    await waitFor(() => expect(onRegistrar).toHaveBeenCalledTimes(1));
    expect(onRegistrar).toHaveBeenCalledWith({ ...DATOS_VALIDOS, correo: CORREO_NORMALIZADO });

    expect(await vista.findByText('Creando cuenta…')).toBeOnTheScreen();
    for (const etiqueta of CAMPOS) {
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
      titulo: 'Ya existe una cuenta con ese correo',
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
      titulo: 'Crear cuenta requiere conexión a internet',
      detalle: 'Conéctate e inténtalo de nuevo.',
    },
    {
      resultado: { tipo: 'limiteSolicitudes', reintentarEnSegundos: 45 },
      titulo: 'Demasiadas solicitudes. Intenta nuevamente más tarde',
      detalle: 'Podrás intentarlo nuevamente en 45 segundos.',
    },
    {
      resultado: { tipo: 'bloqueado', reintentarEnSegundos: 900 },
      titulo: 'Registro bloqueado temporalmente',
      detalle: 'Podrás intentarlo nuevamente en 15 min 0 s.',
    },
    {
      resultado: { tipo: 'errorTecnico' },
      titulo: 'No pudimos completar la solicitud. Intenta nuevamente más tarde',
    },
  ];

  test.each(CASOS)(
    'RF-01 CA2: el estado $resultado.tipo muestra un mensaje semantico sin contraseñas',
    async ({ resultado, titulo, detalle }) => {
      const { vista, onExito } = await montar(async () => resultado);
      await completarDatos(vista);

      await enviar(vista);

      expect(await vista.findByText(titulo)).toBeOnTheScreen();
      if (detalle) {
        expect(vista.getByText(detalle)).toBeOnTheScreen();
      }
      if (resultado.tipo === 'correoYaRegistrado') {
        expect(vista.queryByText(/otra-cuenta@example.test|negocio ajeno/i)).not.toBeOnTheScreen();
      }
      if (resultado.tipo === 'dispositivoEnUso') {
        expect(vista.queryByText(/cerrar sesión|cuenta existente|otra cuenta/i)).not.toBeOnTheScreen();
      }
      expect(vista.queryByText(CONTRASENA)).not.toBeOnTheScreen();
      expect(vista.queryByText(/Clave-Sintetica/)).not.toBeOnTheScreen();
      expect(onExito).not.toHaveBeenCalled();
    },
  );

  test('RF-01 CA2: el contador baja cada segundo y habilita Crear cuenta al llegar a cero', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-28T12:00:00.000Z'));
    try {
      const { vista } = await montar(async () => ({
        tipo: 'limiteSolicitudes',
        reintentarEnSegundos: 2,
      }));
      await completarDatos(vista);
      await enviar(vista);

      expect(await vista.findByText('Podrás intentarlo nuevamente en 2 segundos.')).toBeOnTheScreen();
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

  test('RF-01 CA2: un rechazo tecnico del callback no expone el detalle interno', async () => {
    const { vista } = await montar(async () => {
      throw new Error('detalle interno sintetico');
    });
    await completarDatos(vista);

    await enviar(vista);

    expect(
      await vista.findByText('No pudimos completar la solicitud. Intenta nuevamente más tarde'),
    ).toBeOnTheScreen();
    expect(vista.queryByText('detalle interno sintetico')).not.toBeOnTheScreen();
  });
});

describe('CuentaCreadaScreen — RF-01 CA1', () => {
  test('RF-01 CA1: confirma la sesion activa y ofrece entrar al panel', async () => {
    const onIrPanel = jest.fn();
    const vista = await render(<CuentaCreadaScreen onIrPanel={onIrPanel} />);

    expect(
      vista.getByText('Tu cuenta de comerciante ya está lista y tu sesión está activa.'),
    ).toBeOnTheScreen();
    await fireEvent.press(vista.getByRole('button', { name: 'Ir al panel' }));
    expect(onIrPanel).toHaveBeenCalledTimes(1);
  });
});
