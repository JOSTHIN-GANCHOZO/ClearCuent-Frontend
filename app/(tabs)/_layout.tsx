import { View } from 'react-native';
import { Tabs } from 'expo-router/tabs';

import { BannerControlOperaciones } from '@/shared/components/BannerControlOperaciones';
import { BarraInferior } from '@/shared/components/BarraInferior';
import { ProveedorBarraInferior } from '@/shared/components/BarraInferiorContext';

export default function TabsLayout() {
  return (
    <ProveedorBarraInferior>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <View>
            <BannerControlOperaciones />
            <BarraInferior {...props} />
          </View>
        )}
      >
        <Tabs.Screen name="panel" />
        <Tabs.Screen name="clientes" />
        <Tabs.Screen name="ventas" />
        <Tabs.Screen name="egresos" />
        <Tabs.Screen name="perfil" />
      </Tabs>
    </ProveedorBarraInferior>
  );
}
