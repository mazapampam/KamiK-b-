/* ============================================
   Archivo: js/inventario/inventario.js
   Propósito: pantalla de inventario y productos: listado, filtros, KPIs, alta,
   consulta, edición y desactivación, con sus validaciones.

   Usa las ventanas (modales) ya maquetadas en inventario.html, rellenándolas
   con datos reales. Las consultas SQL están en inventarioSQL.js.
   Módulo ES: lo carga main.js (o <script type="module">).
   ============================================ */
import { listo, usuarioActual } from "../database/consultas.js";
import * as BD from "./inventarioSQL.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const moneda = n => "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const monedaTarjeta = n => "$ " + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "$ 1,450.00" -> 1450 · texto vacío o inválido -> NaN
const aNumero = texto => {
  const limpio = String(texto ?? "").replace(/[$\s,]/g, "");
  return limpio === "" ? NaN : Number(limpio);
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = valor => String(valor ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);

const RUTA_IMG = "../assets/img/";
const MSG_INCOMPLETO = "Formulario incompleto. Completa los campos y adjunta una imagen.";
const MSG_CORREGIR = "No se pudo guardar. Corrige los campos marcados en naranja.";
const DISPONIBILIDAD = ["todas", "disponibles", "agotados", "inactivos"];

/* ---------- Funciones de apoyo ---------- */
const $ = (selector, raiz) => (raiz || document).querySelector(selector);
/* Rol real de la sesión (se lee de la BD en iniciar()); mientras no cargue, se usa el del <body>. */
let rolAdmin = null;
const esAdmin = () => (rolAdmin !== null ? rolAdmin : document.body.dataset.rol === "admin");

function nombreArchivo(ruta) { return ruta && !ruta.startsWith("data:") ? ruta.split("/").pop() : (ruta ? "Imagen cargada" : null); }

/* Imagen del producto: se reduce (máx. 640 px) y se guarda dentro de la BD como data URL,
   así se ve sin copiar archivos a assets/img/ y viaja con la copia de localStorage. */
function comprimirImagen(archivo) {
  return new Promise((resolve, reject) => {
    if (!archivo.type.startsWith("image/")) return reject(new Error("tipo"));
    const lector = new FileReader();
    lector.onerror = () => reject(new Error("lectura"));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("imagen"));
      img.onload = () => {
        const escala = Math.min(1, 640 / Math.max(img.width, img.height));
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.round(img.width * escala); lienzo.height = Math.round(img.height * escala);
        const ctx = lienzo.getContext("2d");
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        resolve(lienzo.toDataURL("image/jpeg", 0.8));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

/* Si una imagen no existe o falla, se muestra un marcador en vez del icono roto. */
const MARCADOR_IMG = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#FFE0E6"/><path d="M30 85l22-28 16 18 10-12 12 22z" fill="#D6002B" opacity=".5"/><circle cx="44" cy="40" r="8" fill="#D6002B" opacity=".5"/></svg>');
document.addEventListener("error", e => {
  const el = e.target;
  if (el.tagName === "IMG" && el.matches(".producto-imagen, .modal-imagen") && el.src !== MARCADOR_IMG) el.src = MARCADOR_IMG;
}, true);

/* ---------- Elementos de la página ---------- */
const rejilla = $(".rejilla-productos");
const kpis = document.querySelectorAll(".rejilla-kpis .indicador-numero"); // listados, existencias, agotados
const contador = $(".titulo-listado .texto-ayuda");
const formFiltros = $(".filtros-inventario");
const inputBuscar = $('input[name="buscar"]', formFiltros);
const selDisponibilidad = $('select[name="disponibilidad"]', formFiltros);
const chips = document.querySelectorAll(".chip-categoria");

/* ---------- Estado ---------- */
let productos = [];
let categorias = [];
let actual = null; // producto abierto en alguna ventana
const filtro = { texto: "", disponibilidad: "todas", categoria: null };

/* ---------- Listado, filtros y KPIs ---------- */
function filtrados() {
  const texto = filtro.texto.trim().toLowerCase();
  const nuevos = productos.slice().sort((a, b) => b.id_producto - a.id_producto)
    .slice(0, 4).map(p => p.id_producto);

  return productos.filter(p => {
    if (texto && !(p.nombre + " " + p.codigo_interno + " " + p.codigo_barras).toLowerCase().includes(texto)) return false;
    if (filtro.disponibilidad === "disponibles" && !(p.estado === 1 && p.stock > 0)) return false;
    if (filtro.disponibilidad === "agotados" && !(p.estado === 1 && p.stock === 0)) return false;
    if (filtro.disponibilidad === "inactivos" && p.estado !== 0) return false;
    if (filtro.categoria === "Recién llegados") return nuevos.includes(p.id_producto);
    if (filtro.categoria && p.categoria !== filtro.categoria) return false;
    return true;
  });
}

function tarjetaHtml(p) {
  const inactivo = p.estado === 0;
  const agotado = !inactivo && p.stock === 0;
  const insignia = inactivo ? ["insignia-inactiva", "Inactivo"]
    : agotado ? ["insignia-agotado", "Activo · Agotado"] : ["insignia-disponible", "Disponible"];
  const unidades = p.stock + (p.stock === 1 ? " unidad" : " unidades");
  const src = p.imagen_ruta ? ' src="' + esc(p.imagen_ruta) + '"' : "";
  return '' +
    '<a class="tarjeta-producto" href="#modal-consultar" data-id="' + esc(p.codigo_interno) + '">' +
      '<div class="producto-cabecera">' +
        '<img class="producto-imagen"' + src + ' alt="' + esc(p.nombre) + '">' +
        '<span class="insignia ' + insignia[0] + '">' + insignia[1] + '</span>' +
      '</div>' +
      '<div class="producto-cuerpo">' +
        '<p class="producto-meta">' + esc(p.codigo_interno) + ' · ' + esc(p.categoria || "Sin categoría") + '</p>' +
        '<h3 class="producto-nombre">' + esc(p.nombre) + '</h3>' +
        '<div class="producto-pie">' +
          '<span class="producto-precio">' + monedaTarjeta(p.precio) + '</span>' +
          '<span class="producto-existencias' + (p.stock === 0 ? " texto-peligro" : "") + '">' + unidades + '</span>' +
        '</div>' +
      '</div>' +
    '</a>';
}

function pintar() {
  const lista = filtrados();
  rejilla.innerHTML = lista.length
    ? lista.map(tarjetaHtml).join("")
    : '<p class="texto-ayuda">No hay productos que coincidan con los filtros.</p>';

  kpis[0].textContent = lista.length;
  kpis[1].textContent = lista.reduce((suma, p) => suma + p.stock, 0);
  kpis[2].textContent = lista.filter(p => p.stock === 0).length;
  contador.textContent = lista.length + (lista.length === 1 ? " producto" : " productos");
}

async function recargar() {
  productos = await BD.listarProductos();
  if (actual) actual = productos.find(p => p.id_producto === actual.id_producto) || null;
  pintar();
}

function llenarSelectsDeCategoria() {
  document.querySelectorAll('select[name="categoria"]').forEach(s => {
    const disponibles = s.id === "categoria-nuevo"
      ? categorias.filter(c => !/devolucion|danad/.test(c.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()))
      : categorias;
    s.innerHTML = disponibles.map(c => "<option>" + esc(c.nombre) + "</option>").join("");
  });
}

/* ---------- Ventanas: rellenar con datos ---------- */
function abrir(idModal) { location.hash = idModal; }

function llenarFicha(modal, p) {
  const detalle = $(".modal-detalle", modal);
  const imagen = $(".modal-imagen", detalle);
  if (p.imagen_ruta) imagen.src = p.imagen_ruta; else imagen.removeAttribute("src");
  imagen.alt = p.nombre;

  const linea = p.estado === 0
    ? '<span class="texto-peligro"><strong>Estado: Inactivo &nbsp; Existencias: ' + p.stock + '</strong></span>'
    : "Estado: Activo · " + (p.stock > 0 ? "Disponible" : "Agotado") + " &nbsp; Existencias: " + p.stock;
  $(".modal-datos", detalle).innerHTML =
    '<h3 class="seccion-titulo">' + esc(p.nombre) + '</h3>' +
    '<p><strong>ID interno: ' + esc(p.codigo_interno) + ' · No editable</strong></p>' +
    '<p>Código de barras único<br>' + esc(p.codigo_barras) + '</p>' +
    '<p>' + linea + '</p>' +
    '<p class="producto-precio">Precio de venta (IVA incluido): ' + moneda(p.precio) + '</p>';

  const pCategoria = detalle.nextElementSibling;
  const pDescripcion = pCategoria && pCategoria.nextElementSibling;
  if (pCategoria && pCategoria.tagName === "P") pCategoria.innerHTML = "<strong>" + esc(p.categoria || "Sin categoría") + "</strong>";
  if (pDescripcion && pDescripcion.tagName === "P") pDescripcion.textContent = p.descripcion || "";

  const subtitulo = $(".modal-cabecera .texto-ayuda", modal);
  if (subtitulo) subtitulo.textContent = "Información del catálogo";
}

function llenarEdicion(p) {
  const modal = $("#modal-editar");
  limpiarErrores(modal);
  $("#codigo-editar", modal).value = p.codigo_barras;
  $("#nombre-editar", modal).value = p.nombre;
  $("#descripcion-editar", modal).value = p.descripcion || "";
  $("#precio-editar", modal).value = monedaTarjeta(p.precio);
  $("#categoria-editar", modal).value = p.categoria || "";
  $("#estado-editar", modal).selectedIndex = p.estado === 1 ? 0 : 1;
  $("#imagen-editar", modal).value = "";
  $(".caja-archivo .texto-ayuda", modal).textContent = p.imagen_ruta
    ? nombreArchivo(p.imagen_ruta) + " · Imagen actual conservada"
    : "Sin imagen · selecciona una";
  $(".modal-cabecera + .texto-ayuda", modal).textContent =
    "ID interno: " + p.codigo_interno + " · No editable · * Obligatorios";
  const notaStock = Array.from(modal.querySelectorAll("p.texto-ayuda"))
    .find(x => x.textContent.startsWith("Existencias"));
  if (notaStock) notaStock.textContent = "Existencias: " + p.stock + " · No se modifican desde la ficha del producto.";
}

function prepararAlta() {
  const modal = $("#modal-agregar");
  limpiarErrores(modal);
  modal.querySelectorAll("input[type=text]").forEach(i => { i.value = ""; });
  $("#imagen-nuevo", modal).value = "";
  $("#categoria-nuevo", modal).selectedIndex = 0;
  $("#estado-nuevo", modal).selectedIndex = 0;
  $(".caja-archivo .texto-ayuda", modal).textContent = "JPG o PNG · selecciona al menos una imagen";
}

/* ---------- Validación de formularios ---------- */
function limpiarErrores(modal) {
  modal.querySelectorAll(".entrada.error, .selector.error").forEach(e => e.classList.remove("error"));
  modal.querySelectorAll(".texto-error").forEach(e => e.classList.add("oculto"));
  const alerta = $(".alerta-error", modal);
  if (alerta) alerta.classList.add("oculto");
}

function marcar(elemento, mensaje) {
  elemento.classList.add("error");
  const campo = elemento.closest(".campo");
  const error = campo && campo.querySelector(".texto-error");
  if (error) {
    if (mensaje) error.textContent = mensaje;
    error.classList.remove("oculto");
  }
}

function mostrarAlerta(modal, texto) {
  const alerta = $(".alerta-error", modal);
  alerta.textContent = texto;
  alerta.classList.remove("oculto");
}

// Lee y valida el formulario de alta ("nuevo") o de edición ("editar").
// Devuelve los datos listos para guardar, o null si hay errores (ya marcados).
async function leerFormulario(modal, sufijo, opciones) {
  const idActual = (opciones && opciones.idActual) || 0;
  const imagenActual = (opciones && opciones.imagenActual) || null;
  limpiarErrores(modal);
  const campo = nombre => $("#" + nombre + "-" + sufijo, modal);
  let correcto = true;
  let hayErrorDeDato = false; // código repetido o precio inválido

  const codigo = campo("codigo").value.trim();
  if (!codigo) {
    marcar(campo("codigo"), "Código de barras obligatorio o ya registrado.");
    correcto = false;
  } else if (await BD.codigoBarrasExiste(codigo, idActual)) {
    marcar(campo("codigo"), "Código de barras obligatorio o ya registrado.");
    correcto = false;
    hayErrorDeDato = true;
  }

  const nombre = campo("nombre").value.trim();
  if (!nombre) { marcar(campo("nombre")); correcto = false; }

  const descripcion = campo("descripcion").value.trim();
  if (!descripcion) { marcar(campo("descripcion")); correcto = false; }

  const precio = aNumero(campo("precio").value);
  if (!(precio > 0)) {
    marcar(campo("precio"), "El precio debe ser mayor que 0.");
    correcto = false;
    hayErrorDeDato = true;
  }

  const archivo = campo("imagen").files[0];
  let imagen_ruta = imagenActual;
  if (archivo) {
    try { imagen_ruta = await comprimirImagen(archivo); }
    catch (_) { imagen_ruta = null; }
  }
  if (!imagen_ruta) {
    $(".caja-archivo .texto-error", modal).classList.remove("oculto");
    correcto = false;
  }

  if (!correcto) {
    mostrarAlerta(modal, hayErrorDeDato || sufijo === "editar" ? MSG_CORREGIR : MSG_INCOMPLETO);
    return null;
  }

  const categoria = categorias.find(c => c.nombre === campo("categoria").value);
  return {
    codigo_barras: codigo,
    nombre: nombre,
    descripcion: descripcion,
    precio,
    id_categoria: categoria ? categoria.id_categoria : null,
    estado: campo("estado").selectedIndex === 0 ? 1 : 0,
    imagen_ruta: imagen_ruta
  };
}

/* ---------- Acciones ---------- */
function abrirFicha(codigoInterno) {
  actual = productos.find(p => p.codigo_interno === codigoInterno) || null;
  if (!actual) return;
  const destino = actual.estado === 0 ? "#modal-inactivo" : "#modal-consultar";
  llenarFicha($(destino), actual);
  abrir(destino);
}

async function guardarAlta() {
  if (!esAdmin()) return;
  const modal = $("#modal-agregar");
  const datos = await leerFormulario(modal, "nuevo");
  if (!datos) return;
  try {
    const r = await BD.insertarProducto(datos);
    actual = { id_producto: r.id };
    await recargar();
    llenarFicha($("#modal-consultar-nuevo"), actual);
    abrir("#modal-consultar-nuevo");
  } catch (error) {
    console.error(error);
    mostrarAlerta(modal, "No se pudo guardar el producto. Intenta de nuevo.");
  }
}

async function guardarEdicion() {
  if (!esAdmin() || !actual) return;
  const modal = $("#modal-editar");
  const datos = await leerFormulario(modal, "editar", {
    idActual: actual.id_producto, imagenActual: actual.imagen_ruta
  });
  if (!datos) return;
  try {
    await BD.actualizarProducto(actual.id_producto, datos);
    await recargar();
    llenarFicha($("#modal-cambios-guardados"), actual);
    abrir("#modal-cambios-guardados");
  } catch (error) {
    console.error(error);
    mostrarAlerta(modal, "No se pudo guardar. Intenta de nuevo.");
  }
}

function prepararDesactivar() {
  if (!esAdmin() || !actual) return;
  const modal = $("#modal-desactivar");
  llenarFicha(modal, actual);
  $(".alerta-informacion", modal).textContent =
    "Al confirmar no podrá venderse. Se conservan sus " + actual.stock + " existencias y su historial.";
  abrir("#modal-desactivar");
}

async function confirmarDesactivar() {
  if (!esAdmin() || !actual) return;
  await BD.cambiarEstado(actual.id_producto, 0);
  await recargar();
  llenarFicha($("#modal-inactivo"), actual);
  abrir("#modal-inactivo");
}

async function reactivarProducto() {
  if (!esAdmin() || !actual || Number(actual.estado) !== 0) return;
  const aviso = $(".alerta-informacion", $("#modal-inactivo"));
  try {
    const resultado = await BD.cambiarEstado(actual.id_producto, 1);
    if (!resultado.cambios) throw new Error("La base de datos no modificó el estado del producto.");

    await recargar();
    if (!actual || Number(actual.estado) !== 1) {
      throw new Error("No se confirmó el estado activo del producto en la base de datos.");
    }

    filtro.texto = "";
    inputBuscar.value = "";
    filtro.disponibilidad = "todas";
    selDisponibilidad.selectedIndex = 0;
    filtro.categoria = null;
    chips.forEach(chip => chip.classList.remove("activo"));
    pintar();
    llenarFicha($("#modal-consultar"), actual);
    abrir("#modal-consultar");
  } catch (error) {
    console.error("No se pudo reactivar el producto:", error);
    if (aviso) {
      aviso.classList.remove("alerta-informacion");
      aviso.classList.add("alerta-error");
      aviso.textContent = "No se pudo reactivar el producto. El estado no se confirmó en la base de datos. Intenta de nuevo.";
    }
  }
}

/* ---------- Carrusel de categorías (izquierda / derecha) ---------- */
document.querySelectorAll(".chip-flecha").forEach(boton => {
  boton.addEventListener("click", () => {
    const pista = boton.parentElement.querySelector(".rejilla-chips");
    pista.scrollBy({ left: Number(boton.dataset.dir) * Math.max(200, pista.clientWidth * 0.6), behavior: "smooth" });
  });
});

/* Las flechas solo se muestran cuando las categorías no caben en pantalla. */
function actualizarFlechas() {
  document.querySelectorAll(".carrusel-chips").forEach(c => {
    const pista = c.querySelector(".rejilla-chips");
    c.querySelectorAll(".chip-flecha").forEach(f => { f.hidden = pista.scrollWidth <= pista.clientWidth + 1; });
  });
}
window.addEventListener("resize", actualizarFlechas);
setTimeout(actualizarFlechas, 0);

/* ---------- Eventos ---------- */
formFiltros.addEventListener("submit", e => e.preventDefault());
inputBuscar.addEventListener("input", () => { filtro.texto = inputBuscar.value; pintar(); });
selDisponibilidad.addEventListener("change", () => {
  filtro.disponibilidad = DISPONIBILIDAD[selDisponibilidad.selectedIndex] || "todas";
  pintar();
});

// Al elegir una imagen, se muestra su nombre.
document.addEventListener("change", e => {
  if (e.target.type !== "file") return;
  const archivo = e.target.files[0];
  const caja = e.target.closest(".caja-archivo");
  const texto = caja && caja.querySelector(".texto-ayuda");
  if (archivo && texto) texto.textContent = archivo.name + " · se guardará con el producto";
});

document.addEventListener("click", async e => {
  const controlReactivar = e.target.closest("#reactivar-producto, a[href='#reactivar-producto']");
  if (controlReactivar) {
    e.preventDefault();
    await reactivarProducto();
    return;
  }

  const enlace = e.target.closest("a[href^='#']");
  if (!enlace) return;
  const href = enlace.getAttribute("href");

  // Tarjeta de producto -> ficha
  const tarjeta = enlace.closest(".tarjeta-producto");
  if (tarjeta) { e.preventDefault(); abrirFicha(tarjeta.dataset.id); return; }

  // Chips de categoría (clic otra vez = quitar filtro)
  if (enlace.classList.contains("chip-categoria")) {
    e.preventDefault();
    const nombre = enlace.textContent.trim();
    const activar = filtro.categoria !== nombre;
    chips.forEach(c => c.classList.remove("activo"));
    filtro.categoria = activar ? nombre : null;
    if (activar) enlace.classList.add("activo");
    pintar();
    return;
  }

  // "Consultar producto inactivo" -> filtra los inactivos
  if (enlace.closest(".pie-listado")) {
    e.preventDefault();
    selDisponibilidad.selectedIndex = 3;
    filtro.disponibilidad = "inactivos";
    pintar();
    return;
  }

  // "+ Agregar producto": deja el formulario limpio y abre la ventana
  if (href === "#modal-agregar") { prepararAlta(); return; }

  // Botones principales de las ventanas
  const esAccionPrincipal = enlace.matches(".modal-acciones .boton");
  if (esAccionPrincipal && enlace.closest("#modal-agregar")) { e.preventDefault(); await guardarAlta(); return; }
  if (esAccionPrincipal && enlace.closest("#modal-editar")) { e.preventDefault(); await guardarEdicion(); return; }
  if (esAccionPrincipal && enlace.closest("#modal-desactivar")) { e.preventDefault(); await confirmarDesactivar(); return; }

  // "Editar producto" / "Desactivar" desde la ficha
  if (href === "#modal-editar" || href === "#modal-editar-nuevo") {
    e.preventDefault();
    if (esAdmin() && actual) { llenarEdicion(actual); abrir("#modal-editar"); }
    return;
  }
  if (href === "#modal-desactivar") { e.preventDefault(); prepararDesactivar(); }
});

/* ---------- Inicio ---------- */
async function iniciar() {
  try {
    await listo();
    const usuario = await usuarioActual();
    rolAdmin = Boolean(usuario) && usuario.rol === "Administrador";
    categorias = await BD.listarCategorias();
    llenarSelectsDeCategoria();
    // Enlaces de ejemplo de la maqueta: ya no hacen falta.
    document.querySelectorAll(
      'a[href="#modal-agregar-listo"], a[href="#modal-agregar-incompleto"], a[href="#modal-agregar-duplicado"]'
    ).forEach(a => { if (!a.closest(".modal-acciones")) a.remove(); });
    await recargar();
  } catch (error) {
    console.error(error);
    rejilla.innerHTML = '<p class="texto-error">No se pudo cargar el inventario.</p>';
  }
}
iniciar();
