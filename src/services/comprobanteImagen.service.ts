import type { AxiosInstance } from 'axios';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { obtenerUsuarioIdActivo } from '@/db/baseDatos';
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

const obtenerCarpetaUsuario = async (usuarioId?: string | null): Promise<Directory> => {
  const resuelto = usuarioId ?? (await obtenerUsuarioIdActivo()) ?? 'anonimo';
  const uid = String(resuelto).replace(/[^a-zA-Z0-9_-]/g, '_');
  return new Directory(Paths.document, 'comprobantes', uid);
};

export async function persistirComprobanteLocal(
  abonoId: string,
  uriTemporal: string,
  usuarioId?: string | null,
): Promise<string> {
  try {
    const carpeta = await obtenerCarpetaUsuario(usuarioId);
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

export async function limpiarArchivosLocalesUsuario(usuarioId: string): Promise<void> {
  try {
    const carpeta = await obtenerCarpetaUsuario(usuarioId);
    if (carpeta.exists) {
      carpeta.delete();
    }
  } catch {
    // Limpieza no bloqueante si el archivo ya fue removido por el sistema.
  }
}

export async function limpiarTemporalesComprobantes(): Promise<void> {
  try {
    const cacheDir = new Directory(Paths.cache);
    if (!cacheDir.exists) return;
    for (const entrada of cacheDir.list()) {
      if (entrada instanceof File && /\.(pdf|jpe?g|png)$/i.test(entrada.name)) {
        try {
          entrada.delete();
        } catch {
          // Ignorar archivos en uso temporal.
        }
      }
    }
  } catch {
    // No interrumpir flujo principal por limpieza de caché.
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
      if (typeof urlRemota === 'string' && /^(https?:\/\/|\/api\/)/i.test(urlRemota.trim())) {
        await db.runAsync(
          'UPDATE abonos SET comprobante_imagen_url = ? WHERE id = ? AND usuario_id = ?',
          urlRemota.trim(),
          fila.id,
          usuarioId,
        );
        // P1.4: elimina copia local innecesaria solo después de confirmar URL remota y actualización SQLite.
        try {
          if (archivo.exists) {
            archivo.delete();
          }
        } catch {
          // Si falla la eliminación inmediata se reintentará en limpieza posterior.
        }
      }
    } catch {
      // Si falla la subida de la imagen, se conserva el archivo local para reintentar.
    }
  }
}
