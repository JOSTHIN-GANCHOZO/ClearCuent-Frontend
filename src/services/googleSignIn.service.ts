import {
  GoogleSignin,
  isCancelledResponse,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';

let configuradoParaId: string | null = null;

export type ResultadoSelectorGoogle =
  | { tipo: 'exito'; idToken: string; correo?: string }
  | { tipo: 'cancelado' }
  | { tipo: 'noConfigurado' }
  | { tipo: 'error' };

export async function seleccionarCuentaGoogle(): Promise<ResultadoSelectorGoogle> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    return { tipo: 'noConfigurado' };
  }

  try {
    if (configuradoParaId !== webClientId) {
      GoogleSignin.configure({
        webClientId,
        offlineAccess: false,
      });
      configuradoParaId = webClientId;
    }

    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const respuesta = await GoogleSignin.signIn();

    if (isCancelledResponse(respuesta)) {
      return { tipo: 'cancelado' };
    }
    if (!isSuccessResponse(respuesta) || !respuesta.data.idToken) {
      return { tipo: 'error' };
    }

    return {
      tipo: 'exito',
      idToken: respuesta.data.idToken,
      correo: respuesta.data.user.email,
    };
  } catch {
    return { tipo: 'error' };
  }
}
