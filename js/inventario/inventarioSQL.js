/* ============================================
   Archivo: js/inventario/inventarioSQL.js
   Propósito: consultas SQL de productos e inventario.
   ============================================ */
import { consultar, consultarUno, ejecutar, transaccion } from "../database/consultas.js";

export function listarCategorias() {
  return consultar("SELECT id_categoria, nombre FROM categorias WHERE estado = 1 ORDER BY id_categoria");
}

// Todos los productos (activos e inactivos) con el nombre de su categoría.
export function listarProductos() {
  return consultar(`
    SELECT p.id_producto, p.codigo_interno, p.codigo_barras, p.nombre, p.descripcion,
           p.precio, p.stock, p.imagen_ruta, p.estado, p.id_categoria,
           c.nombre AS categoria
    FROM productos p
    LEFT JOIN categorias c ON c.id_categoria = p.id_categoria
    ORDER BY p.codigo_interno`);
}

// ¿Ya existe ese código de barras en otro producto?
export async function codigoBarrasExiste(codigo, excluirId = 0) {
  const fila = await consultarUno(
    "SELECT 1 AS existe FROM productos WHERE codigo_barras = ? AND id_producto <> ?",
    [codigo, excluirId]
  );
  return fila !== null;
}

// FIG-001, FIG-002, ... (automático e inmutable)
async function siguienteCodigoInterno() {
  const fila = await consultarUno(
    "SELECT MAX(CAST(SUBSTR(codigo_interno, 5) AS INTEGER)) AS n FROM productos WHERE codigo_interno LIKE 'FIG-%'"
  );
  const numero = (fila && fila.n ? fila.n : 0) + 1;
  return "FIG-" + String(numero).padStart(3, "0");
}

// Alta de producto. Las existencias nacen en 0 (suben al confirmar una compra).
export function insertarProducto(p) {
  return transaccion(async () => {
    const codigo_interno = await siguienteCodigoInterno();
    const r = await ejecutar(
      `INSERT INTO productos (codigo_interno, codigo_barras, nombre, descripcion, id_categoria, precio, costo, imagen_ruta, estado)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [codigo_interno, p.codigo_barras, p.nombre, p.descripcion, p.id_categoria, p.precio, p.imagen_ruta, p.estado]
    );
    return { id: r.id, codigo_interno };
  });
}

// Edición: no toca codigo_interno ni stock.
export function actualizarProducto(id, p) {
  return ejecutar(
    `UPDATE productos
     SET codigo_barras = ?, nombre = ?, descripcion = ?, id_categoria = ?, precio = ?, imagen_ruta = ?, estado = ?
     WHERE id_producto = ?`,
    [p.codigo_barras, p.nombre, p.descripcion, p.id_categoria, p.precio, p.imagen_ruta, p.estado, id]
  );
}

export async function cambiarEstado(id, estado) {
  const resultado = await ejecutar("UPDATE productos SET estado = ? WHERE id_producto = ?", [estado, id]);
  if (!resultado.cambios) throw new Error("No se actualizó el estado del producto.");

  const producto = await consultarUno("SELECT estado FROM productos WHERE id_producto = ?", [id]);
  if (!producto || Number(producto.estado) !== Number(estado)) {
    throw new Error("El estado actualizado no se confirmó en la base de datos.");
  }
  return producto;
}
