import { obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';

export type ProductoCatalogoLocal = {
  id: string;
  nombre: string;
  precio: number;
  categoria: string | null;
  activo: boolean;
  imagenUrl: string | null;
  stock: number | null;
  stockMinimo: number | null;
  actualizadoEn: string;
};

// RF-39: consulta de solo lectura del catálogo sincronizado desde el portal web.
export async function listarProductosActivosCatalogo(): Promise<ProductoCatalogoLocal[]> {
  const db = await obtenerBaseDatosLocal();
  const usuarioId = await obtenerUsuarioIdActivo();
  const filas = await db.getAllAsync<{
    id: string;
    nombre: string;
    precio: number;
    categoria: string | null;
    activo: number;
    imagen_url: string | null;
    stock: number | null;
    stock_minimo: number | null;
    actualizado_en: string;
  }>(
    `SELECT id, nombre, precio, categoria, activo, imagen_url, stock, stock_minimo, actualizado_en
     FROM productos
     WHERE usuario_id = ? AND activo = 1
     ORDER BY nombre COLLATE NOCASE ASC`,
    usuarioId,
  );

  return filas.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    precio: Number(fila.precio),
    categoria: fila.categoria,
    activo: fila.activo === 1,
    imagenUrl: fila.imagen_url,
    stock: fila.stock === null || fila.stock === undefined ? null : Number(fila.stock),
    stockMinimo:
      fila.stock_minimo === null || fila.stock_minimo === undefined
        ? null
        : Number(fila.stock_minimo),
    actualizadoEn: fila.actualizado_en,
  }));
}
