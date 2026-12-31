import { Tabs } from 'expo-router/tabs';

import { BannerControlOperaciones } from '@/shared/components/BannerControlOperaciones';
import { BarraInferior } from '@/shared/components/BarraInferior';
import { ProveedorBarraInferior } from '@/shared/components/BarraInferiorContext';

export default function TabsLayout() {
  return (
    <ProveedorBarraInferior>
      <Tabs
        screenOptions={{ headerShown: false, freezeOnBlur: true }}
        tabBar={(props) => <BarraInferior {...props} />}
      >
        <Tabs.Screen name="panel" />
        <Tabs.Screen name="clientes" />
        <Tabs.Screen name="ventas" />
        <Tabs.Screen name="egresos" />
        <Tabs.Screen name="perfil" />
      </Tabs>
      <BannerControlOperaciones />
    </ProveedorBarraInferior>
  );
}
