import * as Network from 'expo-network';

// RF-11 CA3/RF-49: la red nativa es una pista, no una prueba del backend.
// UNKNOWN puede aparecer con VPN, DNS privado o validación de Android bloqueada;
// en ese caso se permite intentar la solicitud y el transporte confirma el resultado.
export async function hayConexion(): Promise<boolean> {
  try {
    const estado = await Network.getNetworkStateAsync();
    return !(estado.isConnected === false && estado.type === 'NONE');
  } catch {
    return true;
  }
}
