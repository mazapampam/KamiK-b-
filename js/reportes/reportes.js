/* ============================================================
   Reportes mínimos del PDF reducido:
   1) Inventario actual  2) Ventas por rango
   3) Compras por rango  4) Devoluciones por rango
   Los filtros consultan SQLite; el CSV usa los mismos datos.
   ============================================================ */
import * as sql from "./reportesSQL.js";
import * as inventarioSQL from "../comun/productosConsulta.js";
import * as usuariosSQL from "../comun/usuariosConsulta.js";
import * as comprasSQL from "../comun/comprasConsulta.js";
import { fechaHora, aPesos } from "../database/conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";
import { conectarBuscador } from "../comun/buscador.js";
import { conectarEscaner } from "../comun/escaner.js";

const TIPOS = ["inventario", "ventas", "compras", "devoluciones"];
const valor = id => document.getElementById(id)?.value || "";
const dinero = n => `$${aPesos(n)}`;

/* ---------- datos filtrados ---------- */
export function datos(tipo) {
  switch (tipo) {
    case "inventario":
      return sql.inventario(valor("codigo-rep"), valor("estado-rep"));
    case "ventas":
      return sql.ventas(valor("desde-v"), valor("hasta-v"), valor("usr-v"));
    case "compras":
      return sql.compras(valor("desde-c"), valor("hasta-c"), valor("usr-c"));
    case "devoluciones":
      return sql.devoluciones(valor("desde-r"), valor("hasta-r"), valor("usr-r"));
    default:
      return { encabezados: [], filas: [], resumen: {} };
  }
}

function filtroTexto(tipo) {
  switch (tipo) {
    case "inventario": {
      const estado = valor("estado-rep") || "Activos";
      const buscar = valor("codigo-rep") || "todos";
      return `Estado: ${estado} · Código / nombre: ${buscar}`;
    }
    case "ventas":
      return `${valor("desde-v") || "inicio"} a ${valor("hasta-v") || "hoy"} · ` +
             `${valor("usr-v") || "Todos los cajeros"}`;
    case "compras":
      return `${valor("desde-c") || "inicio"} a ${valor("hasta-c") || "hoy"} · ` +
             `${valor("usr-c") || "Todos los proveedores"}`;
    case "devoluciones":
      return `${valor("desde-r") || "inicio"} a ${valor("hasta-r") || "hoy"} · ` +
             `${valor("usr-r") || "Todos los usuarios"}`;
    default: return "";
  }
}

/* ---------- pintar tabla, totales y textos de impresión ---------- */
function actualizarTextos(panel, tipo, reporte) {
  const r = reporte.resumen || {};
  const filas = reporte.filas;
  const numeros = panel.querySelectorAll(".indicador-numero");
  const sesion = usuarioSession.cargar();
  const responsable = sesion?.nombre || "Administrador";

  const valores = {
    inventario: [r.productos ?? filas.length,
                 r.existencias ?? 0,
                 filas.filter(f => f[5] === "Agotado").length],
    ventas: [dinero(r.facturado || 0), r.tickets ?? filas.length, dinero(r.promedio || 0)],
    compras: [dinero(r.importe || 0), filas.length,
              new Set(filas.map(f => f[2])).size],
    devoluciones: [dinero(r.importe || 0), filas.length, r.unidades ?? 0]
  }[tipo] || [];
  numeros.forEach((n, i) => { if (valores[i] !== undefined) n.textContent = valores[i]; });

  const pie = panel.querySelector(".tabla-pie");
  if (pie) {
    const spans = pie.querySelectorAll("span");
    if (spans[0]) spans[0].textContent = `Responsable: ${responsable} · Vo. Bo. ____________________`;
    if (spans[1]) spans[1].textContent = `${filas.length} registros · Página 1 de 1`;
  }

  const resumenImp = panel.querySelector(".resumen-impresion");
  if (resumenImp) {
    const spans = resumenImp.querySelectorAll("span");
    if (spans[0]) {
      spans[0].textContent = tipo === "ventas"
        ? `${r.tickets ?? filas.length} tickets emitidos`
        : `${r.unidades ?? filas.length} unidades`;
    }
    if (spans[1]) {
      spans[1].textContent = tipo === "ventas"
        ? `Ticket promedio: ${dinero(r.promedio || 0)}`
        : `Importe: ${dinero(r.importe || 0)}`;
    }
  }

  const parrafos = panel.querySelectorAll(".cabecera-impresion p");
  if (parrafos.length >= 3) {
    const ultimo = parrafos[parrafos.length - 1];
    const anterior = parrafos[parrafos.length - 2];
    ultimo.textContent = `Generado: ${fechaHora()}`;
    anterior.textContent = filtroTexto(tipo);
  }
  const descripcion = panel.querySelector("p.texto-ayuda.no-imprimir");
  if (descripcion) {
    descripcion.innerHTML =
      `<span class="logo logo-rojo">KamiKōbō</span> &nbsp; ${filtroTexto(tipo)} · Generado: ${fechaHora()}`;
  }
  const firma = panel.querySelector(".firma-responsable");
  if (firma) firma.textContent = `Responsable: ${responsable} · ${sesion?.rol || "Administrador"}`;
  const pagina = panel.querySelector(".pie-impresion span:last-child");
  if (pagina) pagina.textContent = "Página 1 de 1";
}

export function pintar(tipo) {
  const panel = document.getElementById(`panel-${tipo}`);
  if (!panel) return null;
  const reporte = datos(tipo);
  const cuerpo = panel.querySelector("tbody");
  if (cuerpo) {
    cuerpo.innerHTML = reporte.filas.map(f =>
      `<tr>${f.map(celda => `<td>${celda}</td>`).join("")}</tr>`).join("") ||
      `<tr><td colspan="${reporte.encabezados.length}">Sin resultados con esos filtros.</td></tr>`;
  }
  actualizarTextos(panel, tipo, reporte);
  return reporte;
}

/* ---------- CSV con BOM (mismos datos que la vista) ---------- */
export function descargarCSV(tipo) {
  const { encabezados, filas } = datos(tipo);
  const escapar = v => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [encabezados.map(escapar).join(",")];
  filas.forEach(f => lineas.push(f.map(escapar).join(",")));
  const blob = new Blob(["\uFEFF" + lineas.join("\r\n") + "\r\n"],
                        { type: "text/csv;charset=utf-8" });
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = `reporte_${tipo}_${fechaHora().replace(/[-: ]/g, "")}.csv`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
}

/* ---------- selects y periodo ---------- */
function llenarSelects() {
  const usuarios = usuariosSQL.listar()
    .map(u => `<option value="${u.usuario}">${u.nombre}</option>`).join("");
  for (const id of ["usr-v", "usr-r"]) {
    const sel = document.getElementById(id);
    if (sel) sel.innerHTML = '<option value="">Todos</option>' + usuarios;
  }
  const proveedores = comprasSQL.proveedores()
    .map(p => `<option value="${p.nombre}">${p.nombre}</option>`).join("");
  const prov = document.getElementById("usr-c");
  if (prov) prov.innerHTML = '<option value="">Todos</option>' + proveedores;

  const estados = document.getElementById("estado-rep");
  if (estados) estados.innerHTML =
    '<option value="1">Activos</option><option value="0">Inactivos</option><option value="">Todos</option>';
}

function aplicarPeriodo(panel, dias) {
  const hoy = new Date();
  const inicio = new Date(hoy.getTime() - dias * 86400000);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const desde = panel.querySelector('input[id^="desde-"]');
  const hasta = panel.querySelector('input[id^="hasta-"]');
  if (desde) desde.value = fmt(inicio);
  if (hasta) hasta.value = fmt(hoy);
}

/* ---------- arranque ---------- */
window.addEventListener("kamikobo-listo", () => {
  llenarSelects();
  TIPOS.forEach(tipo => pintar(tipo));

  document.querySelectorAll(".pestana[data-panel]").forEach(pestana => {
    pestana.addEventListener("click", evento => {
      evento.preventDefault();
      const tipo = pestana.dataset.panel;
      document.querySelectorAll(".panel-pestana").forEach(p => p.classList.add("oculto"));
      document.getElementById(`panel-${tipo}`)?.classList.remove("oculto");
      document.querySelectorAll(".pestana").forEach(p => p.classList.remove("activo"));
      pestana.classList.add("activo");
      pintar(tipo);
    });
  });

  document.querySelectorAll(".panel-pestana form").forEach(formulario => {
    formulario.addEventListener("submit", evento => { evento.preventDefault(); });
    formulario.querySelectorAll("input, select").forEach(campo => {
      campo.addEventListener("change", () => pintar(formulario.closest(".panel-pestana").dataset.panel));
      campo.addEventListener("input", () => pintar(formulario.closest(".panel-pestana").dataset.panel));
    });
    formulario.querySelectorAll(".grupo-opciones .opcion").forEach(opcion => {
      opcion.addEventListener("click", evento => {
        evento.preventDefault();
        const panel = formulario.closest(".panel-pestana");
        const dias = /Semanal/.test(opcion.textContent) ? 7 : /Mensual/.test(opcion.textContent) ? 30 : 1;
        aplicarPeriodo(panel, dias);
        panel.querySelectorAll(".opcion").forEach(o => o.classList.remove("activo"));
        opcion.classList.add("activo");
        pintar(panel.dataset.panel);
      });
    });
  });

  const codigo = document.getElementById("codigo-rep");
  const buscadorRep = conectarBuscador(codigo, {
    buscar: texto => inventarioSQL.buscar(texto).map(p => ({
      producto: p,
      html: `<strong>${p.codigo_barras}</strong> · ${p.nombre} · ${p.stock} uds`
    })),
    elegir: r => { codigo.value = r.producto.codigo_barras; pintar("inventario"); }
  });
  /* Lector: busca solo al escanear y limpia el código previo para que no se acumulen. */
  conectarEscaner(codigo, (texto, esLector) => {
    buscadorRep.ocultar();
    codigo.value = texto;
    pintar("inventario");
    if (esLector) codigo.select();   // el siguiente escaneo reemplaza este código
  });

  document.querySelectorAll(".panel-pestana .grupo-acciones a").forEach(enlace => {
    enlace.addEventListener("click", evento => {
      evento.preventDefault();
      const panel = enlace.closest(".panel-pestana");
      if (/csv/i.test(enlace.textContent)) descargarCSV(panel.dataset.panel);
      else window.print();
    });
  });
});
