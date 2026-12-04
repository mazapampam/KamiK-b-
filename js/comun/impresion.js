/* ============================================================
   Impresión directa del ticket oculto (rollo térmico de 58 mm).
   Todos los módulos (Ventas, Devoluciones…) usan esta misma función.
   - El ticket debe colgar directamente de <body>: la regla de impresión
     de interacciones.css oculta todo lo que no sea el ticket, así que
     si estuviera dentro de <main> saldría una hoja en blanco.
   - Si no existe, se crea; si está anidado, se mueve a <body>.
   ============================================================ */
export function obtenerTicketImpresion() {
  let ticket = document.getElementById("ticket-impresion");
  if (!ticket) {
    ticket = document.createElement("div");
    ticket.id = "ticket-impresion";
    ticket.className = "ticket ticket-impresion";
    ticket.setAttribute("aria-hidden", "true");
  }
  if (ticket.parentElement !== document.body) document.body.appendChild(ticket);
  return ticket;
}

export function imprimirTicketOculto() {
  const ticket = obtenerTicketImpresion();
  if (!ticket.innerHTML.trim()) return false;
  document.body.classList.add("imprimiendo-ticket");
  const terminar = () => document.body.classList.remove("imprimiendo-ticket");
  window.addEventListener("afterprint", terminar, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { window.print(); }
    catch (error) { console.error("[KamiKōbō] No se pudo imprimir el ticket:", error); terminar(); }
  }));
  return true;
}
