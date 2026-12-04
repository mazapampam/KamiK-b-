/* ============================================================
   Consultas SQL del módulo Ventas.
   La confirmación se hace en una transacción: cabecera + detalle
   + descuento de stock + movimiento de inventario.
   ============================================================ */
import { consultar, buscarUno, transaccion, fechaHora, siguienteFolio } from "../database/conexion.js";
import * as inventarioSQL from "../comun/productosConsulta.js";

export function ivaPorcentaje() {
  const fila = buscarUno("SELECT iva_porcentaje FROM configuracion LIMIT 1");
  return fila ? Number(fila.iva_porcentaje) : 16;
}

export function listar() {
  return consultar(`SELECT v.*, u.usuario AS cajero FROM ventas v
                    JOIN usuarios u ON u.id_usuario = v.id_usuario
                    ORDER BY v.fecha DESC`);
}

/* Desplegable de devoluciones/historial: buscar ventas por folio. */
export function buscarPorFolio(texto, limite = 8) {
  return consultar(`SELECT v.folio, v.fecha, v.total, u.usuario AS cajero
                    FROM ventas v JOIN usuarios u ON u.id_usuario = v.id_usuario
                    WHERE v.folio LIKE ? ORDER BY v.fecha DESC LIMIT ?`,
                   [`%${texto}%`, limite]);
}

export function porFolio(folio) {
  const venta = buscarUno(`SELECT v.*, u.usuario AS cajero, u.nombre AS nombre_cajero
                           FROM ventas v JOIN usuarios u ON u.id_usuario = v.id_usuario
                           WHERE v.folio = ?`, [folio]);
  if (!venta) return null;
  const lineas = consultar(`SELECT d.*, p.codigo_barras, p.nombre
                            FROM detalle_ventas d JOIN productos p ON p.id_producto = d.id_producto
                            WHERE d.id_venta = ?`, [venta.id_venta]);
  return { ...venta, lineas };
}

/* Confirmar la venta. Recibe un modelo Venta ya calculado. */
export function confirmar(venta, idUsuario) {
  return transaccion(() => {
    const folio = siguienteFolio("V", "V");
    const fecha = fechaHora();
    const resultado = consultar(`INSERT INTO ventas
      (folio, id_usuario, fecha, subtotal, iva, total, metodo_pago, monto_recibido, cambio)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      folio, idUsuario, fecha, venta.subtotal, venta.iva, venta.total,
      venta.metodo_pago, venta.monto_recibido, venta.cambio
    ]);
    const idVenta = resultado.insertId ?? Number(resultado[0]?.id_venta) ?? null;
    /* sql.js no expone insertId en exec(): lo sacamos por folio. */
    const idReal = idVenta || buscarUno("SELECT id_venta FROM ventas WHERE folio = ?", [folio]).id_venta;

    for (const linea of venta.lineas) {
      /* El trigger descuenta el stock con la cantidad negativa. */
      inventarioSQL.descontar(linea.id_producto, linea.cantidad, idUsuario, folio);
      consultar(`INSERT INTO detalle_ventas
        (id_venta, id_producto, cantidad, precio_unitario, subtotal)
        VALUES (?, ?, ?, ?, ?)`,
        [idReal, linea.id_producto, linea.cantidad, linea.precio_unitario, linea.subtotal]);
    }
    return porFolio(folio);
  });
}
