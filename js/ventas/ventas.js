/* ============================================================
   Punto de venta: el buscador muestra coincidencias en un div
   emergente; al elegir (o dar Enter) se agrega al carrito.
   La confirmación guarda y descuenta stock en transacción.
   ============================================================ */
import { Venta } from "../modelos/Venta.js";
import * as inventarioSQL from "../comun/productosConsulta.js";
import * as ventasSQL from "./ventasSQL.js";
import { aPesos, fechaHora, guardarTicketMovimiento } from "../database/conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";
import { conectarBuscador } from "../comun/buscador.js";
import { conectarEscaner } from "../comun/escaner.js";
import { imprimirTicketOculto, obtenerTicketImpresion } from "../comun/impresion.js";
import { encabezadoTicket, identificacionTicket, detalleTicket, totalesTicket, codigoBarrasTicket, pieTicket, fechaTicket } from "../comun/ticket.js";

let venta = null;
let buscador = null;

function nuevaVenta() {
  venta = new Venta("", fechaHora(), null, ventasSQL.ivaPorcentaje());
  return venta;
}

function pintar() {
  const contenedor = document.querySelector(".lineas-carrito");
  if (!contenedor) return;
  contenedor.innerHTML = venta.lineas.length
    ? venta.lineas.map(l => `
        <div class="linea-venta" data-id="${l.codigo}">
          <div class="linea-venta-cabecera"><strong>${l.nombre}</strong>
            <a class="boton-enlace" href="#cerrar" aria-label="Quitar ${l.nombre}">Quitar</a></div>
          <p class="texto-ayuda">${l.codigo} · ${l.cantidad} × $${aPesos(l.precio_unitario)}</p>
          <div class="control-cantidad">
            <button class="boton-secundario boton-cantidad" type="button" data-accion="menos">−</button>
            <span class="cantidad-actual">${l.cantidad}</span>
            <button class="boton-secundario boton-cantidad" type="button" data-accion="mas">+</button>
          </div>
          <div class="linea-dato"><span class="texto-ayuda">Importe MXN</span>
            <strong>${aPesos(l.subtotal)}</strong></div>
        </div>`).join("")
    : '<p class="mensaje-vacio">Tu carrito está vacío.<br>Agrega un producto activo para continuar.</p>';

  contenedor.querySelectorAll("[data-accion]").forEach(boton => {
    boton.addEventListener("click", () => {
      const codigo = boton.closest(".linea-venta")?.dataset.id;
      const linea = venta.lineas.find(l => l.codigo === codigo);
      if (!linea) return;
      if (boton.dataset.accion === "mas") {
        const stock = inventarioSQL.porCodigo(linea.codigo)?.stock ?? Infinity;
        if (linea.cantidad + 1 > stock) { location.hash = "#error-existencias"; return; }
      }
      linea.cantidad += boton.dataset.accion === "mas" ? 1 : -1;
      if (linea.cantidad < 1) venta.lineas = venta.lineas.filter(l => l !== linea);
      venta.calcular();
      pintar();
    });
  });
  contenedor.querySelectorAll(".boton-enlace").forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      const codigo = enlace.closest(".linea-venta")?.dataset.id;
      venta.lineas = venta.lineas.filter(l => l.codigo !== codigo);
      venta.calcular();
      pintar();
    });
  });

  /* "Artículos" solo se muestra mientras haya algo en el carrito. */
  if (!venta.lineas.length) {
    document.getElementById("resultados-producto")?.replaceChildren();
    document.getElementById("seccion-articulos")?.classList.add("oculto");
  }
  const conteo = document.querySelector(".conteo-articulos");
  if (conteo) conteo.textContent = `${venta.lineas.length} artículo${venta.lineas.length === 1 ? "" : "s"}`;
  const total = document.querySelector(".total-venta-importe");
  if (total) total.textContent = aPesos(venta.total);
}

/* Tabla "Artículos": producto encontrado, leído de la BD. */
function mostrarProducto(producto) {
  const cuerpo = document.getElementById("resultados-producto");
  if (!cuerpo) return;
  document.getElementById("seccion-articulos")?.classList.remove("oculto");
  cuerpo.innerHTML = `
    <tr>
      <td><div class="fila">
        <div class="producto-imagen miniatura-producto" role="img" aria-label="${producto.nombre}"></div>
        <div><p class="producto-nombre">${producto.nombre}</p>
          <p class="producto-meta">${producto.codigo_barras} · ${producto.activo ? "Activo" : "Inactivo"}</p>
          <p class="producto-meta">Disponibles: <strong>${producto.stock}</strong></p></div>
      </div></td>
      <td class="texto-derecha producto-precio" data-id="${producto.codigo_barras}">$${aPesos(producto.precio)}</td>
    </tr>`;
}

/* Código exacto o, si no existe, nombre con una única coincidencia. */
function resolver(texto) {
  const t = String(texto).trim();
  if (!t) return null;
  const porCodigo = inventarioSQL.porCodigo(t);
  if (porCodigo) return porCodigo;
  const coincidencias = inventarioSQL.buscar(t);
  return coincidencias.length === 1 ? coincidencias[0] : null;
}

function agregar(texto) {
  const producto = resolver(texto);
  if (!producto) { location.hash = "#error-codigo"; return false; }
  if (!producto.activo) { location.hash = "#error-inactivo"; return false; }
  const existente = venta.lineas.find(l => l.id_producto === producto.id_producto);
  const stock = Number(producto.stock);
  if (!Number.isFinite(stock) || stock < 1 || (existente && existente.cantidad + 1 > stock)) {
    location.hash = "#error-existencias";
    return false;
  }
  venta.agregarProducto(producto, 1);
  pintar();
  mostrarProducto(producto);
  return true;
}

function confirmar() {
  if (!venta.lineas.length) { location.hash = "#error-carrito-vacio"; return; }
  const sesion = usuarioSession.cargar();
  if (!sesion) { location.href = "login.html"; return; }

  venta.id_usuario = sesion.id;
  const guardada = ventasSQL.confirmar(venta, sesion.id);
  location.hash = "#cerrar";

  /* El ticket se mantiene fuera de pantalla y se envía directamente a imprimir. */
  const ticket = obtenerTicketImpresion();
  ticket.innerHTML = "";
  try {
    ticket.innerHTML = encabezadoTicket("TICKET DE VENTA") +
      identificacionTicket([["Folio", guardada.folio], ["Fecha", fechaTicket(guardada.fecha)], ["Cajero", guardada.cajero]]) +
      detalleTicket(guardada.lineas.map(l => ({ cantidad: l.cantidad, nombre: l.nombre, precio: l.subtotal / l.cantidad, importe: l.subtotal }))) +
      totalesTicket([["Subtotal", guardada.subtotal], ["IVA incluido", guardada.iva]], "TOTAL", guardada.total) +
      codigoBarrasTicket(guardada.folio) +
      pieTicket("venta");
  } catch (error) {
    console.error("[KamiKōbō] No se pudo armar el ticket de venta:", error);
    window.alert("La venta se guardó, pero no se pudo armar el ticket para imprimirlo.");
  }
  if (ticket.innerHTML.trim()) {
    try {
      guardarTicketMovimiento("Venta", guardada.id_venta, ticket.innerHTML);
    } catch (error) {
      console.error("[KamiKōbō] No se pudo guardar la copia del ticket de venta:", error);
      window.alert("La venta se guardó, pero no se pudo guardar una copia del ticket para reimprimirlo.");
    }
  }
  document.getElementById("resultados-producto")?.replaceChildren();
  const campoCodigo = document.getElementById("codigo-barras");
  if (campoCodigo) campoCodigo.value = "";
  nuevaVenta();
  pintar();
  imprimirTicketOculto();
}

window.addEventListener("kamikobo-listo", () => {
  nuevaVenta();
  pintar();

  const campo = document.getElementById("codigo-barras");
  buscador = conectarBuscador(campo, {
    buscar: texto => inventarioSQL.buscar(texto).map(p => ({
      producto: p,
      html: `<strong>${p.codigo_barras}</strong> · ${p.nombre} · $${aPesos(p.precio)} · ${p.stock} uds`
    })),
    elegir: resultado => {
      agregar(resultado.producto.codigo_barras);
      campo.value = "";
    }
  });

  /* Lector de códigos: procesa solo (sin Enter) y deja el campo limpio para el siguiente. */
  conectarEscaner(campo, codigo => {
    buscador.ocultar();
    agregar(codigo);
    campo.value = "";
    campo.focus();
  });

  /* Enter manual: por código o por nombre (si hay varias coincidencias se muestran las sugerencias). */
  campo?.addEventListener("keydown", evento => {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    const texto = campo.value.trim();
    if (!texto) return;
    if (resolver(texto)) { buscador.ocultar(); agregar(texto); campo.value = ""; }
    else if (inventarioSQL.buscar(texto).length > 1) buscador.mostrar();
    else { buscador.ocultar(); location.hash = "#error-codigo"; }
  });

  /* ---------- Ventana «Código manual»: confirmar o cancelar antes de agregar ---------- */
  const entradaManual = document.getElementById("codigo-manual");
  const vistaManual = document.getElementById("vista-codigo-manual");
  const botonConfirmarManual = document.getElementById("confirmar-codigo");
  let productoManual = null;

  function actualizarVistaManual() {
    const texto = entradaManual.value.trim();
    productoManual = texto ? resolver(texto) : null;
    botonConfirmarManual.disabled = !productoManual || !productoManual.activo || productoManual.stock < 1;
    botonConfirmarManual.classList.toggle("deshabilitado", botonConfirmarManual.disabled);
    if (!texto) vistaManual.innerHTML = '<span class="texto-ayuda">Escribe un código para ver el producto.</span>';
    else if (!productoManual) vistaManual.innerHTML = '<span class="texto-error">No se encontró un producto activo con ese código o nombre.</span>';
    else vistaManual.innerHTML = `<strong>${productoManual.nombre}</strong><br>
      ${productoManual.codigo_barras} · $${aPesos(productoManual.precio)} MXN · ${productoManual.stock} disponibles<br>
      <span class="texto-ayuda">Se agregará 1 unidad de este producto al carrito al confirmar.</span>`;
  }
  entradaManual?.addEventListener("input", actualizarVistaManual);
  entradaManual?.addEventListener("keydown", evento => {
    if (evento.key === "Enter") { evento.preventDefault(); if (!botonConfirmarManual.disabled) botonConfirmarManual.click(); }
  });
  botonConfirmarManual?.addEventListener("click", () => {
    if (!productoManual) return;
    const codigo = productoManual.codigo_barras;
    entradaManual.value = "";
    productoManual = null;
    location.hash = "#cerrar";
    agregar(codigo);
  });

  document.querySelectorAll('a[href="#modal-codigo"]').forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      entradaManual.value = campo?.value.trim() || "";
      actualizarVistaManual();
      location.hash = "#modal-codigo";
      setTimeout(() => entradaManual.focus(), 50);
    });
  });

  document.querySelectorAll('a[href="#modal-pago"]').forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      if (!venta.lineas.length) { location.hash = "#error-carrito-vacio"; return; }
      const resumen = document.querySelector(".resumen-pago");
      if (resumen) {
        resumen.innerHTML = venta.lineas.map(l => `
          <p class="producto-nombre">${l.nombre}</p>
          <div class="linea-dato"><span class="texto-ayuda">$${aPesos(l.precio_unitario)} · Cantidad:</span>
            <span>${l.cantidad}</span></div>`).join("") +
          `<div class="total-venta"><span>Total a cobrar</span>
             <span class="total-venta-importe">${aPesos(venta.total)}</span></div>`;
      }
      location.hash = "#modal-pago";
    });
  });

  document.querySelectorAll('a[href="#venta-confirmada"]').forEach(enlace => {
    enlace.addEventListener("click", evento => { evento.preventDefault(); confirmar(); });
  });

});

/* ---------- Confirmación al abandonar una venta en curso ---------- */
const MENSAJE_SALIDA = "Tienes una venta en curso. Si sales de esta página se perderá la venta y el carrito quedará vacío. ¿Deseas salir?";
/* Recargar o cerrar la pestaña: el navegador solo permite su propio aviso. */
window.addEventListener("beforeunload", evento => {
  if (venta && venta.lineas.length) { evento.preventDefault(); evento.returnValue = MENSAJE_SALIDA; }
});
let destinoSalida = null;
document.addEventListener("click", evento => {
  const enlace = evento.target.closest("a[href]");
  if (!enlace || !venta || !venta.lineas.length) return;
  const href = enlace.getAttribute("href");
  if (!href || href.startsWith("#") || enlace.target === "_blank") return;
  evento.preventDefault();
  evento.stopImmediatePropagation();
  destinoSalida = enlace.href;
  const etiqueta = document.getElementById("destino-salida");
  if (etiqueta) etiqueta.textContent = "Destino: " + (enlace.textContent.trim() || "otra página");
  location.hash = "#modal-salir";
}, true);
document.getElementById("confirmar-salida")?.addEventListener("click", () => {
  if (!destinoSalida) return;
  venta.lineas = [];            // evita el aviso nativo al cambiar de página
  location.href = destinoSalida;
});
