/* ============================================
   Archivo: js/compras/compras.js
   Propósito: pantalla de compras (armar la compra, validar, confirmar).
   ============================================ */
import { listo, usuarioActual } from "../database/consultas.js";
import * as BD from "./comprasSQL.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const moneda = n => "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "$ 1,450.00" -> 1450 · texto vacío o inválido -> NaN
const aNumero = texto => {
  const limpio = String(texto ?? "").replace(/[$\s,]/g, "");
  return limpio === "" ? NaN : Number(limpio);
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escaparHtml = valor => String(valor ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);

const dos = n => String(n).padStart(2, "0");

// Fecha local de hoy: "AAAA-MM-DD"
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};

// Hora local: "HH:MM:SS"
const horaActual = () => {
  const d = new Date();
  return `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
};

// "AAAA-MM-DD" y que sea una fecha real (rechaza 2026-02-31)
function fechaValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = texto.split("-").map(Number);
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

const MSG_VALIDACION = "No se puede confirmar. Proveedor obligatorio, cantidad entera > 0 y costo > $0.00.";

const $ = (selector, raiz = document) => raiz.querySelector(selector);

// Primera rejilla de la página (la compra en curso); la vista "confirmada" va aparte.
const pagina = $("main > .rejilla-con-panel");
const seccion = $("section", pagina);
const panel = $("aside.panel-lateral", pagina);

const inputFolio = $("#folio-nueva");
const inputFecha = $("#fecha-nueva");
const selProveedor = $("#proveedor-nueva");
const inputResponsable = $("#responsable-nueva");
const inputBuscar = $("#buscar-nueva");
const botonAgregar = $(".barra-agregar button", seccion);
const botonOtraLinea = $(":scope > button.boton-secundario", seccion);
const filaEncabezado = $(".tabla thead tr", seccion);
const tbody = $(".tabla tbody", seccion);
const textoResumen = $(".seccion-titulo + .texto-ayuda", seccion);
const lineasResumen = panel.querySelectorAll(".linea-resumen");
const totalImporte = $(".total-compra-importe", panel);
const alertaExito = $(".alerta-exito", panel);
const alertaError = $(".alerta-error", panel);
const botonConfirmar = $("a.boton.boton-ancho", panel);
const botonCancelar = $("a.boton-secundario.boton-ancho", panel);

let catalogo = [];       // productos activos
let proveedores = [];
let lineas = [];         // [{ id_producto, codigo_interno, nombre, cantidad, costo }]  (cantidad/costo: texto tecleado)
let mensajeError = null;
let intento = false;     // ya se intentó confirmar (se marcan los campos con error)
let ocupado = false;     // evita doble confirmación

/* ---------------- Cálculos y validación ---------------- */

const cantidadDe = l => Number(l.cantidad);
const costoDe = l => aNumero(l.costo);
const cantidadValida = l => Number.isInteger(cantidadDe(l)) && cantidadDe(l) > 0;
const costoValido = l => costoDe(l) > 0;
const importeDe = l => (cantidadValida(l) ? cantidadDe(l) : 0) * (costoValido(l) ? costoDe(l) : 0);

function validar() {
  const proveedor = selProveedor.value !== "";
  const hayLineas = lineas.length > 0;
  const lineasOk = lineas.every(l => cantidadValida(l) && costoValido(l));
  return { valido: proveedor && hayLineas && lineasOk };
}

/* ---------------- Pintado ---------------- */

function pintar() {
  if (filaEncabezado.children.length === 5) filaEncabezado.insertAdjacentHTML("beforeend", "<th></th>");

  tbody.innerHTML = lineas.length
    ? lineas.map((l, i) => `
        <tr class="${i % 2 ? "fila-alterna" : ""}" data-id="${escaparHtml(l.codigo_interno)}">
          <td>${escaparHtml(l.codigo_interno)}</td>
          <td>${escaparHtml(l.nombre)}</td>
          <td><input class="entrada${intento && !cantidadValida(l) ? " error" : ""}" style="width:90px" type="number" min="1" step="1"
                     data-campo="cantidad" data-i="${i}" value="${escaparHtml(l.cantidad)}" aria-label="Cantidad"></td>
          <td><input class="entrada${intento && !costoValido(l) ? " error" : ""}" style="width:110px" type="number" min="0.01" step="0.01"
                     data-campo="costo" data-i="${i}" value="${escaparHtml(l.costo)}" aria-label="Costo unitario"></td>
          <td data-importe>${moneda(importeDe(l))}</td>
          <td><button class="boton-enlace" type="button" data-quitar="${i}">Quitar</button></td>
        </tr>`).join("")
    : `<tr><td colspan="6" class="texto-ayuda">Sin productos. Agrega productos por código o nombre.</td></tr>`;

  actualizarResumen();
}

function actualizarResumen() {
  const unidades = lineas.reduce((suma, l) => suma + (cantidadValida(l) ? cantidadDe(l) : 0), 0);
  const subtotal = lineas.reduce((suma, l) => suma + importeDe(l), 0);
  const pendiente = mensajeError === MSG_VALIDACION;
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  textoResumen.textContent = `${plural(lineas.length, "producto", "productos")} · ${plural(unidades, "unidad", "unidades")} por recibir`;
  $("strong", lineasResumen[0]).textContent = lineas.length;
  $("strong", lineasResumen[1]).textContent = unidades;
  $("strong", lineasResumen[2]).textContent = pendiente ? "Pendiente" : moneda(subtotal);
  $("span:last-child", lineasResumen[3]).textContent = moneda(0);
  totalImporte.textContent = pendiente ? "Pendiente" : moneda(subtotal);

  alertaExito.textContent = `Al confirmar, se sumarán ${plural(unidades, "unidad", "unidades")} al inventario.`;
  if (mensajeError) {
    alertaError.textContent = mensajeError;
    alertaError.classList.remove("oculto");
    alertaExito.classList.add("oculto");
  } else {
    alertaError.classList.add("oculto");
    alertaExito.classList.remove("oculto");
  }
  botonConfirmar.textContent = pendiente ? "Corregir datos" : "Confirmar compra";
}

// Si el error era de validación y el usuario ya lo corrigió, se quita.
function revisarCorreccion() {
  if (mensajeError === MSG_VALIDACION && validar().valido) mensajeError = null;
}

/* ---------------- Agregar productos ---------------- */

function resolverProducto(texto) {
  const t = texto.trim().toLowerCase();
  if (!t) return { error: "Escribe un código o nombre de producto." };

  let r = catalogo.filter(p =>
    t === `${p.codigo_interno} · ${p.nombre}`.toLowerCase() ||
    t === p.codigo_interno.toLowerCase() ||
    t === p.codigo_barras);
  if (!r.length) r = catalogo.filter(p => p.nombre.toLowerCase().includes(t) || p.codigo_interno.toLowerCase().includes(t));

  if (!r.length) return { error: "Producto no registrado o inactivo. Solo se pueden comprar productos del catálogo." };
  if (r.length > 1) return { error: `Hay ${r.length} coincidencias. Escribe el código o elige uno de la lista.` };
  return { producto: r[0] };
}

function agregarProducto() {
  const { producto, error } = resolverProducto(inputBuscar.value);
  if (error) { mensajeError = error; actualizarResumen(); return; }

  mensajeError = null;
  const existente = lineas.find(l => l.id_producto === producto.id_producto);
  if (existente) existente.cantidad = Number(existente.cantidad || 0) + 1;
  else lineas.push({
    id_producto: producto.id_producto,
    codigo_interno: producto.codigo_interno,
    nombre: producto.nombre,
    cantidad: 1,
    costo: producto.costo > 0 ? producto.costo.toFixed(2) : ""
  });
  inputBuscar.value = "";
  pintar();
  inputBuscar.focus();
}

/* ---------------- Confirmar ---------------- */

async function confirmar() {
  if (ocupado || botonConfirmar.classList.contains("deshabilitado")) return; // ya confirmada
  intento = true;

  if (!validar().valido) { mensajeError = MSG_VALIDACION; pintar(); return; }
  if (!fechaValida(inputFecha.value.trim())) {
    mensajeError = "Fecha inválida. Usa el formato AAAA-MM-DD.";
    pintar();
    return;
  }

  ocupado = true;
  try {
    const usuario = await usuarioActual();
    if (!usuario) throw new Error("No hay un usuario en sesión.");

    const fechaSolo = inputFecha.value.trim();
    const resultado = await BD.registrarCompra({
      id_proveedor: Number(selProveedor.value),
      id_usuario: usuario.id,
      fecha: `${fechaSolo} ${horaActual()}`,
      lineas: lineas.map(l => ({
        id_producto: l.id_producto, nombre: l.nombre, cantidad: cantidadDe(l), costo: costoDe(l)
      }))
    });

    mostrarConfirmada(resultado, { usuario, fechaSolo, proveedor: selProveedor.selectedOptions[0].textContent });
    botonConfirmar.classList.add("deshabilitado");
    mensajeError = null;
    location.hash = "#compra-confirmada";
  } catch (error) {
    console.error(error);
    mensajeError = "No se pudo registrar la compra. No se modificó el inventario.";
    actualizarResumen();
  } finally {
    ocupado = false;
  }
}

function mostrarConfirmada(r, { usuario, fechaSolo, proveedor }) {
  const vista = $("#compra-confirmada");
  const unidades = r.detalle.reduce((suma, d) => suma + d.cantidad, 0);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  const subtitulo = $(".subtitulo-pagina", vista);
  subtitulo.dataset.folio = r.folio;
  subtitulo.textContent = `${r.folio} · ${fechaSolo} · Responsable: ${usuario.nombre}`;

  $("#folio-conf").value = r.folio;
  $("#fecha-conf").value = fechaSolo;
  $("#responsable-conf").value = usuario.nombre;
  $("#proveedor-conf").innerHTML = `<option>${escaparHtml(proveedor)}</option>`;

  $(".tabla tbody", vista).innerHTML = r.detalle.map((d, i) => `
    <tr class="${i % 2 ? "fila-alterna" : ""}" data-id="${escaparHtml(lineas[i].codigo_interno)}">
      <td>${escaparHtml(lineas[i].codigo_interno)}</td><td>${escaparHtml(d.nombre)}</td>
      <td>${d.cantidad}</td><td>${moneda(d.costo)}</td><td>${moneda(d.subtotal)}</td>
    </tr>`).join("");

  $(".seccion-titulo + .texto-ayuda", vista).textContent =
    `${plural(r.detalle.length, "producto", "productos")} · ${plural(unidades, "unidad", "unidades")} recibidas`;
  const notas = vista.querySelectorAll(".nota-compra");
  if (notas[1]) notas[1].textContent = `Entrada registrada una sola vez · ${plural(unidades, "unidad", "unidades")} recibidas del proveedor.`;

  const resumen = vista.querySelectorAll(".linea-resumen");
  $("strong", resumen[0]).textContent = r.detalle.length;
  $("strong", resumen[1]).textContent = unidades;
  $("strong", resumen[2]).textContent = moneda(r.total);
  $(".total-compra-importe", vista).textContent = moneda(r.total);
  $(".alerta-exito", vista).textContent =
    `Confirmada: +${plural(unidades, "unidad", "unidades")}. ` +
    r.detalle.map(d => `${d.nombre}: ${d.antes} + ${d.cantidad} = ${d.despues}`).join(" · ");

  // La compra ya está registrada: la vista es solo de lectura.
  vista.querySelectorAll("input, select").forEach(el => { el.disabled = true; });
  $(".barra-agregar", vista).style.display = "none";
  const otra = $("section button.boton-secundario", vista);
  if (otra) otra.style.display = "none";
}

/* ---------------- Eventos ---------------- */

tbody.addEventListener("input", e => {
  const campo = e.target.dataset.campo;
  if (!campo) return;
  const linea = lineas[Number(e.target.dataset.i)];
  linea[campo] = e.target.value;
  e.target.classList.remove("error");
  $("[data-importe]", e.target.closest("tr")).textContent = moneda(importeDe(linea));
  revisarCorreccion();
  actualizarResumen();
});

tbody.addEventListener("click", e => {
  const quitar = e.target.closest("[data-quitar]");
  if (!quitar) return;
  lineas.splice(Number(quitar.dataset.quitar), 1);
  revisarCorreccion();
  pintar();
});

selProveedor.addEventListener("change", () => { revisarCorreccion(); actualizarResumen(); });

botonAgregar.addEventListener("click", agregarProducto);
inputBuscar.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); agregarProducto(); } });
botonOtraLinea.addEventListener("click", () => inputBuscar.focus());

botonConfirmar.addEventListener("click", e => { e.preventDefault(); confirmar(); });

botonCancelar.addEventListener("click", e => {
  e.preventDefault();
  if (lineas.length && !window.confirm("¿Descartar la compra en curso?")) return;
  lineas = [];
  mensajeError = null;
  intento = false;
  selProveedor.selectedIndex = 0;
  pintar();
});

/* ---------------- Inicio ---------------- */

async function iniciar() {
  try {
    await listo();
    [proveedores, catalogo] = [await BD.listarProveedores(), await BD.listarProductosActivos()];
    const usuario = await usuarioActual();

    selProveedor.innerHTML = `<option value="">Selecciona un proveedor</option>` +
      proveedores.map(p => `<option value="${p.id_proveedor}">${escaparHtml(p.nombre)}</option>`).join("");

    const lista = document.createElement("datalist");
    lista.id = "lista-productos";
    lista.innerHTML = catalogo.map(p => `<option value="${escaparHtml(p.codigo_interno)} · ${escaparHtml(p.nombre)}"></option>`).join("");
    document.body.appendChild(lista);
    inputBuscar.setAttribute("list", lista.id);

    inputFecha.value = hoy();
    inputResponsable.value = usuario ? usuario.nombre : "";
    inputFolio.value = await BD.siguienteFolio(hoy().slice(0, 4));
    pintar();
  } catch (error) {
    console.error(error);
    mensajeError = "No se pudo cargar la información de compras.";
    actualizarResumen();
  }
}
iniciar();

