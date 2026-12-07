import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ProveedorSesion } from '@/features/cuenta/components/ProveedorSesion';
import { ProveedorRecuperacionContrasena } from '@/features/cuenta/components/ProveedorRecuperacionContrasena';
import { colores } from '@/shared/theme/colores';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <ProveedorSesion>
        <ProveedorRecuperacionContrasena>
          <Stack
            screenOptions={{
              contentStyle: { backgroundColor: colores.fondo },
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
            <Stack.Screen name="ventas/[id]/comprobante" />
            <Stack.Screen name="abonos/index" />
            <Stack.Screen name="abonos/[ventaId]/index" />
            <Stack.Screen name="abonos/[ventaId]/registrar" />
            <Stack.Screen name="panel/historial" />
            <Stack.Screen name="cuenta/datos-cobro" />
            <Stack.Screen name="recuperar-perfil" />
          </Stack>
        </ProveedorRecuperacionContrasena>
      </ProveedorSesion>
    </SafeAreaProvider>
  );
}
