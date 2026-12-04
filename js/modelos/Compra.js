/* Modelo de compra: encabezado + líneas. */
export class Compra {
  constructor(folio = "", fecha = "", id_proveedor = null, id_usuario = null, total = 0) {
    this.folio = folio;
    this.fecha = fecha;
    this.id_proveedor = id_proveedor;
    this.id_usuario = id_usuario;
    this.total = total;
    this.lineas = [];
  }
  agregarLinea(producto, cantidad, costo) {
    this.lineas.push({
      id_producto: producto.id_producto,
      codigo: producto.codigo_barras,
      nombre: producto.nombre,
      cantidad: Number(cantidad),
      costo_unitario: Number(costo),
      subtotal: Number(cantidad) * Number(costo)
    });
  }
  calcularTotal() {
    this.total = this.lineas.reduce((s, l) => s + l.subtotal, 0);
    return this.total;
  }
}
