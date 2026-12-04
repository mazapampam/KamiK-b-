/* ============================================
   Archivo: js/devoluciones/devolucionesSQL.js
   Propósito: consultas SQL de devoluciones (busca la venta original y registra
   la devolución restaurando el inventario).
   ============================================ */
import { consultar, consultarUno, ejecutar, transaccion } from "../database/consultas.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const redondear = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Unidades ya devueltas de una línea de venta (subconsulta reutilizada).
const DEVUELTAS = `COALESCE((SELECT SUM(dd.cantidad) FROM detalle_devoluciones dd
                              WHERE dd.id_detalle_venta = dv.id_detalle_venta), 0)`;

// Busca la venta por folio. Devuelve null si no existe; si existe, trae sus artículos:
// { id_venta, folio, fecha, cajero, items: [{ id_detalle_venta, id_producto, codigo_interno,
//   nombre, codigo_barras, stock, vendidas, precio, devueltas }] }
export async function buscarVenta(folio) {
  const folioComparable = String(folio).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const venta = await consultarUno(
    `SELECT v.id_venta, v.folio, v.fecha, u.nombre AS cajero
     FROM ventas v JOIN usuarios u ON u.id_usuario = v.id_usuario
     WHERE REPLACE(UPPER(v.folio), '-', '') = ?`,
    [folioComparable]
  );
  if (!venta) return null;
  venta.items = await consultar(
    `SELECT dv.id_detalle_venta, dv.id_producto, p.codigo_interno, p.nombre, p.codigo_barras, p.stock,
            dv.cantidad AS vendidas, dv.precio_unitario AS precio, ${DEVUELTAS} AS devueltas
     FROM detalle_ventas dv JOIN productos p ON p.id_producto = dv.id_producto
     WHERE dv.id_venta = ?
     ORDER BY dv.id_detalle_venta`,
    [venta.id_venta]
  );
  return venta;
}

export async function obtenerIva() {
  const fila = await consultarUno("SELECT iva_porcentaje AS iva FROM configuracion WHERE id_config = 1");
  return fila ? fila.iva : 16;
}

// DEV-000021, DEV-000022, ...
async function siguienteFolio() {
  const fila = await consultarUno(
    "SELECT MAX(CAST(SUBSTR(folio, 5) AS INTEGER)) AS n FROM devoluciones WHERE folio LIKE 'DEV-%'"
  );
  return "DEV-" + String((fila && fila.n ? fila.n : 0) + 1).padStart(6, "0");
}

// Registra la devolución en UNA transacción: encabezado + detalle + movimiento de
// inventario (el trigger suma el stock). Vuelve a validar contra la base, por si
// otra persona devolvió algo mientras tanto. Lanza un Error si no se puede.
export function registrarDevolucion({ id_venta, id_detalle_venta, id_usuario, cantidad, motivo }) {
  return transaccion(async () => {
    const linea = await consultarUno(
      `SELECT dv.id_producto, dv.precio_unitario AS precio, dv.cantidad AS vendidas,
              ${DEVUELTAS} AS devueltas, p.stock
       FROM detalle_ventas dv JOIN productos p ON p.id_producto = dv.id_producto
       WHERE dv.id_detalle_venta = ? AND dv.id_venta = ?`,
      [id_detalle_venta, id_venta]
    );
    if (!linea) throw new Error("El artículo ya no pertenece a esa venta.");

    const disponibles = linea.vendidas - linea.devueltas;
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > disponibles) {
      throw new Error(`Solo hay ${disponibles} unidad(es) disponibles para devolver.`);
    }

    const folio = await siguienteFolio();
    const reembolso = redondear(cantidad * linea.precio);

    const devolucion = await ejecutar(
      "INSERT INTO devoluciones (folio, id_venta, id_usuario, motivo, total) VALUES (?, ?, ?, ?, ?)",
      [folio, id_venta, id_usuario, motivo, reembolso]
    );
    await ejecutar(
      `INSERT INTO detalle_devoluciones (id_devolucion, id_detalle_venta, id_producto, cantidad, precio_unitario, subtotal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [devolucion.id, id_detalle_venta, linea.id_producto, cantidad, linea.precio, reembolso]
    );
    await ejecutar(
      `INSERT INTO movimientos_inventario (id_producto, tipo_movimiento, cantidad, id_referencia, id_usuario)
       VALUES (?, 'devolucion', ?, ?, ?)`,
      [linea.id_producto, cantidad, devolucion.id, id_usuario]
    );

    const registro = await consultarUno("SELECT fecha FROM devoluciones WHERE id_devolucion = ?", [devolucion.id]);
    return {
      id_devolucion: devolucion.id,
      folio,
      fecha: registro.fecha,               // "AAAA-MM-DD HH:MM:SS"
      reembolso,
      vendidas: linea.vendidas,
      devueltas_previas: linea.devueltas,
      stock_antes: linea.stock,
      stock_despues: linea.stock + cantidad
    };
  });
}
