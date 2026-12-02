/* ============================================================
   Desplegable emergente de resultados para los buscadores.
   Al escribir un código o nombre, muestra debajo del input las
 coincidencias que vienen de SQLite. Sin datos inventados.
   ============================================================ */

export function conectarBuscador(input, { buscar, elegir }) {
  if (!input) return { ocultar() {} };

  const contenedor = input.parentElement;
  contenedor?.classList.add("contenedor-sugerencias");

  const caja = document.createElement("div");
  caja.className = "sugerencias oculto";
  contenedor?.appendChild(caja);

  function ocultar() { caja.classList.add("oculto"); }

  function mostrar() {
    const texto = input.value.trim();
    if (!texto) { ocultar(); return; }
    const resultados = buscar(texto) || [];
    if (!resultados.length) {
      caja.innerHTML = '<div class="sugerencias-vacio">Sin coincidencias</div>';
    } else {
      caja.innerHTML = resultados.map((r, i) =>
        `<div class="sugerencias-item" data-indice="${i}">${r.html}</div>`).join("");
      caja.querySelectorAll(".sugerencias-item").forEach(nodo => {
        nodo.addEventListener("mousedown", evento => {
          evento.preventDefault();       // evita que el input pierda el foco antes
          const resultado = resultados[Number(nodo.dataset.indice)];
          elegir(resultado);
          ocultar();
        });
      });
    }
    caja.classList.remove("oculto");
  }

  input.addEventListener("input", mostrar);
  input.addEventListener("focus", () => { if (input.value.trim()) mostrar(); });
  input.addEventListener("blur", () => window.setTimeout(ocultar, 180));
  input.addEventListener("keydown", evento => {
    if (evento.key === "Escape") ocultar();
  });

  return { ocultar, mostrar };
}
