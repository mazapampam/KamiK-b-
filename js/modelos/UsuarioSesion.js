/* ============================================================
   Modelo de sesión del usuario autenticado.
   Se guarda en sessionStorage para no pedir contraseña en cada
   pantalla; al cerrar la pestaña se borra.
   ============================================================ */

const CLAVE_SESION = "kamikobo_sesion";

export class usuarioSession {
  static instancia = null;

  constructor(id = null, nombre = "", usuario = "", password = "", rol = "", fecha = "") {
    this.id = id;
    this.nombre = nombre;
    this.usuario = usuario;
    this.password = password;   // NO se guarda en sessionStorage
    this.rol = rol;
    this.fecha = fecha;
  }

  /* Singleton: una sola sesión compartida por todos los módulos. */
  static getInstance() {
    if (!usuarioSession.instancia) usuarioSession.instancia = new usuarioSession();
    return usuarioSession.instancia;
  }

  iniciarSesion(id, nombre, usuario, password, rol, fecha) {
    this.id = id;
    this.nombre = nombre;
    this.usuario = usuario;
    this.password = password;
    this.rol = rol;
    this.fecha = fecha;
    this.guardar();
    return this;
  }

  guardar() {
    const datos = {
      id: this.id, nombre: this.nombre, usuario: this.usuario,
      rol: this.rol, fecha: this.fecha
    };
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify(datos));
    usuarioSession.instancia = this;
  }

  static cargar() {
    const texto = sessionStorage.getItem(CLAVE_SESION);
    if (!texto) return null;
    try {
      const datos = JSON.parse(texto);
      return new usuarioSession(
        datos.id, datos.nombre, datos.usuario, "", datos.rol, datos.fecha
      );
    } catch (_) {
      return null;
    }
  }

  static cerrar() {
    sessionStorage.removeItem(CLAVE_SESION);
    usuarioSession.instancia = null;
  }

  /* Getters (antes getUsuario() devolvía this.Usuario, que no existe). */
  getId() { return this.id; }
  getNombre() { return this.nombre; }
  getUsuario() { return this.usuario; }
  getPassword() { return this.password; }
  getRol() { return this.rol; }
  getFecha() { return this.fecha; }

  esAdministrador() {
    return String(this.rol).toLowerCase().includes("admin");
  }
}
