/* ============================================================
   Código de barras Code 128 (juego B) en SVG, sin librerías.
   Sirve para imprimir el folio en los tickets y escanearlo después
   (Devoluciones). Solo admite caracteres ASCII 32-126, como los
   folios V-… y CMP-….
   ============================================================ */
// Anchos (barra, espacio, barra…) de cada símbolo; 103-105 = inicio A/B/C, 106 = parada.
const PATRONES = [
  "212222","222122","222221","121223","121322","131222","122213","122312",
  "132212","221213","221312","231212","112232","122132","122231","113222",
  "123122","123221","223211","221132","221231","213212","223112","312131",
  "311222","321122","321221","312212","322112","322211","212123","212321",
  "232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121",
  "313121","211331","231131","213113","213311","213131","311123","311321",
  "331121","312113","312311","332111","314111","221411","431111","111224",
  "111422","121124","121421","141122","141221","112214","112412","122114",
  "122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112",
  "421211","212141","214121","412121","111143","111341","131141","114113",
  "114311","411113","411311","113141","114131","311141","411131","211412",
  "211214","211232","2331112"
];
const INICIO_B = 104;
const PARADA = 106;

/* Lista de símbolos (inicio + datos + dígito verificador + parada). */
export function simbolosCode128(texto) {
  const t = String(texto ?? "");
  if (!t || /[^\x20-\x7e]/.test(t)) return null;
  const valores = [...t].map(c => c.charCodeAt(0) - 32);
  const suma = valores.reduce((s, v, i) => s + v * (i + 1), INICIO_B);
  return [INICIO_B, ...valores, suma % 103, PARADA];
}

/* Módulos negros/blancos ("1"/"0") del código completo, sin zonas de silencio. */
export function modulosCode128(texto) {
  const simbolos = simbolosCode128(texto);
  if (!simbolos) return null;
  return simbolos.map(s => [...PATRONES[s]].map((ancho, i) => (i % 2 ? "0" : "1").repeat(Number(ancho))).join("")).join("");
}

/* SVG listo para insertar. Si el texto no es codificable devuelve "" (el ticket sigue sin código). */
export function svgCode128(texto, { alto = 40, silencio = 10, clase = "codigo-barras" } = {}) {
  const modulos = modulosCode128(texto);
  if (!modulos) return "";
  const ancho = modulos.length + silencio * 2;
  let barras = "";
  for (let i = 0; i < modulos.length;) {
    if (modulos[i] === "0") { i++; continue; }
    let j = i;
    while (j < modulos.length && modulos[j] === "1") j++;
    barras += `<rect x="${i + silencio}" y="0" width="${j - i}" height="${alto}"/>`;
    i = j;
  }
  return `<svg class="${clase}" viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" shape-rendering="crispEdges" style="display:block;width:100%;height:18mm" role="img" aria-label="Código de barras ${String(texto).replace(/[&<>"']/g, "")}" fill="#000">${barras}</svg>`;
}
