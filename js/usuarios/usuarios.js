/* ============================================
   Archivo: js/usuarios/usuarios.js
   Propósito: pantalla de usuarios y roles (solo Administrador): lista, alta,
   edición, desactivación y reactivación de cuentas, con sus validaciones.

   Usa las vistas ya maquetadas en usuarios.html (#registrar-usuario,
   #editar-usuario, #desactivar-usuario, #usuario-guardado, #cambios-guardados,
   #usuario-desactivado). Las consultas SQL están en usuariosSQL.js.
   Módulo ES: lo carga main.js (o <script type="module">).
   ============================================ */
import { listo, usuarioActual } from "../database/consultas.js";
import * as BD from "./usuariosSQL.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = valor => String(valor ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);

const CLAVE_OCULTA = "••••••••";   // valor de relleno en "Editar": significa "no cambiar la contraseña"
const ROLES = ["Administrador", "Operador"];
const FORMATO_USUARIO = /^[A-Za-z0-9._-]{3,30}$/;
const PERMISOS = {
  Administrador: "Permisos: gestión de productos, compras, devoluciones y usuarios; reportes y cierre de caja.",
  Operador: "Permisos: ventas y consulta del catálogo. Sin funciones administrativas."
};

const $ = (selector, raiz) => (raiz || document).querySelector(selector);
const esAdmin = () => document.body.dataset.rol === "admin";
const tbody = $(".tabla tbody"); // primera tabla de la página: la lista de usuarios

let usuarios = [];
let sesion = null;        // usuario que inició sesión
let enEdicion = null;     // usuario abierto en "Editar" o "Desactivar"
let seleccionado = null;  // fila resaltada (id_usuario)

/* ---------------- Lista ---------------- */
function pintarTabla() {
  tbody.innerHTML = usuarios.map(u => {
    const propio = sesion && u.id_usuario === sesion.id;
    const activo = u.estado === 1;
    return `
      <tr class="${u.id_usuario === seleccionado ? "fila-seleccionada" : ""}${propio ? "" : " fila-clicable"}" data-id="${esc(u.usuario)}"${propio ? "" : ' title="Clic para editar"'}>
        <td><strong>${esc(u.usuario)}</strong></td>
        <td>${esc(u.nombre)}</td>
        <td>${esc(u.rol)}</td>
        <td><span class="insignia ${activo ? "insignia-activa" : "insignia-inactiva"}">${activo ? "Activa" : "Inactiva"}</span></td>
      </tr>`;
  }).join("");
}

async function recargar() {
  usuarios = await BD.listarUsuarios();
  pintarTabla();
}

const porNombreDeUsuario = nombre => usuarios.find(u => u.usuario === nombre) || null;

/* ---------------- Errores de formulario ---------------- */
function limpiarErrores(vista) {
  vista.querySelectorAll(".entrada.error, .selector.error").forEach(e => e.classList.remove("error"));
  vista.querySelectorAll(".texto-error").forEach(e => e.classList.add("oculto"));
  const alerta = $(".alerta-error", vista);
  if (alerta) alerta.classList.add("oculto");
}

function marcar(elemento, mostrarTexto) {
  elemento.classList.add("error");
  if (mostrarTexto) {
    const campo = elemento.closest(".campo");
    const texto = campo && campo.querySelector(".texto-error");
    if (texto) texto.classList.remove("oculto");
  }
}

// La vista de edición no trae el aviso de error: se crea al primer uso.
function asegurarAlerta(contenedor, antesDe) {
  let alerta = $(".alerta-error", contenedor);
  if (!alerta) {
    alerta = document.createElement("div");
    alerta.className = "alerta alerta-error oculto";
    contenedor.insertBefore(alerta, antesDe || contenedor.firstChild);
  }
  return alerta;
}

function mostrarAlerta(contenedor, texto, antesDe) {
  const alerta = asegurarAlerta(contenedor, antesDe);
  alerta.textContent = texto;
  alerta.classList.remove("oculto");
}

/* ---------------- Validación (alta y edición) ---------------- */
// sufijo: "registrar" | "editar". Devuelve los datos listos o null si hay errores (ya marcados).
async function leerFormulario(vista, sufijo, idActual) {
  const formulario = $("form", vista);
  limpiarErrores(vista);
  const esAlta = sufijo === "registrar";
  const campo = nombre => $(`#${nombre}-${sufijo}-usuario`, vista);

  let incompleto = false;
  let corregir = false;
  let mensaje = null;

  const nombre = campo("nombre").value.trim();
  if (!nombre) { marcar(campo("nombre")); incompleto = true; }

  const usuario = campo("usuario").value.trim();
  if (!usuario) {
    marcar(campo("usuario"));
    incompleto = true;
  } else if (!FORMATO_USUARIO.test(usuario)) {
    marcar(campo("usuario"));
    mensaje = "El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.";
  } else if (await BD.usuarioExiste(usuario, idActual)) {
    marcar(campo("usuario"));
    mensaje = "Ese nombre de usuario ya existe. Elige otro.";
  }

  const claveTexto = campo("clave").value;
  const conservarClave = !esAlta && (claveTexto === CLAVE_OCULTA || claveTexto === "");
  if (!conservarClave) {
    if (!claveTexto) { marcar(campo("clave"), true); incompleto = true; }
    else if (claveTexto.length < 8) { marcar(campo("clave"), true); corregir = true; }
  }

  const rol = campo("rol").value;
  if (!ROLES.includes(rol)) { marcar(campo("rol")); incompleto = true; }

  // Regla de negocio: siempre debe quedar al menos un administrador activo.
  if (!mensaje && !incompleto && !corregir && !esAlta &&
      enEdicion.rol === "Administrador" && enEdicion.estado === 1 && rol !== "Administrador" &&
      (await BD.contarAdministradoresActivos(enEdicion.id_usuario)) === 0) {
    marcar(campo("rol"));
    mensaje = "Debe quedar al menos un administrador activo.";
  }

  if (mensaje || incompleto || corregir) {
    const prefijo = esAlta ? "No se guardó el usuario. " : "No se guardaron los cambios. ";
    const texto = mensaje
      || (incompleto ? "Completa nombre, usuario, contraseña y rol." : "Corrige los campos marcados.");
    mostrarAlerta(formulario, prefijo + texto, $(".rejilla-formulario", formulario));
    return null;
  }
  return { nombre, usuario, rol, clave: conservarClave ? "" : claveTexto };
}

/* ---------------- Alta ---------------- */
function prepararRegistro() {
  const vista = $("#registrar-usuario");
  limpiarErrores(vista);
  vista.querySelectorAll("input").forEach(i => { i.value = ""; });
  $("#rol-registrar-usuario", vista).selectedIndex = 0;
}

async function guardarAlta() {
  if (!esAdmin()) return;
  const vista = $("#registrar-usuario");
  const datos = await leerFormulario(vista, "registrar", 0);
  if (!datos) return;
  try {
    await BD.crearUsuario(datos);
    await recargar();

    const resultado = $("#usuario-guardado");
    const tarjeta = $(".tarjeta", resultado);
    tarjeta.dataset.id = datos.usuario;
    $(".tarjeta-titulo", tarjeta).textContent = `${datos.usuario} · ${datos.nombre}`;
    const textos = tarjeta.querySelectorAll("p");
    textos[0].textContent = `Rol: ${datos.rol} · Estado: Activa`;
    textos[1].textContent = PERMISOS[datos.rol];
    location.hash = "#usuario-guardado";
  } catch (error) {
    console.error(error);
    mostrarAlerta($("form", vista), "No se guardó el usuario. Intenta de nuevo.", $(".rejilla-formulario", vista));
  }
}

/* ---------------- Edición ---------------- */
function prepararEdicion(usuario) {
  enEdicion = usuario;
  const vista = $("#editar-usuario");
  limpiarErrores(vista);
  $("#nombre-editar-usuario", vista).value = usuario.nombre;
  $("#usuario-editar-usuario", vista).value = usuario.usuario;
  $("#clave-editar-usuario", vista).value = CLAVE_OCULTA;
  $("#rol-editar-usuario", vista).innerHTML =
    ROLES.map(r => `<option${r === usuario.rol ? " selected" : ""}>${r}</option>`).join("");
  const estado = $("p strong", vista);
  if (estado) estado.textContent = "Estado de cuenta: " + (usuario.estado === 1 ? "Activa" : "Inactiva");
  const btn = $("#accion-estado", vista);
  if (btn) btn.textContent = usuario.estado === 1 ? "Desactivar cuenta" : "Activar cuenta";
  location.hash = "#editar-usuario";
}

async function guardarEdicion() {
  if (!esAdmin() || !enEdicion) return;
  const vista = $("#editar-usuario");
  const datos = await leerFormulario(vista, "editar", enEdicion.id_usuario);
  if (!datos) return;
  try {
    await BD.actualizarUsuario(enEdicion.id_usuario, datos);
    await recargar();

    const resultado = $("#cambios-guardados");
    const tarjeta = $(".tarjeta", resultado);
    tarjeta.dataset.id = datos.usuario;
    $(".tarjeta-titulo", tarjeta).textContent =
      `${datos.nombre} · ${datos.usuario} · ${datos.rol} · ${enEdicion.estado === 1 ? "Activa" : "Inactiva"}`;
    location.hash = "#cambios-guardados";
  } catch (error) {
    console.error(error);
    mostrarAlerta($("form", vista), "No se guardaron los cambios. Intenta de nuevo.", $(".rejilla-formulario", vista));
  }
}

/* ---------------- Desactivar / activar ---------------- */
function prepararDesactivacion(usuario) {
  enEdicion = usuario;
  const vista = $("#desactivar-usuario");
  const tarjeta = $(".tarjeta", vista);
  const alerta = $(".alerta-error", tarjeta);
  if (alerta) alerta.classList.add("oculto");
  $(".tarjeta-titulo", tarjeta).textContent = `¿Desactivar la cuenta de ${usuario.nombre}?`;
  $("p", tarjeta).innerHTML =
    `Usuario: ${esc(usuario.usuario)} · Rol: ${esc(usuario.rol)}<br>` +
    "No podrá iniciar sesión mientras su cuenta esté inactiva.<br>" +
    "Las ventas y movimientos registrados se conservan.";
  location.hash = "#desactivar-usuario";
}

async function confirmarDesactivacion() {
  if (!esAdmin() || !enEdicion) return;
  const tarjeta = $("#desactivar-usuario .tarjeta");
  const titulo = $(".tarjeta-titulo", tarjeta);

  if (sesion && enEdicion.id_usuario === sesion.id) {
    mostrarAlerta(tarjeta, "No puedes desactivar tu propia cuenta.", titulo.nextSibling);
    return;
  }
  if (enEdicion.rol === "Administrador" && (await BD.contarAdministradoresActivos(enEdicion.id_usuario)) === 0) {
    mostrarAlerta(tarjeta, "No se puede desactivar: debe quedar al menos un administrador activo.", titulo.nextSibling);
    return;
  }

  try {
    await BD.cambiarEstadoUsuario(enEdicion.id_usuario, 0);
    await recargar();
    const fila = $("#usuario-desactivado .tabla tbody");
    fila.innerHTML = `
      <tr class="fila-seleccionada"><td><strong>${esc(enEdicion.usuario)}</strong></td><td>${esc(enEdicion.nombre)}</td>
      <td>${esc(enEdicion.rol)}</td><td class="texto-peligro">Inactiva</td></tr>`;
    location.hash = "#usuario-desactivado";
  } catch (error) {
    console.error(error);
    mostrarAlerta(tarjeta, "No se pudo desactivar la cuenta. Intenta de nuevo.", titulo.nextSibling);
  }
}

async function activar(usuario) {
  if (!esAdmin()) return;
  await BD.cambiarEstadoUsuario(usuario.id_usuario, 1);
  await recargar();
}

/* ---------------- Eventos ---------------- */
/* Sin columna «Acciones»: la fila abre la edición y desde ahí se activa/desactiva. */
tbody.addEventListener("click", e => {
  const fila = e.target.closest("tr.fila-clicable[data-id]");
  const usuarioFila = fila ? porNombreDeUsuario(fila.dataset.id) : null;
  if (usuarioFila && esAdmin()) prepararEdicion(usuarioFila);
});
document.addEventListener("click", async e => {
  const boton = e.target.closest("#accion-estado");
  if (!boton || !enEdicion) return;
  e.preventDefault();
  if (enEdicion.estado === 1) prepararDesactivacion(enEdicion);
  else { await activar(enEdicion); location.hash = "#cerrar"; }
});

// Al entrar a la contraseña con el relleno "••••••••", se limpia para escribir una nueva.
document.addEventListener("focusin", e => {
  if (e.target.id === "clave-editar-usuario" && e.target.value === CLAVE_OCULTA) e.target.value = "";
});
document.addEventListener("focusout", e => {
  if (e.target.id === "clave-editar-usuario" && e.target.value === "") e.target.value = CLAVE_OCULTA;
});

tbody.addEventListener("click", e => {
  if (e.target.closest("a")) return;
  const fila = e.target.closest("tr[data-id]");
  const usuario = fila && porNombreDeUsuario(fila.dataset.id);
  if (!usuario) return;
  seleccionado = usuario.id_usuario;
  pintarTabla();
});

document.addEventListener("click", async e => {
  const enlace = e.target.closest("a[href^='#']");
  if (!enlace) return;
  const href = enlace.getAttribute("href");

  const fila = enlace.closest("tr[data-id]");
  const usuarioFila = fila ? porNombreDeUsuario(fila.dataset.id) : null;
  if (usuarioFila && href === "#editar-usuario") { e.preventDefault(); prepararEdicion(usuarioFila); return; }
  if (usuarioFila && href === "#desactivar-usuario") { e.preventDefault(); prepararDesactivacion(usuarioFila); return; }
  if (usuarioFila && enlace.hasAttribute("data-activar")) { e.preventDefault(); await activar(usuarioFila); return; }

  if (href === "#registrar-usuario") { prepararRegistro(); return; }

  const principal = enlace.matches(".modal-acciones .boton");
  if (principal && enlace.closest("#registrar-usuario")) { e.preventDefault(); await guardarAlta(); return; }
  if (principal && enlace.closest("#editar-usuario")) { e.preventDefault(); await guardarEdicion(); return; }
  if (principal && enlace.closest("#desactivar-usuario")) { e.preventDefault(); await confirmarDesactivacion(); }
});

/* ---------------- Inicio ---------------- */
async function iniciar() {
  if (!esAdmin()) return; // el operador solo ve "Acceso restringido"
  try {
    await listo();
    sesion = await usuarioActual();
    seleccionado = sesion ? sesion.id : null;
    await recargar();
  } catch (error) {
    console.error(error);
    tbody.innerHTML = '<tr><td colspan="4" class="texto-error">No se pudo cargar la lista de usuarios.</td></tr>';
  }
}
iniciar();
