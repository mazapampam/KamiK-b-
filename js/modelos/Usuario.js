/* Modelo de usuario: tabla usuarios (antes tenía un constructor roto). */
export class Usuario {
  constructor(id_usuario = null, nombre = "", usuario = "", contrasena = "",
              rol = "Operador", estado = 1, fecha_creacion = "") {
    this.id_usuario = id_usuario;
    this.nombre = nombre;
    this.usuario = usuario;
    this.contrasena = contrasena;
    this.rol = rol;
    this.estado = estado;
    this.fecha_creacion = fecha_creacion;
  }
  static desdeFila(fila) {
    return new Usuario(
      fila.id_usuario, fila.nombre, fila.usuario, fila.contrasena,
      fila.rol, fila.estado, fila.fecha_creacion
    );
  }
  get esAdmin() { return String(this.rol).toLowerCase().includes("admin"); }
}
