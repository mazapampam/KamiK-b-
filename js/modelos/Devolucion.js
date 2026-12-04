/* Modelo de devolución: se asocia a una venta existente. */
export class Devolucion {
  constructor(folio = "", id_venta = null, id_usuario = null, fecha = "", motivo = "") {
    this.folio = folio;
    this.id_venta = id_venta;
    this.id_usuario = id_usuario;
    this.fecha = fecha;
    this.motivo = motivo;
    this.total = 0;
    this.lineas = [];
  }
  agregarLinea(detalleVenta, cantidad) {
    this.lineas.push({
      id_detalle_venta: detalleVenta.id_detalle_venta,
      id_producto: detalleVenta.id_producto,
      codigo: detalleVenta.codigo,
      nombre: detalleVenta.nombre,
      cantidad: Number(cantidad),
      precio_unitario: Number(detalleVenta.precio_unitario),
      subtotal: Number(cantidad) * Number(detalleVenta.precio_unitario)
    });
  }
  calcularTotal() {
    this.total = this.lineas.reduce((s, l) => s + l.subtotal, 0);
    return this.total;
  }
}
