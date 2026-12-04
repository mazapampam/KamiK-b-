/* ============================================
   Archivo: js/compras/compras.js
   Propósito: pantalla de compras (armar la compra, validar, confirmar).
   ============================================ */
import { listo, usuarioActual } from "../database/consultas.js";
import * as BD from "./comprasSQL.js";
import { conectarEscaner, desviarEscaner } from "../comun/escaner.js";
import { encabezadoTicket, identificacionTicket, detalleTicket, totalesTicket, codigoBarrasTicket, pieTicket, fechaTicket } from "../comun/ticket.js";
import { guardarTicketMovimiento } from "../database/conexion.js";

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

const MSG_VALIDACION = "No se puede confirmar. Proveedor obligatorio, cantidad entera > 0, precio de compra al proveedor > $0.00 y precio de venta > 0 (no menor al precio de compra).";

const $ = (selector, raiz = document) => raiz.querySelector(selector);

// Primera rejilla de la página (la compra en curso); la vista "confirmada" va aparte.
const pagina = $("main > .rejilla-con-panel");
const seccion = $("section", pagina);
const panel = $("aside.panel-lateral", pagina);

const inputFolio = $("#folio-nueva");
const inputFecha = $("#fecha-nueva");
const selProveedor = $("#proveedor-nueva");
const botonQuitarProveedor = $("#quitar-proveedor");
const formularioProveedor = $("#formulario-proveedor");
const nombreProveedorNuevo = $("#nombre-proveedor-nuevo");
const errorProveedorNuevo = $("#error-proveedor-nuevo");
const errorProveedor = $("#error-proveedor");
const mensajeProveedorObligatorio = "Selecciona un proveedor antes de registrar la compra.";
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
let lineas = [];         // [{ id_producto, codigo_interno, nombre, cantidad, costo, precio }] (costo: compra al proveedor; precio: venta con IVA)
let ultimaCompra = null; // datos de la compra confirmada, para el ticket
let cambiosPrecio = [];  // líneas cuyo precio de venta cambia (ventana de confirmación)
let mensajeError = null;
let intento = false;     // ya se intentó confirmar (se marcan los campos con error)
let ocupado = false;     // evita doble confirmación
let proveedorAntesDeOtro = "";

/* ---------------- Cálculos y validación ---------------- */

const cantidadDe = l => Number(l.cantidad);
const costoDe = l => aNumero(l.costo);
const cantidadValida = l => Number.isInteger(cantidadDe(l)) && cantidadDe(l) > 0;
const costoValido = l => costoDe(l) > 0;
const precioDe = l => aNumero(l.precio);
const precioValido = l => precioDe(l) > 0 && (!costoValido(l) || precioDe(l) >= costoDe(l));
const importeDe = l => (cantidadValida(l) ? cantidadDe(l) : 0) * (costoValido(l) ? costoDe(l) : 0);

function validar() {
  const proveedor = Number(selProveedor.value) > 0;     // «Selecciona un proveedor» tiene valor vacío
  const hayLineas = lineas.length > 0;
  const lineasOk = lineas.every(l => l.id_producto && cantidadValida(l) && costoValido(l) && precioValido(l));
  return { valido: proveedor && hayLineas && lineasOk };
}

/* ---------------- Pintado ---------------- */

// El precio capturado ya incluye IVA y es el mismo precio que cobra el punto de venta.
function textoPrecioFinal(l) {
  const precio = precioDe(l);
  return precio > 0 ? `Precio final (IVA incluido): ${moneda(precio)}` : "Captura el precio de venta con IVA incluido.";
}

function pintar() {
  if (filaEncabezado.children.length === 6) filaEncabezado.insertAdjacentHTML("beforeend", "<th></th>");

  tbody.innerHTML = lineas.length
    ? lineas.map((l, i) => `
        <tr class="${i % 2 ? "fila-alterna" : ""}" data-id="${escaparHtml(l.codigo_interno)}">
          ${l.id_producto
            ? `<td>${escaparHtml(l.codigo_interno)}</td><td>${escaparHtml(l.nombre)}</td>`
            : `<td colspan="2"><input class="entrada${intento ? " error" : ""}" type="text" list="lista-productos" data-campo-producto="${i}"
                 placeholder="Escanea o escribe código / nombre del producto" aria-label="Producto de la línea ${i + 1}" autocomplete="off"></td>`}
          <td><input class="entrada${intento && !cantidadValida(l) ? " error" : ""}" style="width:90px" type="number" min="1" step="1"
                     data-campo="cantidad" data-i="${i}" value="${escaparHtml(l.cantidad)}" aria-label="Cantidad"></td>
          <td><input class="entrada${intento && !costoValido(l) ? " error" : ""}" style="width:110px" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00"
                     data-campo="costo" data-i="${i}" value="${escaparHtml(l.costo)}" aria-label="Precio de compra al proveedor por unidad"></td>
          <td><input class="entrada${intento && !precioValido(l) ? " error" : ""}" style="width:110px" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00"
                     data-campo="precio" data-i="${i}" value="${escaparHtml(l.precio)}" aria-label="Precio de venta con IVA incluido">
              <span class="texto-ayuda nota-precio-final" data-final>${textoPrecioFinal(l)}</span></td>
          <td data-importe>${moneda(importeDe(l))}</td>
          <td><button class="boton-enlace" type="button" data-quitar="${i}">Quitar</button></td>
        </tr>`).join("")
    : `<tr><td colspan="7" class="texto-ayuda">Sin productos. Agrega productos por código o nombre.</td></tr>`;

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

function lineaDe(producto) {
  return {
    id_producto: producto.id_producto,
    codigo_interno: producto.codigo_interno,
    nombre: producto.nombre,
    cantidad: 1,
    costo: producto.costo > 0 ? producto.costo.toFixed(2) : "",
    precio: producto.precio > 0 ? producto.precio.toFixed(2) : "",   // precio vigente con IVA
    precioInicial: producto.precio > 0 ? producto.precio.toFixed(2) : ""   // para saber si el usuario lo editó
  };
}

/* «Agregar otro producto»: agrega una fila vacía donde se elige el producto. */
function anadirLinea() {
  const vacia = lineas.findIndex(l => !l.id_producto);
  if (vacia === -1) lineas.push({ id_producto: null, codigo_interno: "", nombre: "", cantidad: 1, costo: "", precio: "", precioInicial: "" });
  mensajeError = null;
  pintar();
  tbody.querySelector("[data-campo-producto]")?.focus();
}

function agregarProducto(texto = inputBuscar.value, esLector = false) {
  const { producto, error } = resolverProducto(texto);
  if (error) {
    mensajeError = error;
    if (!esLector) inputBuscar.value = texto;   // captura manual: conserva lo escrito para corregirlo
    actualizarResumen();
    return;
  }

  mensajeError = null;
  const existente = lineas.find(l => l.id_producto === producto.id_producto);
  if (existente) existente.cantidad = Number(existente.cantidad || 0) + 1;
  else {
    const vacia = lineas.findIndex(l => !l.id_producto);   // ocupa la línea vacía si existe
    if (vacia !== -1) lineas[vacia] = lineaDe(producto); else lineas.push(lineaDe(producto));
  }
  inputBuscar.value = "";
  revisarCorreccion();
  pintar();
  inputBuscar.focus();
}

/* ---------------- Confirmar ---------------- */

async function confirmar() {
  if (ocupado || botonConfirmar.classList.contains("deshabilitado")) return; // ya confirmada
  intento = true;

  const sinProveedor = !(Number(selProveedor.value) > 0);
  selProveedor.classList.toggle("error", sinProveedor);
  $("#error-proveedor")?.classList.toggle("oculto", !sinProveedor);
  if (!validar().valido) {
    mensajeError = sinProveedor ? "Selecciona un proveedor antes de registrar la compra." : MSG_VALIDACION;
    pintar();
    return;
  }
  if (!fechaValida(inputFecha.value.trim())) {
    mensajeError = "Fecha inválida. Usa el formato AAAA-MM-DD.";
    pintar();
    return;
  }

  /* Si el precio de venta de alguna figura cambia respecto al vigente, se pide confirmación antes de registrar. */
  cambiosPrecio = lineas.filter(cambiaPrecio);
  if (cambiosPrecio.length) { mostrarCambioPrecio(); return; }
  await registrar();
}

/* ¿Cambia el precio de venta con IVA respecto al precio vigente? */
function cambiaPrecio(l) {
  const producto = catalogo.find(p => p.id_producto === l.id_producto);
  if (!producto) return false;
  const editado = Math.abs(precioDe(l) - aNumero(l.precioInicial)) >= 0.005;
  return editado && Math.abs(precioDe(l) - Number(producto.precio)) >= 0.005;
}
// Precio de venta (con IVA) que queda en productos.precio al registrar la compra.
function precioFinalDe(l) {
  return cambiaPrecio(l) ? precioDe(l) : Number(catalogo.find(p => p.id_producto === l.id_producto).precio);
}

function mostrarCambioPrecio() {
  $("#lista-cambios-precio").innerHTML = cambiosPrecio.map(l => {
    const vigente = catalogo.find(p => p.id_producto === l.id_producto).precio;
    return `<li><strong>${escaparHtml(l.codigo_interno)} · ${escaparHtml(l.nombre)}</strong><br>
      <span class="precio-viejo">${moneda(vigente)}</span> → <span class="precio-nuevo">${moneda(precioDe(l))}</span>
      <span class="texto-ayuda">(IVA incluido)</span></li>`;
  }).join("");
  location.hash = "#modal-cambio-precio";
}

async function registrar() {
  if (ocupado) return;
  ocupado = true;
  try {
    const usuario = await usuarioActual();
    if (!usuario) throw new Error("No hay un usuario en sesión.");
    if (usuario.rol !== "Administrador") throw new Error("Solo el administrador puede registrar compras.");

    const fechaSolo = inputFecha.value.trim();
    const resultado = await BD.registrarCompra({
      id_proveedor: Number(selProveedor.value),
      id_usuario: usuario.id,
      fecha: `${fechaSolo} ${horaActual()}`,
      lineas: lineas.map(l => ({
        id_producto: l.id_producto, nombre: l.nombre, cantidad: cantidadDe(l), costo: costoDe(l),
        precio: precioFinalDe(l)   // precio de venta con IVA incluido, como se guarda en productos.precio
      }))
    });

    // El catálogo en memoria queda con los precios nuevos.
    resultado.detalle.forEach(d => {
      const p = catalogo.find(x => x.id_producto === d.id_producto);
      if (p) { p.costo = d.costo; p.precio = d.precioNuevo; }
    });

    const proveedor = selProveedor.selectedOptions[0].textContent;
    ultimaCompra = { resultado, usuario, fechaSolo, proveedor };
    mostrarConfirmada(resultado, { usuario, fechaSolo, proveedor });
    botonConfirmar.classList.add("deshabilitado");
    mensajeError = null;
    location.hash = "#compra-confirmada";
  } catch (error) {
    console.error(error);
    mensajeError = error.message === "Solo el administrador puede registrar compras."
      ? error.message
      : "No se pudo registrar la compra. No se modificó el inventario.";
    location.hash = "#cerrar";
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
      <td>${d.cantidad}</td><td>${moneda(d.costo)}</td>
      <td>${moneda(d.precioNuevo)}${d.cambioPrecio ? `<br><span class="texto-ayuda">antes ${moneda(d.precioAntes)}</span>` : ""}</td>
      <td>${moneda(d.subtotal)}</td>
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
    r.detalle.map(d => `${d.nombre}: ${d.antes} + ${d.cantidad} = ${d.despues}`).join(" · ") +
    (r.detalle.some(d => d.cambioPrecio)
      ? " · Precio de venta actualizado: " + r.detalle.filter(d => d.cambioPrecio).map(d => `${d.nombre} ${moneda(d.precioAntes)} → ${moneda(d.precioNuevo)}`).join(", ")
      : "");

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
  if (campo === "precio") $("[data-final]", e.target.closest("tr")).textContent = textoPrecioFinal(linea);
  // Costo y precio se validan juntos (precio >= costo): al cambiar uno se limpia la marca del otro.
  if (campo === "costo" || campo === "precio") e.target.closest("tr").querySelectorAll('[data-campo="costo"], [data-campo="precio"]').forEach(x => x.classList.remove("error"));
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

selProveedor.addEventListener("change", () => {
  if (selProveedor.value === "otro") {
    proveedorAntesDeOtro = String(Number(selProveedor.dataset.seleccionado) > 0 ? selProveedor.dataset.seleccionado : "");
    formularioProveedor.reset();
    errorProveedorNuevo.textContent = "";
    errorProveedorNuevo.classList.add("oculto");
    nombreProveedorNuevo.classList.remove("error");
    location.hash = "#modal-proveedor";
    setTimeout(() => nombreProveedorNuevo.focus(), 0);
    return;
  }
  selProveedor.dataset.seleccionado = selProveedor.value;
  botonQuitarProveedor.disabled = !(Number(selProveedor.value) > 0);
  selProveedor.classList.remove("error");
  errorProveedor.textContent = mensajeProveedorObligatorio;
  errorProveedor.classList.add("oculto");
  if (mensajeError === mensajeProveedorObligatorio && Number(selProveedor.value) > 0) mensajeError = null;
  revisarCorreccion();
  actualizarResumen();
});

botonQuitarProveedor.addEventListener("click", async () => {
  const id = Number(selProveedor.value);
  const proveedor = proveedores.find(p => p.id_proveedor === id);
  if (!proveedor) return;
  const confirmarQuitar = window.confirm(
    `¿Estás seguro de quitar a "${proveedor.nombre}" de la lista de proveedores?\n\n` +
    "El proveedor dejará de aparecer en nuevas compras, pero se conservará en el historial."
  );
  if (!confirmarQuitar) return;

  botonQuitarProveedor.disabled = true;
  try {
    await BD.quitarProveedor(id);
    proveedores = await BD.listarProveedores();
    selProveedor.innerHTML = `<option value="">Selecciona un proveedor</option>` +
      proveedores.map(p => `<option value="${p.id_proveedor}">${escaparHtml(p.nombre)}</option>`).join("") +
      `<option value="otro">Otro…</option>`;
    selProveedor.value = "";
    selProveedor.dispatchEvent(new Event("change"));
  } catch (error) {
    console.error(error);
    errorProveedor.textContent = error.message || "No se pudo quitar el proveedor.";
    errorProveedor.classList.remove("oculto");
  } finally {
    botonQuitarProveedor.disabled = !(Number(selProveedor.value) > 0);
  }
});

function cerrarAltaProveedor() {
  selProveedor.value = proveedorAntesDeOtro;
  selProveedor.dispatchEvent(new Event("change"));
  location.hash = "#cerrar";
}

$("#cancelar-proveedor")?.addEventListener("click", e => {
  e.preventDefault();
  cerrarAltaProveedor();
});
$("#cerrar-proveedor")?.addEventListener("click", e => {
  e.preventDefault();
  cerrarAltaProveedor();
});

formularioProveedor?.addEventListener("submit", async e => {
  e.preventDefault();
  errorProveedorNuevo.textContent = "";
  errorProveedorNuevo.classList.add("oculto");
  nombreProveedorNuevo.classList.remove("error");
  if (!formularioProveedor.reportValidity()) return;
  if (!nombreProveedorNuevo.value.trim()) {
    nombreProveedorNuevo.classList.add("error");
    errorProveedorNuevo.textContent = "Escribe el nombre del proveedor.";
    errorProveedorNuevo.classList.remove("oculto");
    nombreProveedorNuevo.focus();
    return;
  }
  const telefono = $("#telefono-proveedor-nuevo").value.trim();
  const digitosTelefono = telefono.replace(/\D/g, "").length;
  if (telefono && (digitosTelefono < 7 || digitosTelefono > 15)) {
    const campoTelefono = $("#telefono-proveedor-nuevo");
    campoTelefono.classList.add("error");
    errorProveedorNuevo.textContent = "El teléfono debe contener entre 7 y 15 dígitos.";
    errorProveedorNuevo.classList.remove("oculto");
    campoTelefono.focus();
    return;
  }

  const botonGuardar = $("#guardar-proveedor");
  botonGuardar.disabled = true;
  try {
    const id = await BD.crearProveedor({
      nombre: nombreProveedorNuevo.value,
      telefono,
      correo: $("#correo-proveedor-nuevo").value,
      direccion: $("#direccion-proveedor-nuevo").value
    });
    proveedores = await BD.listarProveedores();
    selProveedor.innerHTML = `<option value="">Selecciona un proveedor</option>` +
      proveedores.map(p => `<option value="${p.id_proveedor}">${escaparHtml(p.nombre)}</option>`).join("") +
      `<option value="otro">Otro…</option>`;
    selProveedor.value = String(id);
    selProveedor.dispatchEvent(new Event("change"));
    formularioProveedor.reset();
    location.hash = "#cerrar";
  } catch (error) {
    console.error(error);
    errorProveedorNuevo.textContent = error.message || "No se pudo guardar el proveedor.";
    errorProveedorNuevo.classList.remove("oculto");
  } finally {
    botonGuardar.disabled = false;
  }
});
nombreProveedorNuevo?.addEventListener("input", () => {
  nombreProveedorNuevo.classList.remove("error");
  errorProveedorNuevo.classList.add("oculto");
});
$("#telefono-proveedor-nuevo")?.addEventListener("input", e => {
  e.currentTarget.classList.remove("error");
  errorProveedorNuevo.classList.add("oculto");
});

/* Elegir el producto en una línea vacía (Enter o al salir del campo). */
function resolverLinea(campo) {
  const i = Number(campo.dataset.campoProducto);
  const texto = campo.value.trim();
  if (!texto || lineas[i]?.id_producto) return;
  const { producto, error } = resolverProducto(texto);
  if (error) { mensajeError = error; actualizarResumen(); return; }
  if (lineas.some((l, k) => k !== i && l.id_producto === producto.id_producto)) {
    mensajeError = "Ese producto ya está en la compra. Modifica su cantidad en la línea existente."; actualizarResumen(); return;
  }
  mensajeError = null;
  lineas[i] = lineaDe(producto);
  revisarCorreccion();
  pintar();
}
tbody.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.dataset.campoProducto !== undefined) { e.preventDefault(); resolverLinea(e.target); }
});
tbody.addEventListener("change", e => { if (e.target.dataset.campoProducto !== undefined) resolverLinea(e.target); });

botonAgregar.addEventListener("click", () => agregarProducto(inputBuscar.value));
/* Lector de códigos: agrega solo, sin Enter, y limpia el campo para el siguiente producto. */
conectarEscaner(inputBuscar, (codigo, esLector) => agregarProducto(codigo, esLector));
/* Si el foco quedó en cantidad/costo, el código escaneado no se mezcla con esos campos. */
desviarEscaner(tbody, "input[data-campo]", codigo => agregarProducto(codigo, true));
botonOtraLinea.addEventListener("click", anadirLinea);

botonConfirmar.addEventListener("click", e => { e.preventDefault(); confirmar(); });

/* Ventana «cambio de precio de venta»: Continuar registra la compra y actualiza el precio; Cancelar no registra nada. */
$("#continuar-cambio-precio").addEventListener("click", async () => {
  location.hash = "#cerrar";
  await registrar();
});

/* Ticket de compra (58 mm) con el código de barras del folio CMP-… */
function pintarTicket() {
  if (!ultimaCompra) return;
  const { resultado: r, usuario, proveedor } = ultimaCompra;
  $("#ticket-impresion").innerHTML = encabezadoTicket("TICKET DE COMPRA") +
    identificacionTicket([["Folio", r.folio], ["Fecha", fechaTicket(ultimaCompra.fechaSolo)], ["Proveedor", proveedor], ["Responsable", usuario.nombre]]) +
    detalleTicket(r.detalle.map(d => ({ cantidad: d.cantidad, nombre: d.nombre, precio: d.costo, importe: d.subtotal }))) +
    totalesTicket([["Subtotal", r.total], ["Impuestos", 0]], "TOTAL", r.total) +
    codigoBarrasTicket(r.folio) +
    pieTicket("compra");
  try {
    guardarTicketMovimiento("Compra", r.id_compra, $("#ticket-impresion").innerHTML);
  } catch (error) {
    console.error("[KamiKōbō] No se pudo guardar la copia del ticket de compra:", error);
    window.alert("La compra se guardó, pero no se pudo guardar una copia del ticket para reimprimirlo.");
  }
}
$("#ver-ticket-compra").addEventListener("click", () => {
  pintarTicket();
  imprimirTicket();
});

function imprimirTicket() {
  document.body.classList.add("imprimiendo-ticket");
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("imprimiendo-ticket");
  }, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}

botonCancelar.addEventListener("click", e => {
  e.preventDefault();
  if (lineas.length && !window.confirm("¿Descartar la compra en curso?")) return;
  lineas = [];
  mensajeError = null;
  intento = false;
  selProveedor.selectedIndex = 0;
  selProveedor.dataset.seleccionado = "";
  pintar();
});

/* ---------------- Inicio ---------------- */

async function iniciar() {
  try {
    await listo();
    const usuario = await usuarioActual();
    /* Compras es solo del administrador: el menú ya lo oculta; aquí también se bloquea el acceso directo por URL. */
    if (!usuario || usuario.rol !== "Administrador") { location.replace("dashboard.html"); return; }
    [proveedores, catalogo] = [await BD.listarProveedores(), await BD.listarProductosActivos()];

    selProveedor.innerHTML = `<option value="">Selecciona un proveedor</option>` +
      proveedores.map(p => `<option value="${p.id_proveedor}">${escaparHtml(p.nombre)}</option>`).join("") +
      `<option value="otro">Otro…</option>`;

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
