/* ============================================================
   Consultas SQL del catálogo / inventario.
   El código de barras es un dato operativo; la clave es id_producto.
   ============================================================ */
import { consultar, buscarUno, ejecutar, fechaHora } from "../database/conexion.js";
import { Producto } from "../modelos/Producto.js";

const BASE = `SELECT p.*, c.nombre AS categoria FROM productos p
              LEFT JOIN categorias c ON c.id_categoria = p.id_categoria`;

export function listar(buscar = "", estado = "") {
  const conditions = ["(p.codigo_barras LIKE ? OR p.nombre LIKE ?)"];
  const params = [`%${buscar}%`, `%${buscar}%`];
  if (estado === "1" || estado === "0") {
    conditions.push("p.estado = ?");
    params.push(Number(estado));
  }
  return consultar(
    `${BASE} WHERE ${conditions.join(" AND ")} ORDER BY p.id_producto`, params
  ).map(Producto.desdeFila);
}

export function porId(id) {
  const fila = buscarUno(`${BASE} WHERE p.id_producto = ?`, [id]);
  return fila ? Producto.desdeFila(fila) : null;
}

/* Lo usa el lector de códigos. */
export function porCodigo(codigo) {
  const fila = buscarUno(`${BASE} WHERE p.codigo_barras = ? AND p.estado = 1`, [codigo]);
  return fila ? Producto.desdeFila(fila) : null;
}

export function crear(datos) {
  ejecutar(`INSERT INTO productos
    (codigo_barras, nombre, id_categoria, stock, descripcion, precio, costo,
     imagen_ruta, estado, fecha_creacion)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    datos.codigo_barras, datos.nombre, datos.id_categoria || 1,
    Number(datos.stock), datos.descripcion || "", Number(datos.precio),
    Number(datos.costo), datos.imagen_ruta || "", Number(datos.estado ?? 1), fechaHora()
  ]);
  return porId(buscarUno("SELECT MAX(id_producto) AS id FROM productos").id);
}

export function actualizar(id, datos) {
  ejecutar(`UPDATE productos SET codigo_barras=?, nombre=?, id_categoria=?, stock=?,
            descripcion=?, precio=?, costo=?, estado=? WHERE id_producto=?`, [
    datos.codigo_barras, datos.nombre, datos.id_categoria || 1, Number(datos.stock),
    datos.descripcion || "", Number(datos.precio), Number(datos.costo),
    Number(datos.estado ?? 1), id
  ]);
  return porId(id);
}

export function cambiarEstado(id, estado) {
  ejecutar("UPDATE productos SET estado = ? WHERE id_producto = ?", [estado, id]);
  return porId(id);
}

/* Registrar movimiento. OJO: la BD tiene el trigger
   trg_mi_actualiza_stock, que suma NEW.cantidad al stock.
   Por eso NUNCA hacemos UPDATE de stock a mano: venta = negativo,
   compra/devolución = positivo, y el trigger hace el resto. */
export function movimiento(idProducto, tipo, cantidad, idUsuario, idReferencia = null) {
  consultar(`INSERT INTO movimientos_inventario
    (id_producto, tipo_movimiento, cantidad, fecha, id_referencia, id_usuario)
    VALUES (?, ?, ?, ?, ?, ?)`, [idProducto, tipo, cantidad, fechaHora(), idReferencia, idUsuario]);
}

/* Validar y descontar (se llama dentro de transaccion()). */
export function descontar(id, cantidad, idUsuario, referencia) {
  const producto = porId(id);
  if (!producto || producto.stock < cantidad) {
    throw new Error(`Existencias insuficientes para ${producto?.nombre || id}.`);
  }
  movimiento(id, "venta", -cantidad, idUsuario, referencia);
}

/* Aumentar por compra. */
export function incrementar(id, cantidad, idUsuario, referencia) {
  movimiento(id, "compra", cantidad, idUsuario, referencia);
}

export function kpis() {
  const filas = consultar("SELECT COUNT(*) AS n, COALESCE(SUM(stock),0) AS stock, SUM(estado=1) AS activos FROM productos")[0];
  return { total: filas.n, activos: filas.activos, existencias: filas.stock };
}

/* Para el desplegable emergente mientras se escribe código o nombre. */
export function buscar(texto, limite = 8) {
  return consultar(`SELECT p.*, c.nombre AS categoria FROM productos p
    LEFT JOIN categorias c ON c.id_categoria = p.id_categoria
    WHERE p.estado = 1 AND (p.codigo_barras LIKE ? OR p.nombre LIKE ?)
    ORDER BY p.nombre LIMIT ?`, [`%${texto}%`, `%${texto}%`, limite])
    .map(Producto.desdeFila);
}

export function categorias() {
  return consultar("SELECT id_categoria, nombre FROM categorias WHERE estado = 1 ORDER BY nombre");
}
