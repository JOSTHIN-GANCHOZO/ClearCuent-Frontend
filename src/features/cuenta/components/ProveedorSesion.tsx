import type { PropsWithChildren } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import { BloqueoLocalOverlay } from '@/features/cuenta/components/BloqueoLocalOverlay';
import { ModalOnboardingBloqueo } from '@/features/cuenta/components/ModalOnboardingBloqueo';
import { RestauracionSesionScreen } from '@/features/cuenta/components/RestauracionSesionScreen';
import { useBloqueoLocal } from '@/features/cuenta/hooks/useBloqueoLocal';
import { useRestauracionSesionViewModel } from '@/features/cuenta/hooks/useRestauracionSesionViewModel';
import { suscribirEventosSesion } from '@/services/api/eventosSesion';
import {
  reanudarLogoutTemporal,
  type ResultadoLogoutTemporal,
} from '@/services/logout.service';
import {
  cancelarLogoutEnProgresoSeguro,
  limpiarSesionSeguraVerificada,
  obtenerEstadoPreparacionLogout,
} from '@/services/sesion.service';

type EstadoCierre =
  | 'inactivo'
  | 'cierreEnProgreso'
  | 'limpiando'
  | 'esperandoDestino'
  | 'errorLimpieza'
  | 'cierreSinConfirmar';
type DestinoCierre = '/login' | '/sesion-revocada';

// RF-01 CA1: registro y confirmacion no exponen datos privados; la puerta se activa al ir al panel.
const RUTAS_PUBLICAS = new Set([
  '/',
  '/login',
  '/registro',
  '/recuperar-contrasena',
  '/confirmar-codigo',
  '/nueva-contrasena',
  '/cuenta-creada',
  '/cambio-dispositivo',
  '/sesion-revocada',
]);

export function ProveedorSesion({ children }: PropsWithChildren) {
  const router = useRouter();
  const pathname = usePathname();
  const [estadoCierre, setEstadoCierre] = useState<EstadoCierre>('inactivo');
  const [reintentandoCierre, setReintentandoCierre] = useState(false);
  const [verificandoMarcas, setVerificandoMarcas] = useState(true);
  const flujoActivoRef = useRef(false);
  const reintentandoCierreRef = useRef(false);
  const cancelacionCierreSolicitadaRef = useRef(false);
  const cancelandoCierreRef = useRef(false);
  const cierreLogoutActivoRef = useRef(false);
  const cierreDefinitivoRef = useRef(false);
  const marcasVerificadasRef = useRef(false);
  const montadoRef = useRef(false);
  const generacionRef = useRef(0);
  const destinoCierreRef = useRef<DestinoCierre>('/login');
  const pathnameActualRef = useRef(pathname);

  const esRaiz = pathname === '/';
  const esProtegida = !RUTAS_PUBLICAS.has(pathname);
  const requierePuerta = esRaiz || esProtegida;

  const abrirPanel = useCallback(() => router.replace('/panel'), [router]);
  const abrirLogin = useCallback(() => router.replace('/login'), [router]);
  const restauracion = useRestauracionSesionViewModel({
    habilitado: requierePuerta && estadoCierre === 'inactivo',
    onLogin: abrirLogin,
    onPanel: abrirPanel,
  });
  const bloqueoLocal = useBloqueoLocal(
    Boolean(esProtegida && restauracion.estado === 'autorizada' && estadoCierre === 'inactivo'),
  );

  // Si Expo Router vuelve a '/' con sesión ya autorizada, redirige al panel en lugar de quedar en "verificando".
  useEffect(() => {
    if (estadoCierre === 'inactivo' && esRaiz && restauracion.estado === 'autorizada') {
      router.replace('/panel');
    }
  }, [esRaiz, estadoCierre, restauracion.estado, router]);

  const cerrarSesion = useCallback(
    async (destino: DestinoCierre, limpiezaVerificada: boolean) => {
      const generacion = ++generacionRef.current;
      destinoCierreRef.current = destino;
      flujoActivoRef.current = true;
      cierreDefinitivoRef.current = true;
      cierreLogoutActivoRef.current = false;
      setEstadoCierre('limpiando');

      const resultado = limpiezaVerificada
        ? { tipo: 'limpiada' as const }
        : await limpiarSesionSeguraVerificada();
      if (!montadoRef.current || generacion !== generacionRef.current) return;
      if (resultado.tipo === 'errorLimpieza') {
        setEstadoCierre('errorLimpieza');
        return;
      }

      // H-2/RF-02 CA4: la puerta sigue cerrada hasta observar el destino público real.
      setEstadoCierre('esperandoDestino');
      if (pathnameActualRef.current !== destino) router.replace(destino);
    },
    [router],
  );

  const ejecutarCancelacionCierre = useCallback(async () => {
    if (cancelandoCierreRef.current || cierreDefinitivoRef.current) {
      cancelacionCierreSolicitadaRef.current = false;
      return;
    }
    cancelandoCierreRef.current = true;
    cancelacionCierreSolicitadaRef.current = false;
    setReintentandoCierre(true);

    try {
      await cancelarLogoutEnProgresoSeguro();
      const preparacion = await obtenerEstadoPreparacionLogout();
      if (!montadoRef.current) return;
      if (preparacion.tipo === 'normal') {
        cierreLogoutActivoRef.current = false;
        marcasVerificadasRef.current = true;
        setEstadoCierre('inactivo');
        router.replace('/panel');
      }
    } catch {
      // RF-04: si no se confirma la limpieza de la marca, se conserva el bloqueo.
    } finally {
      cancelandoCierreRef.current = false;
      if (montadoRef.current) setReintentandoCierre(false);
    }
  }, [router]);

  const reintentarCierre = useCallback(async () => {
    if (reintentandoCierreRef.current) return;
    reintentandoCierreRef.current = true;
    setReintentandoCierre(true);

    let resultado: ResultadoLogoutTemporal = { tipo: 'errorTecnico' };
    try {
      try {
        resultado = await reanudarLogoutTemporal();
      } catch {
        resultado = { tipo: 'errorTecnico' };
      }
      if (!montadoRef.current) return;
      if (resultado.tipo === 'exito' || resultado.tipo === 'errorLimpieza') return;
      if (resultado.tipo === 'sinConexion') return;

      // RF-04: 429 o token inválido cancelan la marca; solo entonces se libera la app.
      const preparacion = await obtenerEstadoPreparacionLogout();
      if (!montadoRef.current) return;
      if (preparacion.tipo === 'normal') {
        cierreLogoutActivoRef.current = false;
        setEstadoCierre('inactivo');
      } else if (
        preparacion.tipo === 'limpiezaPendiente' ||
        preparacion.tipo === 'inconsistente'
      ) {
        cierreLogoutActivoRef.current = false;
        await cerrarSesion('/login', false);
      }
    } finally {
      reintentandoCierreRef.current = false;
      const cierreDefinitivo =
        resultado.tipo === 'exito' ||
        resultado.tipo === 'errorLimpieza' ||
        cierreDefinitivoRef.current;
      if (cierreDefinitivo) {
        // RF-04 CA1/CA4: una cancelación encolada no revive una sesión ya cerrada ni
        // interrumpe la limpieza definitiva iniciada por el reintento.
        cancelacionCierreSolicitadaRef.current = false;
        if (montadoRef.current) setReintentandoCierre(false);
      } else if (montadoRef.current && cancelacionCierreSolicitadaRef.current) {
        void ejecutarCancelacionCierre();
      } else if (montadoRef.current) {
        setReintentandoCierre(false);
      }
    }
  }, [cerrarSesion, ejecutarCancelacionCierre]);

  const cancelarCierre = useCallback(() => {
    cancelacionCierreSolicitadaRef.current = true;
    if (!reintentandoCierreRef.current) void ejecutarCancelacionCierre();
  }, [ejecutarCancelacionCierre]);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      generacionRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (requierePuerta || marcasVerificadasRef.current) {
      setVerificandoMarcas(false);
      return;
    }

    // RF-04: un arranque público también debe respetar logout o limpieza pendientes.
    let activo = true;
    void (async () => {
      const preparacion = await obtenerEstadoPreparacionLogout().catch(() => null);
      if (!activo) return;
      if (preparacion === null || preparacion.tipo === 'errorLectura') {
        cierreLogoutActivoRef.current = true;
        setEstadoCierre('cierreSinConfirmar');
      } else if (preparacion.tipo === 'logoutEnProgreso') {
        cierreLogoutActivoRef.current = true;
        setEstadoCierre('cierreSinConfirmar');
      } else if (
        preparacion.tipo === 'limpiezaPendiente' ||
        preparacion.tipo === 'inconsistente'
      ) {
        // Una limpieza interrumpida se resuelve con la misma limpieza verificada del ViewModel.
        await cerrarSesion('/login', false);
      } else {
        marcasVerificadasRef.current = true;
      }
      if (activo) setVerificandoMarcas(false);
    })();

    return () => {
      activo = false;
    };
  }, [cerrarSesion, requierePuerta]);

  useEffect(() => {
    pathnameActualRef.current = pathname;
    if (
      estadoCierre !== 'esperandoDestino' ||
      pathname !== destinoCierreRef.current ||
      !flujoActivoRef.current
    ) {
      return;
    }

    const generacion = generacionRef.current;
    const finalizacion = setTimeout(() => {
      if (
        !montadoRef.current ||
        generacion !== generacionRef.current ||
        pathnameActualRef.current !== destinoCierreRef.current
      ) {
        return;
      }
      generacionRef.current += 1;
      flujoActivoRef.current = false;
      setEstadoCierre('inactivo');
    }, 0);
    return () => clearTimeout(finalizacion);
  }, [estadoCierre, pathname]);

  useEffect(
    () =>
      suscribirEventosSesion((evento) => {
        if (flujoActivoRef.current) return;
        const cierreLogoutActivo = cierreLogoutActivoRef.current;

        if (evento.tipo === 'errorLimpieza') {
          // Un fallo ajeno no puede sustituir el bloqueo de un logout aún no confirmado.
          if (cierreLogoutActivo && evento.origen !== 'logout') return;
          cierreLogoutActivoRef.current = false;
          cierreDefinitivoRef.current = true;
          flujoActivoRef.current = true;
          destinoCierreRef.current = '/login';
          generacionRef.current += 1;
          setEstadoCierre('errorLimpieza');
          return;
        }
        if (evento.tipo === 'cierreIniciado') {
          cierreDefinitivoRef.current = false;
          cierreLogoutActivoRef.current = true;
          setEstadoCierre('cierreEnProgreso');
          return;
        }
        if (evento.tipo === 'cierreCancelado') {
          cierreDefinitivoRef.current = false;
          cierreLogoutActivoRef.current = false;
          setEstadoCierre('inactivo');
          return;
        }
        if (evento.tipo === 'cierreSinConfirmar') {
          // RF-04: mientras el servidor no confirme, ninguna ruta puede seguir navegando.
          cierreLogoutActivoRef.current = true;
          cierreDefinitivoRef.current = false;
          setEstadoCierre('cierreSinConfirmar');
          return;
        }
        if (
          evento.tipo === 'requiereLogin' &&
          cierreLogoutActivo &&
          evento.origen !== 'logout'
        ) {
          // Solo una confirmación del logout o una sesión revocada liberan este bloqueo.
          return;
        }

        const destino = evento.tipo === 'sesionRevocada' ? '/sesion-revocada' : '/login';
        const limpiezaVerificada =
          evento.tipo === 'requiereLogin' && evento.limpiezaVerificada;
        // RF-02 CA4: el proveedor es el único propietario del cierre y de la navegación global.
        void cerrarSesion(destino, limpiezaVerificada);
      }),
    [cerrarSesion],
  );

  useEffect(() => {
    if (esProtegida && restauracion.estado === 'inicio' && estadoCierre === 'inactivo') {
      router.replace('/login');
    }
  }, [esProtegida, estadoCierre, restauracion.estado, router]);

  if (
    estadoCierre === 'cierreEnProgreso' ||
    estadoCierre === 'limpiando' ||
    estadoCierre === 'esperandoDestino'
  ) {
    return <RestauracionSesionScreen estado="verificando" />;
  }
  if (estadoCierre === 'errorLimpieza') {
    return (
      <RestauracionSesionScreen
        estado="errorLimpieza"
        onReintentar={() => void cerrarSesion(destinoCierreRef.current, false)}
      />
    );
  }
  if (estadoCierre === 'cierreSinConfirmar') {
    return (
      <RestauracionSesionScreen
        estado="cierreSinConfirmar"
        onCancelar={() => void cancelarCierre()}
        onReintentar={() => void reintentarCierre()}
        procesando={reintentandoCierre}
      />
    );
  }
  if (!requierePuerta && verificandoMarcas) {
    return <RestauracionSesionScreen estado="verificando" />;
  }

  if (!requierePuerta) return children;
  if (restauracion.estado === 'autorizada' && esProtegida) {
    const estaBloqueado = bloqueoLocal.habilitado && bloqueoLocal.bloqueado;
    return (
      <View
        onTouchStart={
          bloqueoLocal.verificandoInicial || estaBloqueado
            ? undefined
            : bloqueoLocal.registrarInteraccion
        }
        style={{ flex: 1 }}
      >
        {children}
        {bloqueoLocal.verificandoInicial ? (
          <View style={estilosOverlay.capaBloqueo}>
            <RestauracionSesionScreen estado="verificando" />
          </View>
        ) : estaBloqueado ? (
          <View style={estilosOverlay.capaBloqueo}>
            <BloqueoLocalOverlay
              autoSolicitar
              error={bloqueoLocal.error}
              negocio={bloqueoLocal.perfilResumen?.negocio}
              nombreUsuario={bloqueoLocal.perfilResumen?.nombre}
              onDesbloquear={() => void bloqueoLocal.desbloquear()}
              verificando={bloqueoLocal.verificando}
            />
          </View>
        ) : null}
        {!bloqueoLocal.verificandoInicial && !estaBloqueado && bloqueoLocal.mostrarOnboarding ? (
          <ModalOnboardingBloqueo
            onActivar={bloqueoLocal.activarBloqueoOnboarding}
            onOmitir={bloqueoLocal.omitirOnboarding}
            visible
          />
        ) : null}
      </View>
    );
  }
  if (restauracion.estado === 'inicio' && esRaiz) return children;
  if (restauracion.estado === 'inicio' || restauracion.estado === 'autorizada') {
    return <RestauracionSesionScreen estado="verificando" />;
  }

  return (
    <RestauracionSesionScreen
      estado={restauracion.estado}
      onReintentar={() => void restauracion.reintentar()}
      procesando={restauracion.procesando}
      segundosRestantes={restauracion.segundosRestantes}
    />
  );
}

const estilosOverlay = StyleSheet.create({
  capaBloqueo: {
    bottom: 0,
    elevation: 9999,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 9999,
  },
});
