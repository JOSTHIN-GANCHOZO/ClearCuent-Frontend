import type { AxiosInstance } from 'axios';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { obtenerUrlApi } from '@/services/api/configuracionApi';

export function resolverUrlImagenApi(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?|file|content):\/\//i.test(url)) return url;
  if (url.startsWith('/')) {
    try {
      return `${obtenerUrlApi().origin}${url}`;
    } catch {
      return url;
    }
  }
  return url;
}

export async function persistirComprobanteLocal(
  abonoId: string,
  uriTemporal: string,
): Promise<string> {
  try {
    const carpeta = new Directory(Paths.document, 'comprobantes');
    if (!carpeta.exists) {
      carpeta.create({ intermediates: true, idempotent: true });
    }
    const destino = new File(carpeta, `${abonoId}.jpg`);
    if (uriTemporal === destino.uri) return destino.uri;
    const origen = new File(uriTemporal);
    origen.copy(destino);
    return destino.uri;
  } catch {
    return uriTemporal;
  }
}

function detectarMime(uri: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function subirComprobantesPendientes(
  api: AxiosInstance,
  db: SQLiteDatabase,
  usuarioId: string,
): Promise<void> {
  const filas = await db.getAllAsync<{ id: string; comprobante_imagen_url: string }>(
    `SELECT id, comprobante_imagen_url
     FROM abonos
     WHERE usuario_id = ?
       AND estado_sync = 'sincronizado'
       AND comprobante_imagen_url LIKE 'file://%'`,
    usuarioId,
  );
  for (const fila of filas) {
    try {
      const archivo = new File(fila.comprobante_imagen_url);
      if (!archivo.exists) continue;
      const base64 = await archivo.base64();
      if (!base64) continue;
      const respuesta = await api.put<{
        abono?: { comprobante_imagen_url?: string | null };
      }>(`/api/v1/abonos/${fila.id}/comprobante`, {
        mime_type: detectarMime(fila.comprobante_imagen_url),
        contenido_base64: base64,
      });
      const urlRemota = respuesta.data?.abono?.comprobante_imagen_url;
      if (urlRemota) {
        await db.runAsync(
          'UPDATE abonos SET comprobante_imagen_url = ? WHERE id = ? AND usuario_id = ?',
          urlRemota,
          fila.id,
          usuarioId,
        );
      }
    } catch {
      // Si falla la subida de la imagen, se reintentará en la siguiente sincronización.
    }
  }
}
