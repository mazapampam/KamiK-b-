/* ============================================
   Archivo: js/usuarios/usuariosSQL.js
   Propósito: consultas SQL de usuarios y roles.
   Las contraseñas se guardan con sal y hash (hashClave de conexion.js), nunca en texto plano.
   ============================================ */
import { consultar, consultarUno, ejecutar } from "../database/consultas.js";
import { hashClave, verificarClave } from "../database/conexion.js";


export function listarUsuarios() {
  return consultar("SELECT id_usuario, nombre, usuario, rol, estado FROM usuarios ORDER BY id_usuario");
}

// ¿Ya existe ese nombre de usuario (sin distinguir mayúsculas) en otra cuenta?
export async function usuarioExiste(usuario, excluirId = 0) {
  const fila = await consultarUno(
    "SELECT 1 AS existe FROM usuarios WHERE usuario = ? COLLATE NOCASE AND id_usuario <> ?",
    [usuario, excluirId]
  );
  return fila !== null;
}

// Administradores activos, sin contar a `excluirId` (para no dejar el sistema sin administrador).
export async function contarAdministradoresActivos(excluirId = 0) {
  const fila = await consultarUno(
    "SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'Administrador' AND estado = 1 AND id_usuario <> ?",
    [excluirId]
  );
  return fila ? fila.n : 0;
}

// Alta: la cuenta nace activa. Devuelve el id nuevo.
export async function crearUsuario({ nombre, usuario, clave, rol }) {
  const hash = await hashClave(clave);
  const r = await ejecutar(
    "INSERT INTO usuarios (nombre, usuario, contrasena, rol, estado) VALUES (?, ?, ?, ?, 1)",
    [nombre, usuario, hash, rol]
  );
  return r.id;
}

// Edición: si `clave` viene vacía se conserva la contraseña actual.
export async function actualizarUsuario(id, { nombre, usuario, rol, clave }) {
  if (clave) {
    const hash = await hashClave(clave);
    return ejecutar(
      "UPDATE usuarios SET nombre = ?, usuario = ?, rol = ?, contrasena = ? WHERE id_usuario = ?",
      [nombre, usuario, rol, hash, id]
    );
  }
  return ejecutar(
    "UPDATE usuarios SET nombre = ?, usuario = ?, rol = ? WHERE id_usuario = ?",
    [nombre, usuario, rol, id]
  );
}

// 1 = activa, 0 = inactiva (no se borra: se conserva el historial)
export function cambiarEstadoUsuario(id, estado) {
  return ejecutar("UPDATE usuarios SET estado = ? WHERE id_usuario = ?", [estado, id]);
}

// Para el login: devuelve la cuenta ACTIVA si usuario y contraseña coinciden, o null.
export async function validarCredenciales(usuario, clave) {
  const cuenta = await consultarUno(
    `SELECT id_usuario AS id, nombre, rol, contrasena FROM usuarios
     WHERE usuario = ? COLLATE NOCASE AND estado = 1`,
    [usuario]
  );
  if (!cuenta || !verificarClave(clave, cuenta.contrasena)) return null;
  return { id: cuenta.id, nombre: cuenta.nombre, rol: cuenta.rol };
}
