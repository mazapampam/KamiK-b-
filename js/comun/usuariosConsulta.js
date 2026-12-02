/* Consultas SQL de Usuarios y roles. Nunca devuelve la contraseña. */
import { consultar, ejecutar, buscarUno, hashClave, fechaHora } from "../database/conexion.js";
import { Usuario } from "../modelos/Usuario.js";

const CAMPOS = "id_usuario, nombre, usuario, rol, estado, fecha_creacion";

export function listar() {
  return consultar(`SELECT ${CAMPOS} FROM usuarios ORDER BY id_usuario`).map(Usuario.desdeFila);
}
export function porId(id) {
  const fila = buscarUno(`SELECT ${CAMPOS} FROM usuarios WHERE id_usuario = ?`, [id]);
  return fila ? Usuario.desdeFila(fila) : null;
}
export function crear({ nombre, usuario, clave, rol, estado = 1 }) {
  ejecutar(`INSERT INTO usuarios (nombre, usuario, contrasena, rol, estado, fecha_creacion)
            VALUES (?, ?, ?, ?, ?, ?)`,
           [nombre, usuario, hashClave(clave), rol, estado, fechaHora()]);
  const id = buscarUno("SELECT MAX(id_usuario) AS id FROM usuarios").id;
  return porId(id);
}
export function actualizar(id, { nombre, rol, clave, estado }) {
  if (clave) {
    ejecutar("UPDATE usuarios SET nombre=?, rol=?, estado=?, contrasena=? WHERE id_usuario=?",
             [nombre, rol, estado, hashClave(clave), id]);
  } else {
    ejecutar("UPDATE usuarios SET nombre=?, rol=?, estado=? WHERE id_usuario=?",
             [nombre, rol, estado, id]);
  }
  return porId(id);
}
export function cambiarEstado(id, estado) {
  ejecutar("UPDATE usuarios SET estado = ? WHERE id_usuario = ?", [estado, id]);
  return porId(id);
}
