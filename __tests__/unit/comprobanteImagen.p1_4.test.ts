import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockDelete = jest.fn();
const mockCreate = jest.fn();
const mockCopy = jest.fn();
const mockBase64 = jest.fn<() => Promise<string>>();
let mockExists = true;

jest.mock('@/db/baseDatos', () => ({
  obtenerUsuarioIdActivo: () => 'user-a-123',
}));

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///docs', cache: 'file:///cache' },
  Directory: class {
    uri: string;
    exists = mockExists;
    constructor(...parts: unknown[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
    }
    create = mockCreate;
    delete = mockDelete;
    list = () => [];
  },
  File: class {
    uri: string;
    exists = mockExists;
    constructor(...parts: unknown[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
    }
    copy = mockCopy;
    delete = mockDelete;
    base64 = mockBase64;
  },
}));

import {
  limpiarArchivosLocalesUsuario,
  limpiarTemporalesComprobantes,
  persistirComprobanteLocal,
  subirComprobantesPendientes,
} from '@/services/comprobanteImagen.service';

describe('P1.4 — Protección, segregación y limpieza de archivos locales', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockExists = true;
    mockBase64.mockResolvedValue('AAAA');
  });

  it('segrega comprobantes por usuario y elimina copia local solo tras confirmar subida remota', async () => {
    const uri = await persistirComprobanteLocal('ab-1', 'file:///cache/tmp.jpg', 'user-a-123');
    expect(uri).toContain('/comprobantes/user-a-123/ab-1.jpg');

    const db = {
      getAllAsync: jest.fn<(...args: unknown[]) => Promise<unknown[]>>().mockResolvedValue([
        { id: 'ab-1', comprobante_imagen_url: 'file:///docs/comprobantes/user-a-123/ab-1.jpg' },
      ]),
      runAsync: jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(),
    };
    const apiOk = {
      put: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({
        data: { abono: { comprobante_imagen_url: 'https://r2.test/ab-1.jpg' } },
      }),
    };
    await subirComprobantesPendientes(apiOk as never, db as never, 'user-a-123');
    expect(db.runAsync).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledTimes(1);

    // Si falla la subida remota, conserva el archivo local sin borrarlo.
    jest.clearAllMocks();
    const apiFail = {
      put: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockRejectedValue(new Error('offline')),
    };
    await subirComprobantesPendientes(apiFail as never, db as never, 'user-a-123');
    expect(mockDelete).not.toHaveBeenCalled();

    await limpiarArchivosLocalesUsuario('user-a-123');
    expect(mockDelete).toHaveBeenCalledTimes(1);

    await limpiarTemporalesComprobantes();
  });
});
