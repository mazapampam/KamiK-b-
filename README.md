# KamiKōbō POS · proyecto unificado (Ángel + Tetsu)

App web local: HTML/CSS/JS con **sql.js** (SQLite en el navegador) sobre `data/tienda_pos.db`,
con copia en `localStorage` (`kamikobo_pos_db`). Sin servidor. Abrir con un servidor estático
(p. ej. `npx serve` o Live Server) porque se usan módulos ES; requiere internet para cargar sql.js del CDN.

Usuarios de prueba: `admin / admin123` (Administrador) · `operador / operador123` (Operador).
Reiniciar la base: consola del navegador → `localStorage.removeItem('kamikobo_pos_db'); location.reload();`

## Quién hizo qué (tabla de responsables)
| Pantalla | Lógica | Interfaz | Origen en este zip |
|---|---|---|---|
| Inicio de sesión, Panel principal, Punto de venta, Historial, Reportes | Ángel | Iris | `kamiKobo.zip` |
| Usuarios y roles, Productos/Inventario, Compras, Devoluciones | Tetsu | Valentina | `KamiK-b-main.zip` (HTML, CSS, JS, SQL) |

## Arquitectura (capas)
- `js/database/conexion.js` — abre/migra/guarda la BD, `consultar`, `buscarUno`, `ejecutar` (devuelve `{id,cambios}`),
  `transaccion` (acepta función síncrona **o async**), hash de contraseñas, folios, formato de fecha/pesos, semillas.
- `js/database/consultas.js` — fachada **asíncrona** sobre conexion.js (`listo, consultar, consultarUno, ejecutar, transaccion, usuarioActual, cerrarSesion`). La usan los módulos de Tetsu. Misma base, misma transacción y misma sesión que los de Ángel.
- `js/modelos/` — clases de dominio (Ángel); `UsuarioSesion.js` guarda la sesión en `sessionStorage`.
- `js/<modulo>/<modulo>SQL.js` — SQL de la pantalla · `js/<modulo>/<modulo>.js` — eventos y pintado.
  - Ángel: `login`, `inicio`, `ventas`, `reportes`. Tetsu: `inventario`, `usuarios`, `compras`, `devoluciones`.
- `js/comun/` — lectura síncrona compartida (antes dentro de los módulos de Ángel y usada por ventas, reportes e inicio):
  `productosConsulta.js` (ex `inventarioSQL`), `usuariosConsulta.js` (ex `usuariosSQL`), `comprasConsulta.js` (ex `comprasSQL`), `buscador.js`.
  Así los SQL propios de Tetsu no chocan con los de Ángel.
- `js/main.js` — de Ángel: abre la BD, exige sesión, fija `body[data-rol]` y carga el módulo de la página.

## Cambios a la base de datos
Aplicados a `data/tienda_pos.db` (ver `data/migracion_tetsu.sql`) **y** repetidos de forma idempotente en `conexion.js`
(`migrarEsquema`) para copias viejas en localStorage; además rellena `FIG-001…` y `DEV-000001…` en registros existentes:
```sql
ALTER TABLE devoluciones ADD COLUMN folio TEXT;
CREATE UNIQUE INDEX ux_devoluciones_folio ON devoluciones(folio);
ALTER TABLE productos ADD COLUMN codigo_interno TEXT;
CREATE UNIQUE INDEX ux_productos_codigo_interno ON productos(codigo_interno);
```
Semillas añadidas: `codigo_interno` en los 9 productos de ejemplo y las 7 categorías que usan los filtros de Inventario.

## Otros cambios de integración
- `transaccion` ahora espera promesas (las funciones async de Tetsu hacían COMMIT antes de terminar).
- `ejecutar` no respalda a localStorage dentro de una transacción (solo al COMMIT).
- `inicializarBD` memoiza la apertura (varios módulos la piden a la vez).
- `usuariosSQL` de Tetsu usaba SHA-256 con `crypto.subtle`; ahora usa `hashClave/verificarClave` de conexion.js, para que
  un usuario creado en "Usuarios y roles" pueda iniciar sesión con el login de Ángel.
- `consultas.js` leía la sesión como id suelto; ahora lee `UsuarioSesion` (JSON), la misma del login.
- HTML de Tetsu: scripts con `type="module"` y sql.js, igual que el resto.
- `interacciones.css`: se conservó la versión de Ángel (incluye la de Tetsu más sugerencias y validaciones naranja).

## PENDIENTES / por verificar
1. **Nada se probó en navegador** (solo: sintaxis de todos los .js, imports y archivos enlazados existen, y la migración SQL). Primera prueba: login → Inventario → Compras → Ventas → Devoluciones → Reportes.
2. El ticket y la venta de Ángel (`ventas`) no muestran aún `codigo_interno` (el PDF de Figma muestra "ID interno: FIG-001").
3. El botón "Registrar devolución" de Venta confirmada no pasa el folio a `devoluciones.html`; Tetsu lo busca tecleando el folio.
4. Los reportes de devoluciones (`reportesSQL`) aún no usan la nueva columna `devoluciones.folio`.
5. Historial y Cierre de caja: se pintan desde `inicio/inicio.js`; falta validar la conciliación del cierre y la paginación.
6. Sesión del pie ("Sesión: Ana López / Administrador") en las páginas de Tetsu es texto estático; `inicio.js` lo reemplaza al cargar.
7. `js/database/tablas.js` y `js/reportes/tes.js` siguen vacíos; `js/modelos/Compra|Devolucion|Proveedor.js` ya no los usa ninguna pantalla (se dejaron por si Tetsu los quiere).
8. Hash de contraseñas: es el de demostración de Ángel (sal + hash propio), no bcrypt; documentarlo como limitación.
9. PDF "Reducción de Requerimientos": el reporte "Detalle de ventas" ya no es mínimo (se dejó, ya existe). Faltan los documentos (portada, intro, problemática, alcance, roles, modelo de BD y scripts).
10. Prueba de lector de códigos e impresión térmica/convencional en hardware real.
