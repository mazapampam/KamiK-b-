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

export async function crearProveedor({ nombre, telefono, correo, direccion }) {
  const nombreLimpio = String(nombre ?? "").trim();
  if (!nombreLimpio) throw new Error("Escribe el nombre del proveedor.");

  const existente = await consultarUno(
    "SELECT id_proveedor, estado FROM proveedores WHERE LOWER(TRIM(nombre)) = LOWER(?)",
    [nombreLimpio]
  );
  if (existente?.estado === 1) throw new Error("Ya existe un proveedor activo con ese nombre.");
  if (existente) {
    await ejecutar(
      `UPDATE proveedores SET telefono = ?, correo = ?, direccion = ?, estado = 1
       WHERE id_proveedor = ?`,
      [String(telefono ?? "").trim(), String(correo ?? "").trim(), String(direccion ?? "").trim(), existente.id_proveedor]
    );
    return existente.id_proveedor;
  }

  const resultado = await ejecutar(
    `INSERT INTO proveedores (nombre, telefono, correo, direccion, estado)
     VALUES (?, ?, ?, ?, 1)`,
    [nombreLimpio, String(telefono ?? "").trim(), String(correo ?? "").trim(), String(direccion ?? "").trim()]
  );
  return resultado.id;
}

export async function quitarProveedor(id) {
  const resultado = await ejecutar(
    "UPDATE proveedores SET estado = 0 WHERE id_proveedor = ? AND estado = 1",
    [id]
  );
  if (!resultado.cambios) throw new Error("El proveedor ya no está disponible.");
}

// Solo los productos activos pueden comprarse.
export function listarProductosActivos() {
  return consultar(
    "SELECT id_producto, codigo_interno, codigo_barras, nombre, costo, precio, stock FROM productos WHERE estado = 1 ORDER BY codigo_interno"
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
// fecha: "AAAA-MM-DD HH:MM:SS"  ·  lineas: [{ id_producto, cantidad, costo, nombre, precio }]
// precio = precio de venta nuevo (IVA incluido). Si cambió respecto al vigente, se actualiza
// productos.precio dentro de la misma transacción (todo o nada).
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
      const antes = await consultarUno("SELECT stock, precio FROM productos WHERE id_producto = ?", [l.id_producto]);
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

      // El precio de venta del producto queda con el capturado en la compra (solo si cambió).
      const precioAntes = Number(antes.precio);
      const cambioPrecio = l.precio !== undefined && l.precio !== null && Math.abs(redondear(l.precio) - precioAntes) >= 0.005;
      if (cambioPrecio) {
        await ejecutar("UPDATE productos SET precio = ? WHERE id_producto = ?", [redondear(l.precio), l.id_producto]);
      }

      detalle.push({ ...l, subtotal, antes: antes.stock, despues: antes.stock + l.cantidad,
                     precioAntes, precioNuevo: cambioPrecio ? redondear(l.precio) : precioAntes, cambioPrecio });
    }
    return { id_compra: compra.id, folio, total, detalle };
  });
}
