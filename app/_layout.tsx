import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ProveedorSesion } from '@/features/cuenta/components/ProveedorSesion';
import { ProveedorRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import { configurarManejadorNotificaciones } from '@/services/notificacionesLocales.service';
import { ProveedorTema, useTema } from '@/shared/theme/TemaContext';

function Navegacion() {
  const { modoResuelto, tema } = useTema();
  return (
    <>
      <StatusBar style={modoResuelto === 'oscuro' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: tema.fondo },
          headerShown: false,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="clientes/nuevo" />
        <Stack.Screen name="clientes/[id]/index" />
        <Stack.Screen name="clientes/[id]/editar" />
        <Stack.Screen name="ventas/nueva" />
        <Stack.Screen name="ventas/nueva-contado" />
        <Stack.Screen name="ventas/[id]/index" />
        <Stack.Screen name="ventas/[id]/comprobante" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="abonos/index" />
        <Stack.Screen name="abonos/[ventaId]/index" />
        <Stack.Screen name="abonos/[ventaId]/registrar" />
        <Stack.Screen name="panel/historial" />
        <Stack.Screen name="cuenta/datos-cobro" />
        <Stack.Screen name="cuenta/tema" />
        <Stack.Screen name="recuperar-perfil" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    configurarManejadorNotificaciones();
  }, []);

  return (
    <SafeAreaProvider>
      <ProveedorTema>
        <ProveedorSesion>
          <ProveedorRecuperacionContrasena>
            <Navegacion />
          </ProveedorRecuperacionContrasena>
        </ProveedorSesion>
      </ProveedorTema>
    </SafeAreaProvider>
  );
}
