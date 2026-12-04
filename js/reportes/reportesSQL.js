/* ============================================================
   Reportes del PDF: inventario, ventas, detalle, compras,
   devoluciones y movimientos por usuario. La vista y el CSV
   usan exactamente los mismos datos filtrados.
   ============================================================ */
import { consultar, aPesos } from "../database/conexion.js";

function rango(desde, hasta) {
  return [desde || "0000-01-01", (hasta || "9999-12-31") + " 23:59:59"];
}

export function inventario(buscar = "", estado = "") {
  const where = estado === "1" ? "AND estado = 1" : estado === "0" ? "AND estado = 0" : "";
  const filas = consultar(`SELECT codigo_barras, nombre, costo, precio, stock, estado FROM productos
                           WHERE (codigo_barras LIKE ? OR nombre LIKE ?) ${where} ORDER BY id_producto`,
                          [`%${buscar}%`, `%${buscar}%`]);
  return {
    encabezados: ["Código", "Nombre", "Precio compra", "Precio venta", "Existencia", "Estado"],
    filas: filas.map(f => [f.codigo_barras, f.nombre, aPesos(f.costo), aPesos(f.precio), f.stock,
                           f.estado ? "Activo" : "Inactivo"]),
    resumen: { productos: filas.length, existencias: filas.reduce((s, f) => s + f.stock, 0) }
  };
}

export function ventas(desde, hasta, usuario = "") {
  const filas = consultar(`SELECT v.folio, v.fecha, u.usuario AS cajero, v.subtotal, v.iva, v.total
                           FROM ventas v JOIN usuarios u ON u.id_usuario = v.id_usuario
                           WHERE v.fecha >= ? AND v.fecha <= ? AND u.usuario LIKE ? ORDER BY v.fecha`,
                          [...rango(desde, hasta), `%${usuario}%`]);
  const total = filas.reduce((s, f) => s + Number(f.total), 0);
  return {
    encabezados: ["Folio", "Fecha/Hora", "Cajero", "Subtotal", "IVA", "Total"],
    filas: filas.map(f => [f.folio, f.fecha, f.cajero, aPesos(f.subtotal), aPesos(f.iva), aPesos(f.total)]),
    resumen: { facturado: aPesos(total), tickets: filas.length,
               promedio: aPesos(filas.length ? total / filas.length : 0) }
  };
}

export function detalleVentas(desde, hasta) {
  const filas = consultar(`SELECT v.fecha, v.folio, p.codigo_barras, p.nombre,
                                  d.cantidad, d.precio_unitario, d.subtotal
                           FROM detalle_ventas d JOIN ventas v ON v.id_venta = d.id_venta
                           JOIN productos p ON p.id_producto = d.id_producto
                           WHERE v.fecha >= ? AND v.fecha <= ? ORDER BY v.fecha`, rango(desde, hasta));
  return {
    encabezados: ["Fecha", "Folio", "Código", "Nombre", "Cantidad", "Precio unitario", "Importe"],
    filas: filas.map(f => [f.fecha, f.folio, f.codigo_barras, f.nombre, f.cantidad,
                           aPesos(f.precio_unitario), aPesos(f.subtotal)]),
    resumen: { unidades: filas.reduce((s, f) => s + f.cantidad, 0),
               importe: aPesos(filas.reduce((s, f) => s + Number(f.subtotal), 0)) }
  };
}

export function compras(desde, hasta, proveedor = "") {
  const filas = consultar(`SELECT c.folio, c.fecha, p.nombre AS proveedor, c.total
                           FROM compras c JOIN proveedores p ON p.id_proveedor = c.id_proveedor
                           WHERE c.fecha >= ? AND c.fecha <= ? AND p.nombre LIKE ? ORDER BY c.fecha`,
                          [...rango(desde, hasta), `%${proveedor}%`]);
  return {
    encabezados: ["Folio", "Fecha", "Proveedor", "Total"],
    filas: filas.map(f => [f.folio, f.fecha, f.proveedor, aPesos(f.total)]),
    resumen: { importe: aPesos(filas.reduce((s, f) => s + Number(f.total), 0)) }
  };
}

export function devoluciones(desde, hasta, usuario = "") {
  const filas = consultar(`SELECT d.fecha, v.folio AS folio_venta, p.codigo_barras, p.nombre,
                                  dd.cantidad, dd.subtotal, d.motivo, u.usuario
                           FROM detalle_devoluciones dd JOIN devoluciones d ON d.id_devolucion = dd.id_devolucion
                           JOIN ventas v ON v.id_venta = d.id_venta
                           JOIN usuarios u ON u.id_usuario = d.id_usuario
                           JOIN productos p ON p.id_producto = dd.id_producto
                           WHERE d.fecha >= ? AND d.fecha <= ? AND u.usuario LIKE ? ORDER BY d.fecha`,
                          [...rango(desde, hasta), `%${usuario}%`]);
  return {
    encabezados: ["Fecha", "Folio de venta", "Código", "Nombre", "Cantidad", "Importe", "Motivo"],
    filas: filas.map(f => [f.fecha, f.folio_venta, f.codigo_barras, f.nombre, f.cantidad,
                           aPesos(f.subtotal), f.motivo]),
    resumen: { unidades: filas.reduce((s, f) => s + f.cantidad, 0),
               importe: aPesos(filas.reduce((s, f) => s + Number(f.subtotal), 0)) }
  };
}

export function movimientos(desde, hasta, usuario = "") {
  const filas = consultar(`SELECT u.usuario, m.tipo, COUNT(*) AS operaciones, SUM(m.importe) AS total
                           FROM (
                             SELECT id_usuario, fecha, 'Venta' AS tipo, total AS importe FROM ventas
                             UNION ALL SELECT id_usuario, fecha, 'Compra', total FROM compras
                             UNION ALL SELECT id_usuario, fecha, 'Devolución', total FROM devoluciones
                           ) m JOIN usuarios u ON u.id_usuario = m.id_usuario
                           WHERE m.fecha >= ? AND m.fecha <= ? AND u.usuario LIKE ?
                           GROUP BY u.usuario, m.tipo ORDER BY u.usuario, m.tipo`,
                          [...rango(desde, hasta), `%${usuario}%`]);
  const entradas = filas.filter(f => f.tipo === "Venta")
    .reduce((suma, f) => suma + Number(f.total), 0);
  const salidas = filas.filter(f => f.tipo !== "Venta")
    .reduce((suma, f) => suma + Number(f.total), 0);
  return {
    encabezados: ["Usuario", "Tipo de movimiento", "Operaciones", "Total"],
    filas: filas.map(f => [f.usuario, f.tipo, f.operaciones, aPesos(f.total)]),
    registros: filas,
    resumen: {
      grupos: filas.length,
      operaciones: filas.reduce((suma, f) => suma + Number(f.operaciones), 0),
      entradas: aPesos(entradas),
      salidas: aPesos(salidas)
    }
  };
}

export function cierreCaja(desde, hasta, usuario = "") {
  const reporte = movimientos(desde, hasta, usuario);
  const ventas = reporte.registros.filter(f => f.tipo === "Venta");
  const salidas = reporte.registros.filter(f => f.tipo !== "Venta");
  const totalVentas = ventas.reduce((suma, f) => suma + Number(f.total), 0);
  const totalSalidas = salidas.reduce((suma, f) => suma + Number(f.total), 0);
  const filas = [
    ["Ventas", ventas.reduce((suma, f) => suma + Number(f.operaciones), 0),
      aPesos(totalVentas), aPesos(0)],
    ["Compras y devoluciones", salidas.reduce((suma, f) => suma + Number(f.operaciones), 0),
      aPesos(0), aPesos(totalSalidas)]
  ].filter(f => Number(f[1]) > 0);
  return {
    encabezados: ["Concepto", "Operaciones", "Entradas", "Salidas"],
    filas,
    resumen: {
      operaciones: filas.reduce((suma, f) => suma + f[1], 0),
      entradas: aPesos(totalVentas),
      salidas: aPesos(totalSalidas)
    }
  };
}


/* ---------- Historial: lista unificada y detalle por folio ---------- */
export function listaMovimientos(desde, hasta, tipo = "", usuario = "") {
  const [d, h] = rango(desde, hasta);
  const bloques = [], params = [];
  const agrega = (t, sql) => {
    if (tipo && tipo !== "Todas" && tipo !== t) return;
    bloques.push(sql); params.push(d, h, `%${usuario}%`);
  };
  agrega("Venta", `SELECT 'Venta' AS tipo, v.folio, v.fecha, u.usuario, v.total FROM ventas v
                   JOIN usuarios u ON u.id_usuario = v.id_usuario WHERE v.fecha >= ? AND v.fecha <= ? AND u.usuario LIKE ?`);
  agrega("Compra", `SELECT 'Compra', c.folio, c.fecha, u.usuario, c.total FROM compras c
                    JOIN usuarios u ON u.id_usuario = c.id_usuario WHERE c.fecha >= ? AND c.fecha <= ? AND u.usuario LIKE ?`);
  agrega("Devolución", `SELECT 'Devolución', COALESCE(d.folio, 'DEV-' || d.id_devolucion), d.fecha, u.usuario, d.total FROM devoluciones d
                        JOIN usuarios u ON u.id_usuario = d.id_usuario WHERE d.fecha >= ? AND d.fecha <= ? AND u.usuario LIKE ?`);
  if (!bloques.length) return [];
  return consultar(bloques.join(" UNION ALL ") + " ORDER BY fecha DESC", params);
}

const folioComparable = folio => String(folio ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const folioSqlComparable = columna =>
  `UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(${columna}), '-', ''), '–', ''), '—', ''), '‑', ''), ' ', ''))`;

export function detalleMovimiento(tipo, folio) {
  const lin = f => ({ nombre: f.nombre, codigo: f.codigo_barras, cantidad: f.cantidad, precio: f.precio, importe: f.subtotal });
  const folioNormalizado = folioComparable(folio);
  if (tipo === "Venta") {
    const v = consultar(`SELECT v.*, u.nombre AS cajero,
                                (SELECT contenido FROM tickets_movimientos WHERE tipo = 'Venta' AND id_movimiento = v.id_venta) AS ticket_html
                         FROM ventas v JOIN usuarios u ON u.id_usuario = v.id_usuario
                         WHERE v.folio = ? OR ${folioSqlComparable("v.folio")} = ?`,
                        [folio, folioNormalizado])[0];
    if (!v) return null;
    const lineas = consultar(`SELECT p.nombre, p.codigo_barras, d.cantidad, d.precio_unitario AS precio, d.subtotal
                              FROM detalle_ventas d JOIN productos p ON p.id_producto = d.id_producto WHERE d.id_venta = ?`, [v.id_venta]).map(lin);
    return { titulo: "Detalle de venta", folio, estado: "Confirmada", fecha: v.fecha, persona: "Cajero: " + v.cajero,
      extra: ["Pago: " + v.metodo_pago], lineas, ticketHtml: v.ticket_html,
      totales: [["Subtotal", v.subtotal], ["IVA incluido", v.iva], ["Total", v.total]] };
  }
  if (tipo === "Compra") {
    const c = consultar(`SELECT c.*, u.nombre AS responsable, p.nombre AS proveedor,
                                (SELECT contenido FROM tickets_movimientos WHERE tipo = 'Compra' AND id_movimiento = c.id_compra) AS ticket_html
                         FROM compras c
                         JOIN usuarios u ON u.id_usuario = c.id_usuario JOIN proveedores p ON p.id_proveedor = c.id_proveedor
                         WHERE c.folio = ? OR ${folioSqlComparable("c.folio")} = ?`,
                        [folio, folioNormalizado])[0];
    if (!c) return null;
    const lineas = consultar(`SELECT p.nombre, p.codigo_barras, d.cantidad, d.costo_unitario AS precio, d.subtotal
                              FROM detalle_compras d JOIN productos p ON p.id_producto = d.id_producto WHERE d.id_compra = ?`, [c.id_compra]).map(lin);
    return { titulo: "Detalle de compra", folio, estado: "Registrada", fecha: c.fecha, persona: "Responsable: " + c.responsable,
      extra: ["Proveedor: " + c.proveedor], lineas, ticketHtml: c.ticket_html, totales: [["Total", c.total]] };
  }
  const d = consultar(`SELECT d.*, u.nombre AS responsable, v.folio AS folio_venta,
                              (SELECT contenido FROM tickets_movimientos WHERE tipo = 'Devolución' AND id_movimiento = d.id_devolucion) AS ticket_html
                       FROM devoluciones d
                       JOIN usuarios u ON u.id_usuario = d.id_usuario JOIN ventas v ON v.id_venta = d.id_venta
                       WHERE COALESCE(d.folio, 'DEV-' || d.id_devolucion) = ?
                          OR ${folioSqlComparable("COALESCE(d.folio, 'DEV-' || d.id_devolucion)")} = ?`,
                      [folio, folioNormalizado])[0];
  if (!d) return null;
  const lineas = consultar(`SELECT p.nombre, p.codigo_barras, dd.cantidad, dd.precio_unitario AS precio, dd.subtotal
                            FROM detalle_devoluciones dd JOIN productos p ON p.id_producto = dd.id_producto WHERE dd.id_devolucion = ?`, [d.id_devolucion]).map(lin);
  return { titulo: "Detalle de devolución", folio, estado: "Registrada", fecha: d.fecha, persona: "Responsable: " + d.responsable,
    extra: ["Venta original: " + d.folio_venta, "Motivo: " + (d.motivo || "—")], lineas,
    ticketHtml: d.ticket_html, totales: [["Reembolso", d.total]] };
}
