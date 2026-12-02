/* ============================================================
   Consultas SQL del módulo Compras: una compra confirmada
   incrementa existencias en la misma transacción.
   ============================================================ */
import { consultar, buscarUno, transaccion, fechaHora, siguienteFolio } from "../database/conexion.js";
import * as inventarioSQL from "../comun/productosConsulta.js";

export function proveedores() {
  return consultar("SELECT * FROM proveedores WHERE estado = 1 ORDER BY nombre");
}

export function listar() {
  return consultar(`SELECT c.*, p.nombre AS proveedor, u.usuario AS usuario
                    FROM compras c JOIN proveedores p ON p.id_proveedor = c.id_proveedor
                    JOIN usuarios u ON u.id_usuario = c.id_usuario ORDER BY c.fecha DESC`);
}

export function porFolio(folio) {
  const compra = buscarUno(`SELECT c.*, p.nombre AS proveedor, u.usuario AS usuario
                            FROM compras c JOIN proveedores p ON p.id_proveedor = c.id_proveedor
                            JOIN usuarios u ON u.id_usuario = c.id_usuario WHERE c.folio = ?`, [folio]);
  if (!compra) return null;
  const lineas = consultar(`SELECT d.*, pr.codigo_barras, pr.nombre
                            FROM detalle_compras d JOIN productos pr ON pr.id_producto = d.id_producto
                            WHERE d.id_compra = ?`, [compra.id_compra]);
  return { ...compra, lineas };
}

export function confirmar(compra, idUsuario) {
  return transaccion(() => {
    const folio = siguienteFolio("CMP", "CMP");
    const fecha = fechaHora();
    consultar(`INSERT INTO compras (folio, id_proveedor, id_usuario, fecha, total)
               VALUES (?, ?, ?, ?, ?)`,
              [folio, compra.id_proveedor, idUsuario, fecha, compra.total]);
    const idCompra = buscarUno("SELECT id_compra FROM compras WHERE folio = ?", [folio]).id_compra;

    for (const linea of compra.lineas) {
      consultar(`INSERT INTO detalle_compras
                 (id_compra, id_producto, cantidad, costo_unitario, subtotal)
                 VALUES (?, ?, ?, ?, ?)`,
                [idCompra, linea.id_producto, linea.cantidad, linea.costo_unitario, linea.subtotal]);
      /* El trigger suma el stock con la cantidad positiva. */
      inventarioSQL.incrementar(linea.id_producto, linea.cantidad, idUsuario, folio);
    }
    return porFolio(folio);
  });
}
