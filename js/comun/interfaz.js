/* ============================================================
   Comportamiento común del encabezado y del menú lateral.
   - El botón ☰ abre y también cierra el menú.
   - Clic fuera del panel o tecla Esc cierran el menú.
   Menú y encabezado son fijos por CSS (position: sticky / fixed).
   ============================================================ */
function cerrarPorHash() { location.hash = "#cerrar"; }

document.addEventListener("click", evento => {
  const boton = evento.target.closest(".boton-menu");
  if (boton) {
    if (location.hash === "#menu") { evento.preventDefault(); cerrarPorHash(); }
    return;
  }
  if (evento.target.classList?.contains("fondo-oscuro")) { evento.preventDefault(); cerrarPorHash(); return; }
  /* El menú de usuario también se cierra al pulsar fuera. */
  if (location.hash === "#menu-usuario" && !evento.target.closest(".zona-usuario")) cerrarPorHash();
});

document.addEventListener("keydown", evento => {
  if (evento.key === "Escape" && (location.hash === "#menu" || location.hash === "#menu-usuario")) cerrarPorHash();
});

/* Resalta en el menú la página en la que estás. */
document.querySelectorAll(".menu-lateral .menu-item").forEach(enlace => {
  if (location.pathname.endsWith("/" + enlace.getAttribute("href"))) enlace.classList.add("activo-menu");
});
