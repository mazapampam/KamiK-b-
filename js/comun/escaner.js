/* ============================================================
   Lector de códigos de barras (teclado virtual).
   Un lector escribe los dígitos muy rápido y suele terminar con Enter.
   - Procesa el código solo, aunque no llegue el Enter (pausa corta).
   - Limpia el campo tras cada lectura, así el siguiente escaneo no se
     concatena con el anterior.
   - desviarEscaner(): si el foco cayó en otro campo (cantidad, costo),
     el código escaneado se manda al buscador y ese campo no se altera.
   ============================================================ */
const GAP_RAFAGA = 60;   // ms máximos entre teclas de un lector
const MIN_RAFAGA = 5;    // teclas seguidas para considerarlo lectura
const PAUSA_FIN = 110;   // ms sin teclas = fin del código

export function conectarEscaner(input, alEscanear) {
  if (!input) return;
  let ultimo = 0, rafaga = 0, bufer = "", temporizador = null;

  function procesar() {
    clearTimeout(temporizador);
    const esLector = rafaga >= MIN_RAFAGA;   // true = lo tecleó un lector; false = captura manual
    /* Con lector se usa solo lo que él escribió: si el campo aún tenía el código anterior
       (p. ej. el folio de la venta ya cargada), NO se concatenan. */
    const codigo = (esLector ? bufer : input.value).trim();
    rafaga = 0; bufer = "";
    if (!codigo) return;
    input.value = "";                 // limpia el código anterior
    alEscanear(codigo, esLector);
  }

  input.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); procesar(); return; }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey) return;
    const ahora = Date.now();
    if (ahora - ultimo < GAP_RAFAGA) { rafaga++; bufer += e.key; }
    else { rafaga = 1; bufer = e.key; }
    ultimo = ahora;
  });
  input.addEventListener("input", () => {
    clearTimeout(temporizador);
    if (rafaga >= MIN_RAFAGA) temporizador = setTimeout(procesar, PAUSA_FIN);
  });
}

/* Detecta una ráfaga de lector dentro de campos que NO son el buscador
   (p. ej. costo o cantidad) y la entrega a alEscanear(codigo). */
export function desviarEscaner(contenedor, selector, alEscanear) {
  const estado = new WeakMap();
  contenedor.addEventListener("keydown", e => {
    const campo = e.target;
    if (!campo.matches?.(selector)) return;
    const s = estado.get(campo) || { ultimo: 0, rafaga: 0, buf: "", previo: "", t: null };
    estado.set(campo, s);

    function terminar() {
      clearTimeout(s.t);
      const codigo = s.buf; s.rafaga = 0; s.buf = "";
      if (codigo.length >= MIN_RAFAGA) alEscanear(codigo);
    }
    if (e.key === "Enter" && s.rafaga >= MIN_RAFAGA) { e.preventDefault(); terminar(); return; }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey) return;

    const ahora = Date.now();
    if (ahora - s.ultimo >= GAP_RAFAGA) { s.rafaga = 1; s.buf = e.key; s.previo = campo.value; }
    else { s.rafaga++; s.buf += e.key; }
    s.ultimo = ahora;

    if (s.rafaga >= 3) {                 // ya es un lector: el campo no se modifica
      e.preventDefault();
      if (s.rafaga === 3) {                         // deshace las primeras teclas
        campo.value = s.previo;
        campo.dispatchEvent(new Event("input", { bubbles: true }));
      }
      clearTimeout(s.t);
      s.t = setTimeout(terminar, PAUSA_FIN);
    }
  }, true);
}
