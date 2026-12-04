/* ============================================================
   Consultas SQL del login (versión del equipo, corregida).
   Antes: usaba db.exec(sql, params) y variables equivocadas.
   Ahora: consulta parametrizada con prepare/bind + hash.
   ============================================================ */

import { obtenerBD, buscarUno, verificarClave } from "../database/conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";

/* Columnas reales de TU base: id_usuario, nombre, usuario,
   contrasena, rol, estado, fecha_creacion */
export async function validarDatos(usuario, password) {
  obtenerBD();   // main.js ya llamó a inicializarBD()

  const fila = buscarUno(
    `SELECT id_usuario, nombre, usuario, contrasena, rol, estado, fecha_creacion
     FROM usuarios WHERE usuario = ? AND estado = 1`,
    [String(usuario).trim()]
  );

  if (!fila || !verificarClave(password, fila.contrasena)) return false;

  usuarioSession.getInstance().iniciarSesion(
    fila.id_usuario, fila.nombre, fila.usuario, fila.contrasena,
    fila.rol, fila.fecha_creacion
  );
  return true;
}

export function obtenerSesion() {
  return usuarioSession.cargar();
}
