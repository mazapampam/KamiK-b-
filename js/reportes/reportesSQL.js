/* ============================================================
   Reportes del PDF: inventario, ventas, detalle, compras,
   devoluciones y movimientos por usuario. La vista y el CSV
   usan exactamente los mismos datos filtrados.
   ============================================================ */
import { consultar, aPesos } from "../database/conexion.js";

function rango(desde, hasta) {
  return [desde || "0000-01-01", (hasta || "9999-12-31") + " 23:59"];
}

export function inventario(buscar = "", estado = "") {
  const where = estado === "1" ? "AND estado = 1" : estado === "0" ? "AND estado = 0" : "";
  const filas = consultar(`SELECT codigo_barras, nombre, precio, stock, estado FROM productos
                           WHERE (codigo_barras LIKE ? OR nombre LIKE ?) ${where} ORDER BY id_producto`,
                          [`%${buscar}%`, `%${buscar}%`]);
  return {
    encabezados: ["Código", "Nombre", "Precio", "Existencia", "Estado"],
    filas: filas.map(f => [f.codigo_barras, f.nombre, aPesos(f.precio), f.stock,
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

export function movimientos(desde, hasta) {
  const filas = consultar(`SELECT u.usuario, m.tipo, COUNT(*) AS operaciones, SUM(m.importe) AS total
                           FROM (
                             SELECT id_usuario, fecha, 'Venta' AS tipo, total AS importe FROM ventas
                             UNION ALL SELECT id_usuario, fecha, 'Compra', total FROM compras
                             UNION ALL SELECT id_usuario, fecha, 'Devolución', total FROM devoluciones
                           ) m JOIN usuarios u ON u.id_usuario = m.id_usuario
                           WHERE m.fecha >= ? AND m.fecha <= ?
                           GROUP BY u.usuario, m.tipo ORDER BY u.usuario, m.tipo`, rango(desde, hasta));
  return {
    encabezados: ["Usuario", "Tipo de movimiento", "Operaciones", "Total"],
    filas: filas.map(f => [f.usuario, f.tipo, f.operaciones, aPesos(f.total)]),
    resumen: { grupos: filas.length }
  };
}
