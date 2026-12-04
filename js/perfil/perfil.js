/* ============================================================
   Perfil: editar nombre y cambiar contraseña del usuario en sesión.
   Reutiliza conexion.js (hashClave/verificarClave) para que la nueva
   contraseña funcione con el login existente.
   ============================================================ */
import { buscarUno, ejecutar, hashClave, verificarClave } from "../database/conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";

const $ = id => document.getElementById(id);
const sesion = () => usuarioSession.cargar();
let recargarAlCerrar = false;
$("modal-ok")?.querySelector(".boton")?.addEventListener("click", evento => {
  if (recargarAlCerrar) { evento.preventDefault(); location.href = location.pathname; location.reload(); }
});

function error(id, texto) { const a = $(id); a.textContent = texto; a.classList.remove("oculto"); }
function limpiar(id) { $(id)?.classList.add("oculto"); }
function exito(titulo, texto) { $("ok-titulo").textContent = titulo; $("ok-texto").textContent = texto; location.hash = "#modal-ok"; }

function pintarDatos() {
  const s = sesion();
  if (!s) return;
  const usuario = $("perfil-usuario");
  if (usuario) usuario.textContent = s.usuario;
}

$("abrir-perfil")?.addEventListener("click", () => {
  limpiar("error-perfil");
  $("perfil-nombre").value = sesion()?.nombre || "";
});

$("guardar-perfil")?.addEventListener("click", () => {
  const s = sesion(); if (!s) return;
  const nombre = $("perfil-nombre").value.trim();
  if (nombre.length < 2) { error("error-perfil", "El nombre es obligatorio (mínimo 2 caracteres)."); return; }
  ejecutar("UPDATE usuarios SET nombre = ? WHERE id_usuario = ?", [nombre, s.id]);
  s.nombre = nombre; s.guardar();
  recargarAlCerrar = true;   // la pantalla se refresca con el nombre nuevo
  exito("Perfil actualizado", "Tu nombre se guardó correctamente.");
});

$("abrir-clave")?.addEventListener("click", () => {
  limpiar("error-clave");
  ["clave-actual", "clave-nueva", "clave-repetir"].forEach(id => { $(id).value = ""; });
});

$("guardar-clave")?.addEventListener("click", () => {
  const s = sesion(); if (!s) return;
  const actual = $("clave-actual").value, nueva = $("clave-nueva").value, repetir = $("clave-repetir").value;
  const fila = buscarUno("SELECT contrasena FROM usuarios WHERE id_usuario = ?", [s.id]);
  if (!actual || !nueva || !repetir) return error("error-clave", "Completa todos los campos.");
  if (!fila || !verificarClave(actual, fila.contrasena)) return error("error-clave", "La contraseña actual no es correcta.");
  if (nueva.length < 8) return error("error-clave", "La nueva contraseña debe tener al menos 8 caracteres.");
  if (nueva !== repetir) return error("error-clave", "La confirmación no coincide con la nueva contraseña.");
  if (nueva === actual) return error("error-clave", "La nueva contraseña debe ser distinta de la actual.");
  ejecutar("UPDATE usuarios SET contrasena = ? WHERE id_usuario = ?", [hashClave(nueva), s.id]);
  exito("Contraseña actualizada", "Usa la nueva contraseña la próxima vez que inicies sesión.");
});

pintarDatos();
