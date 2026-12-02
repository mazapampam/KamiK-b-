/* Modelo de producto: corresponde a la tabla productos. */
export class Producto {
  constructor(id_producto = null, codigo_barras = "", nombre = "", id_categoria = null,
              stock = 0, descripcion = "", precio = 0, costo = 0,
              imagen_ruta = "", estado = 1, fecha_creacion = "") {
    this.id_producto = id_producto;
    this.codigo_barras = codigo_barras;
    this.nombre = nombre;
    this.id_categoria = id_categoria;
    this.stock = stock;
    this.descripcion = descripcion;
    this.precio = precio;
    this.costo = costo;
    this.imagen_ruta = imagen_ruta;
    this.estado = estado;
    this.fecha_creacion = fecha_creacion;
  }

  /* Convierte una fila de sql.js (getAsObject) en objeto de dominio. */
  static desdeFila(fila) {
    return new Producto(
      fila.id_producto, fila.codigo_barras, fila.nombre, fila.id_categoria,
      fila.stock, fila.descripcion, fila.precio, fila.costo,
      fila.imagen_ruta, fila.estado, fila.fecha_creacion
    );
  }

  get activo() { return Number(this.estado) === 1; }
  get nombreCategoria() { return this.categoria || ""; }
}
