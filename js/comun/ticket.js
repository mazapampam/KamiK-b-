/* ============================================================
   Formato único de ticket (venta, devolución y compra) para impresora
   térmica de 58 mm (48 mm imprimibles): encabezado con datos del negocio,
   identificación, detalle, totales, código de barras del folio y pie.
   Los importes los entrega la operación ya guardada en SQLite; aquí
   solo se presentan.
   ============================================================ */
import { svgCode128 } from "./codigoBarras.js";

export const NEGOCIO = {
  nombre: "KamiKōbō",
  giro: "Figuras y coleccionables",
  rfc: "KAM240115QX3",
  domicilio: "Valle de Bravo 129, Col. Valle Dorado",
  ciudad: "Mazatlán, Sinaloa, México · C.P. 82110",
  telefono: "+52 1 669 227 3557"
};

const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const dinero = n => "$" + (Math.round(Number(n) * 100) / 100).toFixed(2);

/* AAAA-MM-DD HH:MM */
export function fechaTicket(fecha) {
  return String(fecha || "").replace("T", " ").slice(0, 16);
}

export function encabezadoTicket(titulo, copia = false) {
  return `
    <svg class="ticket-logo" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="10" fill="#000"/><text x="24" y="35" font-family="Georgia,serif" font-size="30" font-style="italic" font-weight="700" fill="#fff" text-anchor="middle">K</text></svg>
    <p class="ticket-marca">${esc(NEGOCIO.nombre)}</p>
    <p class="ticket-centrado">${esc(NEGOCIO.giro)}</p>
    <p class="ticket-centrado ticket-chico">RFC: ${esc(NEGOCIO.rfc)}<br>${esc(NEGOCIO.domicilio)}<br>${esc(NEGOCIO.ciudad)}<br>Tel./WhatsApp: ${esc(NEGOCIO.telefono)}</p>
    <hr class="ticket-separador">
    <p class="ticket-titulo">${esc(titulo)}${copia ? " · COPIA" : ""}</p>`;
}

export function identificacionTicket(filas) {
  return `<p class="ticket-ident">${filas.map(([k, v]) => `<span><strong>${esc(k)}:</strong> ${esc(v)}</span>`).join("<br>")}</p>
    <hr class="ticket-separador">`;
}

/* Cantidad, descripción, precio unitario e importe; la descripción se ajusta al ancho. */
export function detalleTicket(lineas) {
  return `<div class="ticket-linea ticket-cab"><span>Cant. · Descripción</span><span>Importe</span></div>
    ${lineas.map(l => `<div class="ticket-item">
      <span class="ticket-desc">${esc(l.cantidad)} × ${esc(l.nombre)}</span>
      <div class="ticket-linea"><span class="ticket-chico">${esc(l.cantidad)} a ${dinero(l.precio)} c/u</span><span>${dinero(l.importe)}</span></div>
    </div>`).join("")}
    <hr class="ticket-separador">`;
}

export function totalesTicket(filas, etiquetaTotal, total) {
  return `${filas.map(([k, v]) => `<div class="ticket-linea"><span>${esc(k)}</span><span>${dinero(v)}</span></div>`).join("")}
    <div class="ticket-total"><span>${esc(etiquetaTotal)}</span><span>${dinero(total)}</span></div>
    <hr class="ticket-separador">`;
}

/* Código de barras Code 128 del folio, con el folio escrito debajo (para teclearlo si el lector falla). */
export function codigoBarrasTicket(folio) {
  const svg = svgCode128(folio, { alto: 40, clase: "ticket-barras" });
  if (!svg) return "";
  return `<div class="ticket-codigo">${svg}<p class="ticket-codigo-texto">${esc(folio)}</p></div>
    <hr class="ticket-separador">`;
}

export function pieTicket(tipo) {
  const politica = tipo === "devolucion"
    ? "Conserva este comprobante como constancia de tu devolución."
    : tipo === "compra"
      ? "Comprobante interno de entrada de mercancía."
      : "Cambios y devoluciones dentro de 7 días naturales con ticket y empaque original.";
  const gracias = tipo === "compra" ? "Entrada registrada en inventario." : `¡Gracias por tu ${tipo === "devolucion" ? "preferencia" : "compra"}!`;
  const moneda = tipo === "compra" ? "Importes en MXN." : "Precios en MXN · IVA incluido.";
  return `<p class="ticket-centrado">${gracias}</p>
    <p class="ticket-centrado ticket-chico">${politica}<br>${moneda}<br>Comprobante sin validez fiscal.</p>`;
}
