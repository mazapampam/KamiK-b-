/* ============================================================
   js/database/consultas.js
   Capa de acceso a datos ASÍNCRONA que usan los módulos de Tetsu
   (inventario, usuarios, compras, devoluciones). Se apoya en conexion.js,
   que es quien abre, migra y guarda la base. Los módulos de Ángel (ventas,
   reportes, inicio, login) usan conexion.js directamente (versión síncrona).
   Los dos comparten la MISMA base, la MISMA transacción y la MISMA sesión.
   ============================================================ */
import * as bd from "./conexion.js";
import { usuarioSession } from "../modelos/UsuarioSesion.js";

/* Espera a que la base esté lista. Varias llamadas comparten la misma apertura. */
let abriendo = null;
export function listo() {
  if (!abriendo) {
    abriendo = bd.inicializarBD().catch(error => { abriendo = null; throw error; });
  }
  return abriendo;
}

/* SELECT -> arreglo de objetos */
export async function consultar(sql, params = []) {
  await listo();
  return bd.consultar(sql, params);
}
/* SELECT -> primer objeto o null */
export async function consultarUno(sql, params = []) {
  await listo();
  return bd.buscarUno(sql, params);
}
/* INSERT / UPDATE / DELETE -> { id, cambios } */
export async function ejecutar(sql, params = []) {
  await listo();
  return bd.ejecutar(sql, params);
}
/* Todo o nada: COMMIT si funciona, ROLLBACK si lanza un error. */
export async function transaccion(funcion) {
  await listo();
  return bd.transaccion(funcion);
}

/* ---------- Sesión (compartida con js/modelos/UsuarioSesion.js) ---------- */
/* Usuario en sesión { id, nombre, rol } o null si no hay sesión o la cuenta
   ya no existe / está inactiva (se vuelve a leer de la base). */
export async function usuarioActual() {
  await listo();
  const sesion = usuarioSession.cargar();
  if (!sesion) return null;
  return bd.buscarUno(
    "SELECT id_usuario AS id, nombre, rol FROM usuarios WHERE id_usuario = ? AND estado = 1",
    [sesion.id]
  );
}
export function cerrarSesion() {
  usuarioSession.cerrar();
}
