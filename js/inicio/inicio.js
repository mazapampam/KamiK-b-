/* Pantallas de consulta: sesión, historial y cierre de caja.
   Los filtros consultan SQLite; no hay filas ni totales de ejemplo. */
import { usuarioSession } from "../modelos/UsuarioSesion.js";
import { aPesos as aPesosH } from "../database/conexion.js";
import * as reportesSQL from "../reportes/reportesSQL.js?v=cierre-caja-fecha-20261204";
import * as usuariosSQL from "../comun/usuariosConsulta.js";
import { conectarEscaner } from "../comun/escaner.js";
import { encabezadoTicket, identificacionTicket, detalleTicket, totalesTicket, codigoBarrasTicket, pieTicket, fechaTicket } from "../comun/ticket.js";

const valor = id => document.getElementById(id)?.value?.trim() || "";

function opcionesUsuarios(incluirTodos = true) {
  return (incluirTodos ? '<option value="">Todos</option>' : '') +
    usuariosSQL.listar()
      .map(u => `<option value="${u.usuario}">${u.nombre}</option>`).join("");
}

/* ---------- Historial ---------- */
const escH = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const folioComparable = t => String(t ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const normalizarFolioEscaneado = t => String(t ?? "")
  .replace(/[\u0000-\u001f\u007f]/g, "")
  .trim()
  .replace(/^\]C[0-9]/i, "")
  .trim()
  .toUpperCase();
let seleccionMov = null;

function pintarDetalleMov(tipo, folio) {
  const titulo = document.getElementById("detalle-titulo");
  const cuerpo = document.getElementById("detalle-cuerpo");
  if (!titulo || !cuerpo) return;
  const d = tipo ? reportesSQL.detalleMovimiento(tipo, folio) : null;
  if (!d) {
    titulo.textContent = "Detalle del movimiento";
    cuerpo.innerHTML = '<p class="texto-ayuda">Selecciona un folio de la lista para consultar su detalle.</p>';
    return;
  }
  titulo.textContent = d.titulo;
  cuerpo.innerHTML = `
    <p class="texto-principal" data-folio="${escH(d.folio)}"><strong>${escH(d.folio)}</strong></p>
    <p class="texto-principal">${escH(d.estado)}</p>
    <p class="texto-ayuda detalle-fecha">${escH(d.fecha)}<br>${escH(d.persona)}${d.extra.map(e => "<br>" + escH(e)).join("")}</p>
    <hr class="menu-separador">
    ${d.lineas.map(l => `<p><strong>${escH(l.nombre)}</strong></p>
      <p class="texto-ayuda">${escH(l.codigo)} · ${l.cantidad} × ${aPesosH(l.precio)} = ${aPesosH(l.importe)}</p>`).join("") || '<p class="texto-ayuda">Sin partidas.</p>'}
    ${d.totales.map((t, k) => k === d.totales.length - 1
      ? `<div class="linea-dato linea-detalle"><strong>${escH(t[0])}</strong><strong class="texto-principal">${aPesosH(t[1])}</strong></div>`
      : `<div class="linea-dato linea-detalle"><span class="texto-ayuda">${escH(t[0])}</span><span>${aPesosH(t[1])}</span></div>`).join("")}
    <button class="boton boton-ancho" type="button" id="imprimir-detalle">Reimprimir ticket</button>
    <p class="texto-ayuda">Consulta de solo lectura</p>`;
  document.getElementById("imprimir-detalle")?.addEventListener("click", () => imprimirMovimiento(tipo, d));
}

function imprimirMovimiento(tipo, movimiento) {
  const ticket = document.getElementById("ticket-impresion");
  if (!ticket) throw new Error("No se encontró el área de impresión del ticket.");

  if (movimiento.ticketHtml) {
    ticket.innerHTML = movimiento.ticketHtml;
    ticket.dataset.folio = movimiento.folio;
    imprimirTicketSeleccionado();
    return;
  }

  const titulos = {
    Venta: "TICKET DE VENTA",
    Compra: "TICKET DE COMPRA",
    Devolución: "COMPROBANTE DE DEVOLUCIÓN"
  };
  const tipoTicket = tipo === "Compra" ? "compra" : tipo === "Devolución" ? "devolucion" : "venta";
  const total = movimiento.totales[movimiento.totales.length - 1];
  const campoIdentificacion = texto => {
    const separador = texto.indexOf(":");
    return separador < 0
      ? ["Información", texto]
      : [texto.slice(0, separador), texto.slice(separador + 1).trim()];
  };
  ticket.innerHTML = encabezadoTicket(titulos[tipo]) +
    identificacionTicket([["Folio", movimiento.folio], ["Fecha", fechaTicket(movimiento.fecha)],
      campoIdentificacion(movimiento.persona), ...movimiento.extra.map(campoIdentificacion)]) +
    detalleTicket(movimiento.lineas.map(l => ({
      cantidad: l.cantidad,
      nombre: l.nombre,
      precio: l.precio,
      importe: l.importe
    }))) +
    totalesTicket(movimiento.totales.slice(0, -1), total[0], total[1]) +
    codigoBarrasTicket(movimiento.folio) +
    pieTicket(tipoTicket);
  ticket.dataset.folio = movimiento.folio;

  imprimirTicketSeleccionado();
}

function imprimirTicketSeleccionado() {
  document.body.classList.add("imprimiendo-ticket");
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("imprimiendo-ticket");
  }, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}

function pintarHistorial() {
  const buscar = valor("buscar-mov").toLowerCase();
  const folioBuscar = folioComparable(buscar);
  const filas = reportesSQL.listaMovimientos(valor("desde-mov"), valor("hasta-mov"), valor("tipo-mov"), valor("usuario-mov"))
    .filter(f => !buscar || Object.values(f).some(c => String(c).toLowerCase().includes(buscar)) ||
      (folioBuscar && folioComparable(f.folio).includes(folioBuscar)));

  document.querySelectorAll(".tabla-contenedor tbody").forEach(cuerpo => {
    cuerpo.innerHTML = filas.map(f => `<tr class="fila-clicable${seleccionMov && seleccionMov.folio === f.folio && seleccionMov.tipo === f.tipo ? " fila-seleccionada" : ""}"
        data-tipo="${escH(f.tipo)}" data-folio="${escH(f.folio)}"><td>${escH(f.folio)}</td><td>${escH(f.fecha)}</td><td>${escH(f.tipo)}</td>
        <td>${escH(f.usuario)}</td><td class="texto-derecha">${aPesosH(f.total)}</td></tr>`).join("") ||
      '<tr><td colspan="5">Sin movimientos con esos filtros.</td></tr>';
  });
  const titulo = document.querySelector(".rejilla-con-panel .seccion-titulo");
  if (titulo) titulo.textContent = `${filas.length} ${filas.length === 1 ? "movimiento encontrado" : "movimientos encontrados"}`;
  const pie = document.querySelector(".tabla-pie span");
  if (pie) pie.textContent = filas.length ? `Mostrando 1–${filas.length} de ${filas.length} movimientos` : "Sin movimientos";
  if (!seleccionMov || !filas.some(f => f.folio === seleccionMov.folio && f.tipo === seleccionMov.tipo)) {
    seleccionMov = null;
    pintarDetalleMov(null);
  }
}

function seleccionarMovimiento(fila) {
  if (!fila) return;
  seleccionMov = { tipo: fila.dataset.tipo, folio: fila.dataset.folio };
  document.querySelectorAll(".tabla-contenedor tr.fila-seleccionada").forEach(f => f.classList.remove("fila-seleccionada"));
  fila.classList.add("fila-seleccionada");
  pintarDetalleMov(seleccionMov.tipo, seleccionMov.folio);
}

document.querySelector(".rejilla-con-panel .tabla-contenedor tbody")?.addEventListener("click", e => {
  seleccionarMovimiento(e.target.closest("tr[data-folio]"));
});

function buscarFolioEscaneado(codigo) {
  const campoBusqueda = document.getElementById("buscar-mov");
  if (!campoBusqueda) return;

  const folio = normalizarFolioEscaneado(codigo);
  if (!folio) return;
  campoBusqueda.value = folio;

  /* Un folio escaneado se consulta directamente, sin filtros de fecha o tipo previos. */
  const tipo = document.getElementById("tipo-mov");
  const desde = document.getElementById("desde-mov");
  const hasta = document.getElementById("hasta-mov");
  const usuario = document.getElementById("usuario-mov");
  if (tipo) tipo.value = "Todas";
  if (desde) desde.value = "";
  if (hasta) hasta.value = "";
  if (usuario) usuario.value = "";

  seleccionMov = null;
  pintarHistorial();
  const normalizado = folioComparable(folio);
  const fila = Array.from(document.querySelectorAll(".rejilla-con-panel .tabla-contenedor tbody tr[data-folio]"))
    .find(nodo => folioComparable(nodo.dataset.folio) === normalizado);
  if (fila) {
    campoBusqueda.value = fila.dataset.folio;
    seleccionarMovimiento(fila);
  }
  else {
    const titulo = document.getElementById("detalle-titulo");
    const cuerpo = document.getElementById("detalle-cuerpo");
    if (titulo) titulo.textContent = "Folio no encontrado";
    if (cuerpo) cuerpo.innerHTML = `<p class="texto-ayuda">No se encontró el movimiento ${escH(folio)}. Verifica el ticket e intenta de nuevo.</p>`;
  }

  campoBusqueda.focus();
  campoBusqueda.select();
}

/* ---------- Cierre de caja ---------- */
function pintarCierre() {
  const desde = valor("desde-cc"), hasta = valor("hasta-cc"), cajero = valor("cajero-cc");
  const reporte = reportesSQL.cierreCaja(desde, hasta, cajero);
  const { resumen, filas } = reporte;

  const numeros = document.querySelectorAll(".indicador-numero");
  if (numeros.length) numeros[0].textContent = `$${resumen.entradas}`;
  if (numeros.length > 1) numeros[1].textContent = resumen.operaciones;
  if (numeros.length > 2) numeros[2].textContent = `$${resumen.salidas}`;

  document.querySelectorAll(".tabla-contenedor tbody").forEach(cuerpo => {
    cuerpo.innerHTML = filas.map(f =>
      `<tr><td>${escH(f[0])}</td><td class="texto-derecha">${f[1]}</td>` +
      `<td class="texto-derecha">${escH(f[2])}</td><td class="texto-derecha">${escH(f[3])}</td></tr>`
    ).join("") || '<tr><td colspan="4">Sin movimientos con esos filtros.</td></tr>';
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

function establecerPeriodo(periodo) {
  const desde = document.getElementById("desde-cc");
  const hasta = document.getElementById("hasta-cc");
  if (!desde || !hasta) return;
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (periodo === "semanal") inicio.setDate(inicio.getDate() - 6);
  if (periodo === "mensual") inicio.setDate(1);
  const formato = fecha => `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
  desde.value = formato(inicio);
  hasta.value = formato(hoy);
}

function exportarCierre() {
  const reporte = reportesSQL.cierreCaja(valor("desde-cc"), valor("hasta-cc"), valor("cajero-cc"));
  const escapar = valor => {
    const texto = String(valor ?? "");
    return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const contenido = [reporte.encabezados, ...reporte.filas]
    .map(fila => fila.map(escapar).join(","))
    .join("\r\n");
  const archivo = new Blob(["\uFEFF" + contenido + "\r\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `cierre_caja_${valor("desde-cc") || "inicio"}_${valor("hasta-cc") || "hoy"}.csv`;
  enlace.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    conectarEscaner(document.getElementById("buscar-mov"), codigo => buscarFolioEscaneado(codigo));
  }
  if (esCierre) {
    const sel = document.getElementById("cajero-cc");
    if (sel) sel.innerHTML = opcionesUsuarios();
    establecerPeriodo("diario");
    pintarCierre();
    document.getElementById("exportar-cierre")?.addEventListener("click", exportarCierre);
    document.getElementById("imprimir-cierre")?.addEventListener("click", () => {
      pintarCierre();
      window.print();
    });
    document.querySelectorAll("[data-periodo]").forEach(boton => {
      boton.addEventListener("click", () => {
        establecerPeriodo(boton.dataset.periodo);
        document.querySelectorAll("[data-periodo]").forEach(opcion => opcion.classList.remove("activo"));
        boton.classList.add("activo");
        pintarCierre();
      });
    });
    document.querySelector(".barra-filtros")?.addEventListener("submit", evento => {
      evento.preventDefault();
      pintarCierre();
    });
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
