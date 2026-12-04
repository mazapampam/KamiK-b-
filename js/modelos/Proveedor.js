/* Modelo de proveedor: tabla proveedores. */
export class Proveedor {
  constructor(id_proveedor = null, nombre = "", telefono = "", correo = "",
              direccion = "", estado = 1, fecha_creacion = "") {
    this.id_proveedor = id_proveedor;
    this.nombre = nombre;
    this.telefono = telefono;
    this.correo = correo;
    this.direccion = direccion;
    this.estado = estado;
    this.fecha_creacion = fecha_creacion;
  }
  static desdeFila(fila) {
    return new Proveedor(
      fila.id_proveedor, fila.nombre, fila.telefono, fila.correo,
      fila.direccion, fila.estado, fila.fecha_creacion
    );
  }
}
