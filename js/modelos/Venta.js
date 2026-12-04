/* Modelo de venta: carrito + cálculo de totales en el frontend de dominio. */
export class Venta {
  constructor(folio = "", fecha = "", id_usuario = null, ivaPorcentaje = 16) {
    this.folio = folio;
    this.fecha = fecha;
    this.id_usuario = id_usuario;
    this.ivaPorcentaje = Number(ivaPorcentaje);
    this.lineas = [];
    this.subtotal = 0;
    this.iva = 0;
    this.total = 0;
    /* La BD exige: efectivo | tarjeta | transferencia (minúsculas). */
    this.metodo_pago = "efectivo";
    this.monto_recibido = 0;
    this.cambio = 0;
  }

  agregarProducto(producto, cantidad = 1) {
    const linea = this.lineas.find(l => l.id_producto === producto.id_producto);
    if (linea) linea.cantidad += Number(cantidad);
    else this.lineas.push({
      id_producto: producto.id_producto,
      codigo: producto.codigo_barras,
      nombre: producto.nombre,
      cantidad: Number(cantidad),
      precio_unitario: Number(producto.precio),
      subtotal: Number(producto.precio) * Number(cantidad)
    });
    this.calcular();
  }

  calcular() {
    /* El precio guardado ya incluye IVA; aquí solo se desglosa, nunca se vuelve a sumar. */
    const redondear = n => Math.round(n * 100) / 100;
    for (const linea of this.lineas) {
      linea.subtotal = redondear(linea.precio_unitario * linea.cantidad);
    }
    this.total = redondear(this.lineas.reduce((s, l) => s + l.subtotal, 0));
    this.subtotal = redondear(this.total / (1 + this.ivaPorcentaje / 100));
    this.iva = redondear(this.total - this.subtotal);
  }
}
