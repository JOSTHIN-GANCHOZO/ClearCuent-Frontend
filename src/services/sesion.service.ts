import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

export type DatosSesionSegura = {
  tokenAcceso: string;
  tokenRenovacion: string;
  accesoExpiraEn: string;
  renovacionExpiraEn: string;
};

export type DatosPerfilSeguro = {
  id: string;
  nombre: string;
  negocio: string;
  correo: string;
  rol: 'MERCHANT';
  zonaHoraria: string;
};

export type ResultadoLecturaPerfil =
  | { tipo: 'perfil'; perfil: DatosPerfilSeguro }
  | { tipo: 'sinPerfil' }
  | { tipo: 'perfilCorrupto' }
  | { tipo: 'inconsistente' }
  | { tipo: 'errorLectura' };

export type ResultadoLecturaSesion =
  | { tipo: 'sinSesion' }
  | { tipo: 'sesion'; sesion: DatosSesionSegura }
  | { tipo: 'inconsistente' }
  | { tipo: 'errorLectura' };

export type ResultadoLimpiezaSesion = { tipo: 'limpiada' } | { tipo: 'errorLimpieza' };

export type ResultadoActualizacionAcceso =
  | { tipo: 'actualizada' }
  | { tipo: 'requiereLogin' }
  | { tipo: 'errorLimpieza' };

export type EstadoPreparacionLogout =
  | { tipo: 'normal' }
  | { tipo: 'logoutEnProgreso' }
  | { tipo: 'limpiezaPendiente' }
  | { tipo: 'autenticacionEnProgreso' }
  | { tipo: 'inconsistente' }
  | { tipo: 'errorLectura' };

const CLAVES_SESION = {
  tokenAcceso: 'sesion.tokenAcceso',
  tokenRenovacion: 'sesion.tokenRenovacion',
  accesoExpiraEn: 'sesion.accesoExpiraEn',
  renovacionExpiraEn: 'sesion.renovacionExpiraEn',
} as const;
const CLAVE_PERFIL = 'sesion.perfil';
const CLAVE_AUTENTICACION_EN_PROGRESO = 'sesion.autenticacionEnProgreso';
const CLAVE_LOGOUT_EN_PROGRESO = 'sesion.logoutEnProgreso';
const CLAVE_LIMPIEZA_PENDIENTE = 'sesion.limpiezaPendiente';
const VALOR_AUTENTICACION_EN_PROGRESO = '1';
const perfilSchema = z
  .object({
    id: z.string().uuid(),
    nombre: z.string().min(1),
    negocio: z.string().min(1),
    correo: z.string().email(),
    rol: z.literal('MERCHANT'),
    zonaHoraria: z.string().min(1),
  })
  .strict();

let colaSesion: Promise<void> = Promise.resolve();

function serializarOperacion<T>(operacion: () => Promise<T>): Promise<T> {
  const resultado = colaSesion.then(operacion);
  // RF-02 CA4: un rechazo no rompe la serialización de las operaciones posteriores.
  colaSesion = resultado.then(
    () => undefined,
    () => undefined,
  );
  return resultado;
}

export function esFechaIsoUtcValida(valor: string): boolean {
  const partes =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/.exec(valor);
  if (!partes) return false;

  const [, anoTexto, mesTexto, diaTexto, horaTexto, minutoTexto, segundoTexto] = partes;
  const ano = Number(anoTexto);
  const mes = Number(mesTexto);
  const dia = Number(diaTexto);
  const hora = Number(horaTexto);
  const minuto = Number(minutoTexto);
  const segundo = Number(segundoTexto);
  if (mes < 1 || mes > 12 || hora > 23 || minuto > 59 || segundo > 59) return false;

  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return dia >= 1 && dia <= ultimoDia && Number.isFinite(Date.parse(valor));
}

async function leerClavesSinCola(): Promise<Record<keyof DatosSesionSegura, string | null>> {
  const resultados = await Promise.allSettled([
    SecureStore.getItemAsync(CLAVES_SESION.tokenAcceso),
    SecureStore.getItemAsync(CLAVES_SESION.tokenRenovacion),
    SecureStore.getItemAsync(CLAVES_SESION.accesoExpiraEn),
    SecureStore.getItemAsync(CLAVES_SESION.renovacionExpiraEn),
  ]);
  if (resultados.some((resultado) => resultado.status === 'rejected')) {
    throw new Error('sesion_no_leida');
  }
  const [tokenAcceso, tokenRenovacion, accesoExpiraEn, renovacionExpiraEn] = resultados.map(
    (resultado) => (resultado.status === 'fulfilled' ? resultado.value : null),
  );
  return { tokenAcceso, tokenRenovacion, accesoExpiraEn, renovacionExpiraEn };
}

async function marcarAutenticacionEnProgresoSinCola(): Promise<void> {
  await SecureStore.setItemAsync(
    CLAVE_AUTENTICACION_EN_PROGRESO,
    VALOR_AUTENTICACION_EN_PROGRESO,
  );
  const marca = await SecureStore.getItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO);
  if (marca !== VALOR_AUTENTICACION_EN_PROGRESO) {
    throw new Error('marca_autenticacion_no_persistida');
  }
}

async function intentarConservarMarcaSinCola(): Promise<void> {
  try {
    await marcarAutenticacionEnProgresoSinCola();
  } catch {
    // RF-04 CA1: la operación igualmente reporta el error y nunca vuelve a exponer las claves.
  }
}

async function existeMarcaAutenticacionSinCola(): Promise<boolean> {
  return (await SecureStore.getItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO)) !== null;
}

async function existeBloqueoRecuperacionPerfilSinCola(): Promise<boolean> {
  const marcas = await Promise.all([
    SecureStore.getItemAsync(CLAVE_LOGOUT_EN_PROGRESO),
    SecureStore.getItemAsync(CLAVE_LIMPIEZA_PENDIENTE),
    SecureStore.getItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO),
  ]);
  return marcas.some((marca) => marca !== null);
}

async function limpiarSesionSinCola(): Promise<ResultadoLimpiezaSesion> {
  try {
    // RF-04 CA1: la marca bloquea lecturas durante una limpieza parcial o interrumpida.
    await marcarAutenticacionEnProgresoSinCola();
    const eliminaciones = await Promise.allSettled(
      [
        ...Object.values(CLAVES_SESION),
        CLAVE_PERFIL,
        CLAVE_LOGOUT_EN_PROGRESO,
        CLAVE_LIMPIEZA_PENDIENTE,
      ].map((clave) =>
        SecureStore.deleteItemAsync(clave),
      ),
    );
    const valores = await leerClavesSinCola();
    const perfil = await SecureStore.getItemAsync(CLAVE_PERFIL);
    const [logout, limpieza] = await Promise.all([
      SecureStore.getItemAsync(CLAVE_LOGOUT_EN_PROGRESO),
      SecureStore.getItemAsync(CLAVE_LIMPIEZA_PENDIENTE),
    ]);
    if (
      eliminaciones.some((eliminacion) => eliminacion.status === 'rejected') ||
      Object.values(valores).some((valor) => valor !== null) ||
      perfil !== null ||
      logout !== null ||
      limpieza !== null
    ) {
      throw new Error('sesion_no_eliminada');
    }

    await SecureStore.deleteItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO);
    if (await existeMarcaAutenticacionSinCola()) {
      throw new Error('marca_autenticacion_no_eliminada');
    }
    return { tipo: 'limpiada' };
  } catch {
    await intentarConservarMarcaSinCola();
    return { tipo: 'errorLimpieza' };
  }
}

async function escribirMarcaVerificadaSinCola(clave: string): Promise<void> {
  await SecureStore.setItemAsync(clave, '1');
  if ((await SecureStore.getItemAsync(clave)) !== '1') {
    throw new Error('marca_no_persistida');
  }
}

export function marcarLogoutEnProgresoSeguro(): Promise<void> {
  return serializarOperacion(async () => {
    if (await existeBloqueoRecuperacionPerfilSinCola()) {
      throw new Error('logout_bloqueado');
    }
    await escribirMarcaVerificadaSinCola(CLAVE_LOGOUT_EN_PROGRESO);
  });
}

export function cancelarLogoutEnProgresoSeguro(): Promise<void> {
  return serializarOperacion(async () => {
    await SecureStore.deleteItemAsync(CLAVE_LOGOUT_EN_PROGRESO);
    if ((await SecureStore.getItemAsync(CLAVE_LOGOUT_EN_PROGRESO)) !== null) {
      throw new Error('marca_logout_no_eliminada');
    }
  });
}

export function marcarLimpiezaPendienteSeguro(): Promise<void> {
  return serializarOperacion(async () => {
    await escribirMarcaVerificadaSinCola(CLAVE_LIMPIEZA_PENDIENTE);
    await SecureStore.deleteItemAsync(CLAVE_LOGOUT_EN_PROGRESO);
    const [logout, limpieza] = await Promise.all([
      SecureStore.getItemAsync(CLAVE_LOGOUT_EN_PROGRESO),
      SecureStore.getItemAsync(CLAVE_LIMPIEZA_PENDIENTE),
    ]);
    if (logout !== null || limpieza !== '1') {
      throw new Error('transicion_limpieza_no_persistida');
    }
  });
}

export function obtenerSesionSegura(): Promise<ResultadoLecturaSesion> {
  return serializarOperacion(async () => {
    try {
      // RF-04 CA1: una autenticación incompleta bloquea la exposición de cualquier token.
      if (await existeMarcaAutenticacionSinCola()) return { tipo: 'inconsistente' };

      const valores = await leerClavesSinCola();
      const lista = Object.values(valores);
      if (lista.every((valor) => valor === null)) return { tipo: 'sinSesion' };

      if (
        lista.some((valor) => valor === null || valor.trim().length === 0) ||
        !esFechaIsoUtcValida(valores.accesoExpiraEn ?? '') ||
        !esFechaIsoUtcValida(valores.renovacionExpiraEn ?? '')
      ) {
        return { tipo: 'inconsistente' };
      }

      return { tipo: 'sesion', sesion: valores as DatosSesionSegura };
    } catch {
      return { tipo: 'errorLectura' };
    }
  });
}

export function limpiarSesionSeguraVerificada(): Promise<ResultadoLimpiezaSesion> {
  return serializarOperacion(limpiarSesionSinCola);
}

export async function limpiarSesionSegura(): Promise<void> {
  await limpiarSesionSeguraVerificada();
}

export function guardarSesionSegura(sesion: DatosSesionSegura): Promise<void> {
  return serializarOperacion(async () => {
    try {
      // RF-02 CA4: tokens y expiraciones se conservan exclusivamente en SecureStore.
      await SecureStore.setItemAsync(CLAVES_SESION.tokenAcceso, sesion.tokenAcceso);
      await SecureStore.setItemAsync(CLAVES_SESION.tokenRenovacion, sesion.tokenRenovacion);
      await SecureStore.setItemAsync(CLAVES_SESION.accesoExpiraEn, sesion.accesoExpiraEn);
      await SecureStore.setItemAsync(CLAVES_SESION.renovacionExpiraEn, sesion.renovacionExpiraEn);
    } catch {
      // Operación interna sin cola: evita un bloqueo recursivo durante la compensación.
      await limpiarSesionSinCola();
      throw new Error('sesion_no_persistida');
    }
  });
}

export function guardarAutenticacionSegura(
  sesion: DatosSesionSegura,
  perfil: DatosPerfilSeguro,
): Promise<void> {
  return serializarOperacion(async () => {
    const perfilValidado = perfilSchema.safeParse(perfil);
    if (!perfilValidado.success) throw new Error('perfil_no_persistido');

    const perfilSerializado = JSON.stringify(perfilValidado.data);
    try {
      // RF-02 CA4 / RF-04: sesión y perfil mínimo permanecen juntos en SecureStore.
      await marcarAutenticacionEnProgresoSinCola();
      await SecureStore.setItemAsync(CLAVES_SESION.tokenAcceso, sesion.tokenAcceso);
      await SecureStore.setItemAsync(CLAVES_SESION.tokenRenovacion, sesion.tokenRenovacion);
      await SecureStore.setItemAsync(CLAVES_SESION.accesoExpiraEn, sesion.accesoExpiraEn);
      await SecureStore.setItemAsync(CLAVES_SESION.renovacionExpiraEn, sesion.renovacionExpiraEn);
      await SecureStore.setItemAsync(CLAVE_PERFIL, perfilSerializado);

      const valoresVerificados = await leerClavesSinCola();
      const perfilVerificado = await SecureStore.getItemAsync(CLAVE_PERFIL);
      if (
        valoresVerificados.tokenAcceso !== sesion.tokenAcceso ||
        valoresVerificados.tokenRenovacion !== sesion.tokenRenovacion ||
        valoresVerificados.accesoExpiraEn !== sesion.accesoExpiraEn ||
        valoresVerificados.renovacionExpiraEn !== sesion.renovacionExpiraEn ||
        perfilVerificado !== perfilSerializado
      ) {
        throw new Error('autenticacion_no_verificada');
      }

      await SecureStore.deleteItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO);
      if (await existeMarcaAutenticacionSinCola()) {
        throw new Error('marca_autenticacion_no_eliminada');
      }
    } catch {
      await intentarConservarMarcaSinCola();
      throw new Error('sesion_no_persistida');
    }
  });
}

export function obtenerPerfilSeguro(): Promise<ResultadoLecturaPerfil> {
  return serializarOperacion(async () => {
    try {
      // Enmienda A3/RF-04: ninguna recuperación se ofrece durante logout, limpieza o autenticación.
      if (await existeBloqueoRecuperacionPerfilSinCola()) return { tipo: 'inconsistente' };

      const valor = await SecureStore.getItemAsync(CLAVE_PERFIL);
      if (valor === null) return { tipo: 'sinPerfil' };

      const validacion = perfilSchema.safeParse(JSON.parse(valor) as unknown);
      return validacion.success
        ? { tipo: 'perfil', perfil: validacion.data }
        : { tipo: 'perfilCorrupto' };
    } catch (error) {
      return error instanceof SyntaxError ? { tipo: 'perfilCorrupto' } : { tipo: 'errorLectura' };
    }
  });
}

// RF-04: expone las marcas aprobadas sin iniciar logout ni borrar antes de completar RF-49.
export function obtenerEstadoPreparacionLogout(): Promise<EstadoPreparacionLogout> {
  return serializarOperacion(async () => {
    try {
      const [logout, limpieza, autenticacion] = await Promise.all([
        SecureStore.getItemAsync(CLAVE_LOGOUT_EN_PROGRESO),
        SecureStore.getItemAsync(CLAVE_LIMPIEZA_PENDIENTE),
        SecureStore.getItemAsync(CLAVE_AUTENTICACION_EN_PROGRESO),
      ]);
      // RF-04 CA1: si hubo interrupción entre escribir limpieza y retirar logout,
      // ambas marcas representan una limpieza pendiente, no una nueva revocación.
      if (autenticacion !== null && (logout !== null || limpieza !== null)) {
        return { tipo: 'inconsistente' };
      }
      if (limpieza !== null) return { tipo: 'limpiezaPendiente' };
      if (logout !== null) return { tipo: 'logoutEnProgreso' };
      if (autenticacion !== null) return { tipo: 'autenticacionEnProgreso' };
      return { tipo: 'normal' };
    } catch {
      return { tipo: 'errorLectura' };
    }
  });
}

export function guardarPerfilRecuperadoSeguro(perfil: DatosPerfilSeguro): Promise<void> {
  return serializarOperacion(async () => {
    const validacion = perfilSchema.safeParse(perfil);
    if (!validacion.success) throw new Error('perfil_no_persistido');

    try {
      // Enmienda A3/RF-04: esta operación dedicada escribe y verifica solo sesion.perfil.
      if (await existeBloqueoRecuperacionPerfilSinCola()) {
        throw new Error('recuperacion_perfil_bloqueada');
      }
      const perfilActual = await SecureStore.getItemAsync(CLAVE_PERFIL);
      if (perfilActual !== null) {
        try {
          if (perfilSchema.safeParse(JSON.parse(perfilActual) as unknown).success) {
            throw new Error('perfil_ya_disponible');
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      const clavesSesion = await leerClavesSinCola();
      if (Object.values(clavesSesion).some((valor) => valor === null)) {
        throw new Error('sesion_no_disponible');
      }

      const perfilSerializado = JSON.stringify(validacion.data);
      await SecureStore.setItemAsync(CLAVE_PERFIL, perfilSerializado);
      const perfilVerificado = await SecureStore.getItemAsync(CLAVE_PERFIL);
      if (perfilVerificado !== perfilSerializado) throw new Error('perfil_no_verificado');
    } catch {
      throw new Error('perfil_no_persistido');
    }
  });
}

// Actualiza sesion.perfil en SecureStore tras editar el perfil en el servidor.
export function actualizarPerfilSeguro(perfil: DatosPerfilSeguro): Promise<void> {
  return serializarOperacion(async () => {
    const validacion = perfilSchema.safeParse(perfil);
    if (!validacion.success) throw new Error('perfil_no_persistido');

    const clavesSesion = await leerClavesSinCola();
    if (Object.values(clavesSesion).some((valor) => valor === null)) {
      throw new Error('sesion_no_disponible');
    }

    const perfilSerializado = JSON.stringify(validacion.data);
    await SecureStore.setItemAsync(CLAVE_PERFIL, perfilSerializado);
    const perfilVerificado = await SecureStore.getItemAsync(CLAVE_PERFIL);
    if (perfilVerificado !== perfilSerializado) throw new Error('perfil_no_persistido');
  });
}

export function actualizarAccesoSeguro(
  tokenAcceso: string,
  accesoExpiraEn: string,
  tokenRenovacion?: string,
  renovacionExpiraEn?: string,
): Promise<ResultadoActualizacionAcceso> {
  return serializarOperacion(async () => {
    try {
      await SecureStore.setItemAsync(CLAVES_SESION.tokenAcceso, tokenAcceso);
      await SecureStore.setItemAsync(CLAVES_SESION.accesoExpiraEn, accesoExpiraEn);
      if (tokenRenovacion && renovacionExpiraEn) {
        await SecureStore.setItemAsync(CLAVES_SESION.tokenRenovacion, tokenRenovacion);
        await SecureStore.setItemAsync(CLAVES_SESION.renovacionExpiraEn, renovacionExpiraEn);
      }
      return { tipo: 'actualizada' };
    } catch {
      const limpieza = await limpiarSesionSinCola();
      return limpieza.tipo === 'limpiada'
        ? { tipo: 'requiereLogin' }
        : { tipo: 'errorLimpieza' };
    }
  });
}
