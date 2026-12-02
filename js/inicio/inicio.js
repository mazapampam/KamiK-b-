/* Pantallas de consulta: sesión, historial y cierre de caja.
   Los filtros consultan SQLite; no hay filas ni totales de ejemplo. */
import { usuarioSession } from "../modelos/UsuarioSesion.js";
import * as reportesSQL from "../reportes/reportesSQL.js";
import * as usuariosSQL from "../comun/usuariosConsulta.js";

const valor = id => document.getElementById(id)?.value?.trim() || "";
const filasTabla = filas => filas.map(f =>
  `<tr>${f.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") ||
  `<tr><td colspan="8">Sin movimientos con esos filtros.</td></tr>`;

function opcionesUsuarios(incluirTodos = true) {
  return (incluirTodos ? '<option value="">Todos</option>' : '') +
    usuariosSQL.listar()
      .map(u => `<option value="${u.usuario}">${u.nombre}</option>`).join("");
}

/* ---------- Historial ---------- */
function pintarHistorial() {
  const desde = valor("desde-mov"), hasta = valor("hasta-mov");
  const tipo = valor("tipo-mov"), usuario = valor("usuario-mov");
  const buscar = valor("buscar-mov").toLowerCase();

  let filas = [];
  if (!tipo || tipo === "Todas" || tipo === "Venta") {
    filas.push(...reportesSQL.ventas(desde, hasta, usuario).filas.map(f => ["Venta", ...f]));
  }
  if (!tipo || tipo === "Todas" || tipo === "Compra") {
    filas.push(...reportesSQL.compras(desde, hasta).filas.map(f => ["Compra", ...f]));
  }
  if (!tipo || tipo === "Todas" || tipo === "Devolución") {
    filas.push(...reportesSQL.devoluciones(desde, hasta, usuario).filas.map(f => ["Devolución", ...f]));
  }
  if (buscar) filas = filas.filter(f => f.some(c => String(c).toLowerCase().includes(buscar)));

  document.querySelectorAll(".tabla-contenedor tbody").forEach(cuerpo => {
    cuerpo.innerHTML = filasTabla(filas);
  });
  const cuenta = document.querySelector(".tabla-pie");
  if (cuenta) cuenta.lastElementChild.textContent = `${filas.length} movimientos`;
}

/* ---------- Cierre de caja ---------- */
function pintarCierre() {
  const desde = valor("desde-cc"), hasta = valor("hasta-cc"), cajero = valor("cajero-cc");
  const reporte = reportesSQL.ventas(desde, hasta, cajero);
  const { resumen, filas } = reporte;

  const numeros = document.querySelectorAll(".indicador-numero");
  if (numeros.length) numeros[0].textContent = `$${resumen.facturado}`;
  if (numeros.length > 1) numeros[1].textContent = resumen.tickets;
  if (numeros.length > 2) numeros[2].textContent = `$${resumen.promedio}`;

  document.querySelectorAll(".tabla-contenedor tbody").forEach(cuerpo => {
    cuerpo.innerHTML = filasTabla(filas);
  });

  const parrafos = document.querySelectorAll(".cabecera-impresion p");
  if (parrafos.length >= 3) {
    parrafos[parrafos.length - 1].textContent = `Generado: ${new Date().toLocaleString("es-MX")}`;
    parrafos[parrafos.length - 2].textContent =
      `Periodo: ${desde || "inicio"} a ${hasta || "hoy"} · ${cajero || "Todos los cajeros"}`;
  }
  const descripcion = document.querySelector("p.texto-ayuda.no-imprimir");
  if (descripcion) {
    descripcion.innerHTML = `<span class="logo logo-rojo">KamiKōbō</span> &nbsp; ` +
      `${desde || "inicio"} a ${hasta || "hoy"} · ${cajero || "Todos los cajeros"}`;
  }
  document.querySelectorAll(".firma-responsable, .tabla-pie .firma").forEach(nodo => {
    nodo.textContent = `Responsable: ${sesionNombre()} · Vo. Bo. ____________________`;
  });
}

function sesionNombre() {
  return usuarioSession.cargar()?.nombre || "Administrador";
}

window.addEventListener("kamikobo-listo", () => {
  const sesion = usuarioSession.cargar();
  if (!sesion) return;

  document.querySelectorAll(".pie-sesion span:first-child").forEach(span => {
    span.textContent = `Sesión: ${sesion.nombre} / ${sesion.rol}`;
  });
  document.querySelectorAll(".zona-usuario .icono-usuario").forEach(icono => {
    icono.setAttribute("title", sesion.usuario);
  });
  /* Perfil: el nombre sale de la sesión, no de texto escrito en el HTML. */
  document.querySelectorAll('[data-rol="admin"], [data-rol="operador"]').forEach(nodo => {
    if (nodo.tagName === "SPAN") nodo.textContent = sesion.nombre;
  });

  const esHistorial = location.pathname.endsWith("historial.html");
  const esCierre = location.pathname.endsWith("cierre-caja.html");

  if (esHistorial) {
    const sel = document.getElementById("usuario-mov");
    if (sel) sel.innerHTML = '<option value="">Todos los usuarios</option>' +
      usuariosSQL.listar().map(u => `<option value="${u.usuario}">${u.nombre}</option>`).join("");
    pintarHistorial();
  }
  if (esCierre) {
    const sel = document.getElementById("cajero-cc");
    if (sel) sel.innerHTML = opcionesUsuarios();
    pintarCierre();
  }

  /* Cualquier filtro de estas pantallas vuelve a consultar la BD. */
  document.querySelectorAll("form").forEach(formulario => {
    formulario.addEventListener("submit", evento => evento.preventDefault());
    formulario.querySelectorAll("input, select").forEach(campo => {
      campo.addEventListener("input", () => {
        if (esHistorial) pintarHistorial();
        if (esCierre) pintarCierre();
      });
      campo.addEventListener("change", () => {
        if (esHistorial) pintarHistorial();
        if (esCierre) pintarCierre();
      });
    });
  });

  /* Cerrar sesión desde el menú de usuario. */
  document.querySelectorAll('a[href="login.html"]').forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      usuarioSession.cerrar();
      location.href = "login.html";
    });
  });
});
