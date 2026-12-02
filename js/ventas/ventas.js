/* ============================================================
   Punto de venta: el buscador muestra coincidencias en un div
   emergente; al elegir (o dar Enter) se agrega al carrito.
   La confirmación guarda y descuenta stock en transacción.
   ============================================================ */
import { Venta } from "../modelos/Venta.js";
import * as inventarioSQL from "../comun/productosConsulta.js";
import * as ventasSQL from "./ventasSQL.js";
import { aPesos, fechaHora } from "../database/conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";
import { conectarBuscador } from "../comun/buscador.js";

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

  const conteo = document.querySelector(".conteo-articulos");
  if (conteo) conteo.textContent = `${venta.lineas.length} artículo${venta.lineas.length === 1 ? "" : "s"}`;
  const total = document.querySelector(".total-venta-importe");
  if (total) total.textContent = aPesos(venta.total);
}

/* Tabla "Artículos": producto encontrado, leído de la BD. */
function mostrarProducto(producto) {
  const cuerpo = document.getElementById("resultados-producto");
  if (!cuerpo) return;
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

function agregar(codigo) {
  const producto = inventarioSQL.porCodigo(String(codigo).trim());
  if (!producto) { location.hash = "#error-codigo"; return false; }
  if (!producto.activo) { location.hash = "#error-inactivo"; return false; }
  const existente = venta.lineas.find(l => l.id_producto === producto.id_producto);
  if (existente && existente.cantidad + 1 > producto.stock) {
    location.hash = "#error-existencias";
    return false;
  }
  venta.agregarProducto(producto, 1);
  mostrarProducto(producto);
  pintar();
  return true;
}

function confirmar() {
  if (!venta.lineas.length) { location.hash = "#error-carrito-vacio"; return; }
  const sesion = usuarioSession.cargar();
  if (!sesion) { location.href = "login.html"; return; }

  venta.id_usuario = sesion.id;
  const guardada = ventasSQL.confirmar(venta, sesion.id);

  /* Ticket en ventana emergente (modal), no en vista de pantalla completa. */
  const ticket = document.getElementById("ticket-modal");
  if (ticket) {
    ticket.innerHTML = `
      <p class="ticket-marca">${guardada.cajero}</p>
      <p class="ticket-titulo">TICKET DE VENTA</p>
      <p class="ticket-centrado">${guardada.folio} · ${guardada.fecha}</p>
      <hr class="ticket-separador">
      ${guardada.lineas.map(l => `<div class="ticket-linea">
        <span>${l.cantidad} × ${l.nombre}</span><span>$${aPesos(l.subtotal)}</span></div>`).join("")}
      <hr class="ticket-separador">
      <div class="ticket-linea"><span>Subtotal</span><span>$${aPesos(guardada.subtotal)}</span></div>
      <div class="ticket-linea"><span>IVA</span><span>$${aPesos(guardada.iva)}</span></div>
      <div class="ticket-total"><span>TOTAL</span><span>$${aPesos(guardada.total)}</span></div>
      <p class="ticket-centrado">¡Gracias por tu compra!</p>`;
  }
  document.getElementById("resultados-producto")?.replaceChildren();
  nuevaVenta();
  pintar();
  location.hash = "#modal-ticket";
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
      campo.value = resultado.producto.codigo_barras;
      agregar(resultado.producto.codigo_barras);
    }
  });

  campo?.addEventListener("keydown", evento => {
    if (evento.key === "Enter") { evento.preventDefault(); buscador.ocultar(); agregar(campo.value); }
  });

  document.querySelectorAll('a[href="#modal-codigo"]').forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      if (campo && agregar(campo.value)) location.hash = "#modal-codigo";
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

  document.getElementById("imprimir-ticket")?.addEventListener("click", () => window.print());
});
