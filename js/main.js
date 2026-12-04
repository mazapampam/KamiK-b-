/* ============================================================
   js/main.js
   Código común: inicializa la BD, decide qué módulo cargar y
   controla la sesión. Antes redirigía a "./pages/login.html"
   estando ya en pages/ -> generaba pages/pages/login.html.
   ============================================================ */

import { inicializarBD } from "./database/conexion.js";
import { usuarioSession } from "./modelos/UsuarioSesion.js";
import "./comun/interfaz.js";

/* Ponlo en false si quieres recorrer las pantallas sin iniciar sesión. */
export const EXIGIR_LOGIN = true;

async function iniciarAplicacion() {
  try {
    await inicializarBD();

    const ruta = location.pathname;
    const enLogin = ruta.endsWith("login.html");
    const sesion = usuarioSession.cargar();

    if (enLogin) {
      /* Si ya hay sesión, no se queda en el login. */
      if (sesion) { location.href = "dashboard.html"; return; }
      /* IMPORTANTE: importar el login SIN redirigir antes. */
      await import("./login/login.js");
      return;
    }

    if (EXIGIR_LOGIN && !sesion) {
      /* Estamos en pages/, así que la ruta correcta es login.html. */
      location.href = "login.html";
      return;
    }

    if (sesion) {
      document.body.dataset.rol = sesion.esAdministrador() ? "admin" : "operador";
    }
    /* Módulos de pantalla. Se importan aquí también para que nunca
       queden sin cargar aunque falte la etiqueta <script> en el HTML. */
    await import("./inicio/inicio.js?v=cierre-caja-fecha-20261204");
    if (ruta.endsWith("reportes.html")) await import("./reportes/reportes.js");
    if (ruta.endsWith("inventario.html")) await import("./inventario/inventario.js?v=precio-iva-incluido-20261204");
    if (ruta.endsWith("ventas.html")) await import("./ventas/ventas.js?v=impresion-tickets-20261204b");
    if (ruta.endsWith("compras.html")) await import("./compras/compras.js?v=tickets-sin-modal-20261204");
    if (ruta.endsWith("devoluciones.html")) await import("./devoluciones/devoluciones.js?v=impresion-tickets-20261204b");
    if (ruta.endsWith("perfil.html")) await import("./perfil/perfil.js");
    if (ruta.endsWith("usuarios.html")) await import("./usuarios/usuarios.js");
    window.dispatchEvent(new Event("kamikobo-listo"));
  } catch (error) {
    console.error("[KamiKōbō] No se pudo iniciar la aplicación:", error);
  }
}

iniciarAplicacion();

/* ---------- Ventanas emergentes: bloquear scroll mientras estén abiertas ---------- */
function actualizarVentanaEmergente() {
  const abierta = Boolean(document.querySelector(".modal:target, .vista:target"));
  document.body.classList.toggle("sin-scroll", abierta);
}
window.addEventListener("hashchange", actualizarVentanaEmergente);
document.addEventListener("DOMContentLoaded", actualizarVentanaEmergente);

/* ---------- Permisos de menú ---------- */
const OPCIONES_ADMIN = [
  "inicio", "puntoDeVenta", "inventario", "compras", "devoluciones",
  "historial", "reportes", "usuario"
];
const OPCIONES_OPERADOR = ["inicio", "puntoDeVenta", "inventario", "devoluciones"];

export function menuAdministrador(opcion) {
  return OPCIONES_ADMIN.includes(opcion);
}

export function menuOperador(opcion) {
  return OPCIONES_OPERADOR.includes(opcion);
}

export function cerrarSesion() {
  usuarioSession.cerrar();
  location.href = "login.html";
}
