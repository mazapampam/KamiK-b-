/* ============================================
   Archivo: js/devoluciones/devoluciones.js
   Propósito: pantalla de devoluciones: busca la venta por folio (tecleado o
   escaneado del código de barras del ticket), valida lo que se puede devolver,
   pide confirmación y muestra el comprobante.

   Usa la página, la ventana #modal-devolucion y las vistas #devolucion-confirmada
   y #comprobante-devolucion ya maquetadas. Las consultas están en devolucionesSQL.js.
   Módulo ES: lo carga main.js (o <script type="module">).
   ============================================ */
import { listo, usuarioActual } from "../database/consultas.js";
import * as BD from "./devolucionesSQL.js";
import { encabezadoTicket, identificacionTicket, detalleTicket, totalesTicket, pieTicket } from "../comun/ticket.js";
import { guardarTicketMovimiento } from "../database/conexion.js";
import { conectarEscaner } from "../comun/escaner.js";
import { imprimirTicketOculto, obtenerTicketImpresion } from "../comun/impresion.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const moneda = n => "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const redondear = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const normalizarFolio = texto => String(texto ?? "")
  .replace(/[\u0000-\u001f\u007f]/g, "")
  .trim()
  .replace(/^\]C[0-9]/i, "")
  .trim()
  .toUpperCase();
const compararFolio = folio => folio.replace(/[^A-Z0-9]/g, "");

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = valor => String(valor ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);

const $ = (selector, raiz) => (raiz || document).querySelector(selector);
const unidades = n => `${n} ${n === 1 ? "unidad" : "unidades"}`;

/* ---------- Elementos de la página (la vista "confirmada" va aparte) ---------- */
const inputFolio = $("#folio-venta");
const seccion = $("main > .rejilla-con-panel > section");
const panel = $("main > .rejilla-con-panel > aside.panel-lateral");
const infoVenta = $("p[data-folio]", seccion);
const tbody = $(".tabla tbody", seccion);
const notaTabla = $(".nota-tabla", seccion);
const pCodigoBarras = Array.from(seccion.querySelectorAll("p.texto-ayuda"))
  .find(p => p.textContent.startsWith("Código de barras"));
const alerta = $(".alerta-error", seccion);
const resumenProducto = $(".resumen-producto", panel);
const idRev = $("#id-rev");
const ventaRev = $("#venta-rev");
const reembolsoRev = $("#reembolso-rev");
const precioRev = $("#precio-rev");
const cantidadRev = $("#cantidad-rev");
const motivoRev = $("#motivo-rev");
const botonRevisar = $("a.boton.boton-ancho", panel);
const resultadoDevolucion = $("#resultado-devolucion");
const mensajeResultado = $("#mensaje-resultado-devolucion");

/* Ticket oculto de impresión: debe colgar de <body> (si el HTML no lo trae o está dentro de <main>, se corrige). */
const obtenerTicket = obtenerTicketImpresion;

/* ---------- Estado ---------- */
let venta = null;        // venta cargada (con sus artículos)
let seleccionado = null; // artículo elegido
let pendiente = null;    // devolución validada, esperando confirmación
let ocupado = false;

const disponibles = item => item.vendidas - item.devueltas;

/* ---------- Avisos ---------- */
function mostrarAlerta(titulo, mensaje) {
  $(".alerta-titulo", alerta).textContent = titulo;
  alerta.querySelector("p:not(.alerta-titulo)").textContent = mensaje;
  alerta.classList.remove("oculto");
}
const ocultarAlerta = () => alerta.classList.add("oculto");
const limpiarMarcas = () => [inputFolio, cantidadRev, motivoRev].forEach(e => e.classList.remove("error"));

// Muestra el error, marca el campo y devuelve null (para usar con "return fallo(...)").
function fallo(titulo, mensaje, campo) {
  mostrarAlerta(titulo, mensaje);
  if (campo) campo.classList.add("error");
  return null;
}

/* ---------- Pintado ---------- */
function filasHtml(v, codigoSeleccionado) {
  return v.items.map(i => `
    <tr class="fila-clicable${i.codigo_interno === codigoSeleccionado ? " fila-seleccionada" : ""}" data-id="${esc(i.codigo_interno)}"
        tabindex="0" title="Haz clic para seleccionar este producto"
        aria-label="Seleccionar ${esc(i.nombre)}. Vendidas: ${i.vendidas}; devueltas: ${i.devueltas}; disponibles: ${disponibles(i)}">
      <td class="producto-nombre">${esc(i.nombre)} · ${i.vendidas}</td>
      <td class="texto-peligro">${i.devueltas}</td>
      <td><strong>${disponibles(i)}</strong></td>
    </tr>`).join("");
}

function textoConteo(item) {
  const d = disponibles(item);
  return `${item.vendidas} ${item.vendidas === 1 ? "vendida" : "vendidas"} · ` +
         `${item.devueltas} ${item.devueltas === 1 ? "devuelta" : "devueltas"} · ` +
         `${d} ${d === 1 ? "disponible" : "disponibles"}`;
}

function vaciarVenta() {
  venta = null;
  seleccionado = null;
  resultadoDevolucion?.classList.add("oculto");
  infoVenta.textContent = "";
  tbody.innerHTML = '<tr><td colspan="3" class="texto-ayuda">Busca una venta por su folio.</td></tr>';
  notaTabla.textContent = "";
  if (pCodigoBarras) pCodigoBarras.textContent = "";
  [idRev, ventaRev, reembolsoRev, precioRev, cantidadRev].forEach(i => { i.value = ""; });
  $(".producto-nombre", resumenProducto).textContent = "—";
  const textos = resumenProducto.querySelectorAll(".texto-ayuda");
  textos[textos.length - 1].textContent = "";
}

function actualizarReembolso() {
  const cantidad = Number(cantidadRev.value);
  const valida = seleccionado && Number.isInteger(cantidad) && cantidad > 0;
  reembolsoRev.value = moneda(valida ? redondear(cantidad * seleccionado.precio) : 0);
}

function seleccionar(codigoInterno) {
  seleccionado = venta.items.find(i => i.codigo_interno === codigoInterno);
  if (!seleccionado) return;
  const d = disponibles(seleccionado);

  tbody.innerHTML = filasHtml(venta, codigoInterno);
  notaTabla.textContent =
    `Máximo = vendidas (${seleccionado.vendidas}) − devueltas previamente (${seleccionado.devueltas}) = ${d}`;
  if (pCodigoBarras) pCodigoBarras.textContent = `Código de barras: ${seleccionado.codigo_barras}`;

  $(".producto-nombre", resumenProducto).textContent = seleccionado.nombre;
  const textos = resumenProducto.querySelectorAll(".texto-ayuda");
  textos[textos.length - 1].textContent = textoConteo(seleccionado);

  idRev.value = seleccionado.codigo_interno;
  ventaRev.value = venta.folio;
  precioRev.value = moneda(seleccionado.precio);
  cantidadRev.max = d;
  cantidadRev.value = d > 0 ? 1 : "";
  actualizarReembolso();
}

/* ---------- Buscar la venta ---------- */
async function cargarVenta(texto) {
  ocultarAlerta();
  limpiarMarcas();
  resultadoDevolucion?.classList.add("oculto");
  const folio = normalizarFolio(texto);

  if (!folio) {
    vaciarVenta();
    fallo("Folio obligatorio", "Escribe el folio de la venta original.", inputFolio);
    return;
  }
  /* Los tickets de compra a proveedor también llevan código de barras (CMP-…), pero no son ventas. */
  if (compararFolio(folio).startsWith("CMP")) {
    vaciarVenta();
    fallo("Folio de compra",
      `${folio} es el folio de una compra a proveedor, no de una venta. Escanea o escribe el folio del ticket de venta (V-…).`,
      inputFolio);
    return;
  }
  let encontrada;
  try {
    encontrada = await BD.buscarVenta(folio);
  } catch (error) {
    console.error(error);
    vaciarVenta();
    fallo("No se pudo consultar", "Ocurrió un error al buscar la venta. Intenta de nuevo.", inputFolio);
    return;
  }
  if (!encontrada || !encontrada.items.length) {
    vaciarVenta();
    fallo("Venta no encontrada",
      `No existe una venta con el folio ${folio}. Verifica el folio e intenta de nuevo. No se restauraron existencias.`,
      inputFolio);
    return;
  }

  venta = encontrada;
  inputFolio.value = venta.folio;
  infoVenta.dataset.folio = venta.folio;
  infoVenta.textContent = `Venta ${venta.folio} · ${venta.fecha.slice(0, 10)} · ${venta.cajero}`;
  const primero = venta.items.find(i => disponibles(i) > 0) || venta.items[0];
  seleccionar(primero.codigo_interno);
}

/* ---------- Validación ---------- */
// Devuelve { cantidad, motivo } o null (con el error ya mostrado).
function validar() {
  ocultarAlerta();
  limpiarMarcas();

  if (!venta || !seleccionado) {
    return fallo("Venta no encontrada", "Primero busca una venta con su folio. No se restauraron existencias.", inputFolio);
  }
  const d = disponibles(seleccionado);
  if (d <= 0) {
    return fallo("Sin unidades disponibles",
      `Todas las unidades de ${seleccionado.nombre} ya fueron devueltas. No se restauraron existencias.`, cantidadRev);
  }
  const texto = cantidadRev.value.trim();
  const cantidad = Number(texto);
  if (texto === "" || !Number.isInteger(cantidad) || cantidad < 1) {
    return fallo("Cantidad inválida", "Escribe una cantidad entera mayor que 0.", cantidadRev);
  }
  if (cantidad > d) {
    return fallo("Cantidad excesiva",
      `Solo puedes devolver hasta ${unidades(d)} de este producto (vendidas ${seleccionado.vendidas} − ` +
      `devueltas previamente ${seleccionado.devueltas}). No se restauraron existencias.`, cantidadRev);
  }
  const motivo = motivoRev.value.trim();
  if (!motivo) {
    return fallo("Devolución incompleta", "Escribe el motivo de la devolución. No se restauraron existencias.", motivoRev);
  }
  return { cantidad, motivo };
}

/* ---------- Ventana de confirmación ---------- */
function llenarModal({ cantidad, motivo }) {
  const modal = $("#modal-devolucion");
  const reembolso = redondear(cantidad * seleccionado.precio);

  $(".modal-cabecera + .texto-ayuda", modal).textContent =
    `Venta ${venta.folio} · ${seleccionado.codigo_interno} · Reembolso ${moneda(reembolso)}`;
  const valores = modal.querySelectorAll(".resumen-devolucion .linea-dato span:last-child");
  valores[0].textContent = seleccionado.nombre;
  valores[1].textContent = unidades(cantidad);
  valores[2].textContent = motivo;
  $(".alerta-error", modal).innerHTML =
    `Solo al confirmar: registra la devolución y restaura ${unidades(cantidad)}.<br>` +
    `Existencias: ${seleccionado.stock} ↘ ${seleccionado.stock + cantidad}. ` +
    `No excede lo vendido (${seleccionado.vendidas}).`;

  pendiente = { item: seleccionado, cantidad, motivo };
}

/* ---------- Confirmar ---------- */
async function confirmar() {
  if (!pendiente || ocupado) return;
  ocupado = true;
  const { item, cantidad, motivo } = pendiente;
  try {
    const usuario = await usuarioActual();
    if (!usuario) throw new Error("No hay un usuario en sesión.");
    const iva = await BD.obtenerIva();

    const registro = await BD.registrarDevolucion({
      id_venta: venta.id_venta,
      id_detalle_venta: item.id_detalle_venta,
      id_usuario: usuario.id,
      cantidad,
      motivo
    });

    venta = await BD.buscarVenta(venta.folio);       // datos ya actualizados
    let ticketListo = false;
    try {
      armarTicketDevolucion({ registro, item, cantidad, motivo, usuario, iva });
      ticketListo = true;
    } catch (errorTicket) {
      console.error("La devolución se guardó, pero falló al armar el comprobante:", errorTicket);
    }
    try {
      mostrarConfirmada({ registro, item, cantidad, motivo, usuario, iva });
    } catch (errorPintado) {
      console.error("La devolución se guardó, pero falló al pintar la vista de confirmación:", errorPintado);
    }
    seleccionar(item.codigo_interno);                // refresca la pantalla de fondo
    mensajeResultado.textContent =
      `${registro.folio} registrada. Se devolvieron ${unidades(cantidad)}; ` +
      `la columna “Devueltas” ya muestra el total actualizado. Inventario: ` +
      `${registro.stock_antes} + ${cantidad} = ${registro.stock_despues} unidades.`;
    resultadoDevolucion.classList.remove("oculto");
    pendiente = null;
    location.hash = "#cerrar";
    if (ticketListo) imprimirTicketOculto();   // sale solo, igual que en Punto de venta
  } catch (error) {
    console.error(error);
    location.hash = "#cerrar";
    mostrarAlerta("No se pudo registrar",
      `${error.message} No se registró la devolución ni se restauraron existencias.`);
  } finally {
    ocupado = false;
  }
}

/* Comprobante (ticket de 58 mm). Se arma aparte y primero: si algo de la vista de
   confirmación fallara, el ticket igualmente queda listo para imprimirse. */
function armarTicketDevolucion({ registro, item, cantidad, motivo, usuario, iva }) {
  const [fecha, horaCompleta] = String(registro.fecha).split(" ");
  const hora = String(horaCompleta || "").slice(0, 5);
  const subtotal = redondear(registro.reembolso / (1 + iva / 100));
  const ivaImporte = redondear(registro.reembolso - subtotal);
  const ticket = obtenerTicket();
  ticket.dataset.folio = registro.folio;
  ticket.innerHTML = encabezadoTicket("DEVOLUCIÓN") +
    identificacionTicket([["Folio", registro.folio], ["Venta original", venta.folio], ["Fecha", `${fecha} ${hora}`.trim()], ["Atendió", usuario.nombre]]) +
    detalleTicket([{ cantidad, nombre: item.nombre, precio: item.precio, importe: registro.reembolso }]) +
    totalesTicket([["Subtotal", subtotal], ["IVA incluido", ivaImporte]], "TOTAL", registro.reembolso) +
    `<p class="ticket-ident"><strong>Motivo:</strong> ${esc(motivo)}<br><strong>Código:</strong> ${esc(item.codigo_barras)}<br><strong>Existencias restauradas:</strong> +${cantidad}</p><hr class="ticket-separador">` +
    pieTicket("devolucion");
  try {
    guardarTicketMovimiento("Devolución", registro.id_devolucion, ticket.innerHTML);
  } catch (error) {
    console.error("[KamiKōbō] No se pudo guardar la copia del comprobante de devolución:", error);
    window.alert("La devolución se guardó, pero no se pudo guardar una copia del comprobante para reimprimirlo.");
  }
}

function mostrarConfirmada({ registro, item, cantidad, motivo, usuario, iva }) {
  const actualizado = venta.items.find(i => i.codigo_interno === item.codigo_interno);
  const [fecha, horaCompleta] = registro.fecha.split(" ");
  const hora = horaCompleta.slice(0, 5);
  const precio = item.precio;

  /* Vista "Devolución confirmada" */
  const vista = $("#devolucion-confirmada");
  const subtitulo = $(".subtitulo-pagina", vista);
  subtitulo.dataset.folio = registro.folio;
  subtitulo.textContent =
    `${registro.folio} registrada · Inventario restaurado: ${registro.stock_antes} + ${cantidad} = ${registro.stock_despues} unidades.`;
  $("#folio-venta-conf", vista).value = venta.folio;
  $(".seccion-titulo + .texto-ayuda", vista).textContent =
    `Venta ${venta.folio} · ${venta.fecha.slice(0, 10)} · ${venta.cajero}`;
  $(".tabla tbody", vista).innerHTML = filasHtml(venta, item.codigo_interno);
  $(".nota-tabla", vista).textContent = disponibles(actualizado) === 0
    ? "Devolución completada · No se puede devolver de nuevo esta unidad."
    : `Devolución registrada · Quedan ${unidades(disponibles(actualizado))} disponibles de este producto.`;

  $(".producto-nombre", vista).textContent = item.nombre;
  const textos = $(".resumen-producto", vista).querySelectorAll(".texto-ayuda");
  textos[textos.length - 1].textContent = textoConteo(actualizado);
  $("#id-conf", vista).value = item.codigo_interno;
  $("#venta-conf", vista).value = venta.folio;
  $("#reembolso-conf", vista).value = moneda(registro.reembolso);
  $("#precio-conf", vista).value = moneda(precio);
  $("#cantidad-conf", vista).value = cantidad;
  $("#motivo-conf", vista).value = motivo;
  vista.querySelectorAll("input, textarea").forEach(c => { c.readOnly = true; });
}

/* ---------- Impresión del comprobante (58 mm) ----------
   Igual que Ventas y Compras: se imprime un ticket oculto, sin abrir ninguna vista previa. */
function imprimirComprobante() {
  if (!imprimirTicketOculto()) {
    mostrarAlerta("No hay comprobante para imprimir", "Confirma una devolución para generar su comprobante.");
  }
}

/* ---------- Eventos ---------- */
inputFolio.addEventListener("change", () => cargarVenta(inputFolio.value));
document.getElementById("buscar-folio")?.addEventListener("click", () => cargarVenta(inputFolio.value));
/* Enter con el campo vacío: avisa que el folio es obligatorio. Con texto, lo atiende el lector (abajo). */
inputFolio.addEventListener("keydown", e => {
  if (e.key === "Enter" && !inputFolio.value.trim()) { e.preventDefault(); cargarVenta(""); }
});
/* Lector de códigos: normaliza el folio del ticket y busca la venta sin Enter. */
conectarEscaner(inputFolio, async codigo => {
  const folio = normalizarFolio(codigo);
  inputFolio.value = folio;
  inputFolio.select();
  await cargarVenta(folio);
  inputFolio.focus();
  inputFolio.select();
});
inputFolio.addEventListener("input", () => inputFolio.classList.remove("error"));

tbody.addEventListener("click", e => {
  const fila = e.target.closest("tr[data-id]");
  if (fila && venta) { ocultarAlerta(); limpiarMarcas(); seleccionar(fila.dataset.id); }
});
tbody.addEventListener("keydown", e => {
  if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches("tr[data-id]")) return;
  e.preventDefault();
  if (venta) { ocultarAlerta(); limpiarMarcas(); seleccionar(e.target.dataset.id); }
});

cantidadRev.addEventListener("input", () => { cantidadRev.classList.remove("error"); actualizarReembolso(); });
motivoRev.addEventListener("input", () => motivoRev.classList.remove("error"));

botonRevisar.addEventListener("click", e => {
  e.preventDefault();
  const datos = validar();
  if (!datos) return;
  llenarModal(datos);
  location.hash = "#modal-devolucion";
});

document.addEventListener("click", async e => {
  const verComprobante = e.target.closest('#abrir-comprobante, #devolucion-confirmada a[href="#comprobante-devolucion"]');
  if (verComprobante) {
    e.preventDefault();            // no navega a ninguna vista previa: imprime directo
    imprimirComprobante();
    return;
  }

  const enlace = e.target.closest("#modal-devolucion .modal-acciones a.boton");
  if (!enlace) return;
  e.preventDefault();
  await confirmar();
});

/* ---------- Inicio ---------- */
async function iniciar() {
  try {
    await listo();
    inputFolio.value = "";      // el folio arranca vacío; se busca con el botón, con Enter o escaneando
    vaciarVenta();
    inputFolio.focus();
  } catch (error) {
    console.error(error);
    mostrarAlerta("No se pudo cargar", "Ocurrió un error al abrir la base de datos.");
  }
}
iniciar();
