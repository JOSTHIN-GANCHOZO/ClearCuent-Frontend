import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';

let configuradoParaId: string | null = null;

export type ResultadoSelectorGoogle =
  | { tipo: 'exito'; idToken: string; correo?: string }
  | { tipo: 'cancelado' }
  | { tipo: 'noConfigurado' }
  | { tipo: 'error'; codigo?: string };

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
      console.warn('[google-signin] Respuesta sin idToken:', respuesta.type);
      return { tipo: 'error', codigo: 'sin_id_token' };
    }

    return {
      tipo: 'exito',
      idToken: respuesta.data.idToken,
      correo: respuesta.data.user.email,
    };
  } catch (err) {
    const codigo = isErrorWithCode(err) ? String(err.code) : undefined;
    console.warn('[google-signin] Error nativo:', codigo ?? err);
    return { tipo: 'error', codigo };
  }
}
