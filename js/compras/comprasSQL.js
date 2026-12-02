/* ============================================
   Archivo: js/compras/comprasSQL.js
   Propósito: consultas SQL del módulo de compras.
   ============================================ */
import { consultar, consultarUno, ejecutar, transaccion } from "../database/consultas.js";

/* ---------- Utilidades (antes en utilidades.js) ---------- */
const redondear = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function listarProveedores() {
  return consultar("SELECT id_proveedor, nombre FROM proveedores WHERE estado = 1 ORDER BY nombre");
}

// Solo los productos activos pueden comprarse.
export function listarProductosActivos() {
  return consultar(
    "SELECT id_producto, codigo_interno, codigo_barras, nombre, costo, stock FROM productos WHERE estado = 1 ORDER BY codigo_interno"
  );
}

// CMP-2026-0001, CMP-2026-0002, ... (el consecutivo se reinicia cada año)
export async function siguienteFolio(anio) {
  const fila = await consultarUno(
    "SELECT MAX(CAST(SUBSTR(folio, 10) AS INTEGER)) AS n FROM compras WHERE folio LIKE ?",
    [`CMP-${anio}-%`]
  );
  const numero = (fila && fila.n ? fila.n : 0) + 1;
  return `CMP-${anio}-${String(numero).padStart(4, "0")}`;
}

// Registra la compra completa en una sola transacción:
// encabezado + detalle + movimiento de inventario (el trigger suma el stock).
// fecha: "AAAA-MM-DD HH:MM:SS"  ·  lineas: [{ id_producto, cantidad, costo, nombre }]
export function registrarCompra({ id_proveedor, id_usuario, fecha, lineas }) {
  return transaccion(async () => {
    const folio = await siguienteFolio(fecha.slice(0, 4));
    const total = redondear(lineas.reduce((suma, l) => suma + l.cantidad * l.costo, 0));

    const compra = await ejecutar(
      "INSERT INTO compras (folio, id_proveedor, id_usuario, fecha, total) VALUES (?, ?, ?, ?, ?)",
      [folio, id_proveedor, id_usuario, fecha, total]
    );

    const detalle = [];
    for (const l of lineas) {
      const antes = await consultarUno("SELECT stock FROM productos WHERE id_producto = ?", [l.id_producto]);
      const subtotal = redondear(l.cantidad * l.costo);

      await ejecutar(
        `INSERT INTO detalle_compras (id_compra, id_producto, cantidad, costo_unitario, subtotal)
         VALUES (?, ?, ?, ?, ?)`,
        [compra.id, l.id_producto, l.cantidad, l.costo, subtotal]
      );
      await ejecutar(
        `INSERT INTO movimientos_inventario (id_producto, tipo_movimiento, cantidad, id_referencia, id_usuario)
         VALUES (?, 'compra', ?, ?, ?)`,
        [l.id_producto, l.cantidad, compra.id, id_usuario]
      );
      // El costo del producto queda con el de la última compra.
      await ejecutar("UPDATE productos SET costo = ? WHERE id_producto = ?", [l.costo, l.id_producto]);

      detalle.push({ ...l, subtotal, antes: antes.stock, despues: antes.stock + l.cantidad });
    }
    return { id_compra: compra.id, folio, total, detalle };
  });
}
