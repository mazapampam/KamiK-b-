# KamiKōbō POS · proyecto unificado (Ángel + Tetsu)

App web local: HTML/CSS/JS con **sql.js** (SQLite en el navegador) sobre `data/tienda_pos.db`,
con copia en `localStorage` (`kamikobo_pos_db`). Sin servidor. Abrir con un servidor estático
(p. ej. `npx serve` o Live Server) porque se usan módulos ES; requiere internet para cargar sql.js del CDN.

Usuarios de prueba: `admin / admin123` (Administrador) · `operador / operador123` (Operador).
Reiniciar la base: consola del navegador → `localStorage.removeItem('kamikobo_pos_db'); location.reload();`

## Impresión directa del punto de venta en Windows

1. Confirma que Windows tenga instalada la impresora `POS58 Printer(2) 58mm` y que esté encendida.
2. Abre `Abrir-POS-Kiosco.bat` con doble clic. El acceso directo establece esa impresora como predeterminada y abre el POS en Google Chrome a pantalla completa.
3. Inicia sesión y usa Punto de venta. Al confirmar una venta, pedir la impresión del ticket de compra o ver el comprobante de una devolución, el ticket se envía automáticamente a `POS58 Printer(2) 58mm`, sin mostrar una ventana con el detalle del ticket; no tienes que escoger impresora. Mientras uses el POS kiosco, déjala como impresora predeterminada de Windows.

El acceso directo usa un perfil de Chrome separado para que la opción de impresión silenciosa no afecte tus otras ventanas de Chrome. Si la impresora no está instalada o no puede seleccionarse, el acceso directo muestra un error y no abre el POS. La impresión sin diálogo solo funciona abriendo el POS con este acceso directo; desde Chrome normal el navegador controla su propio diálogo de impresión. Para salir del modo kiosco, pulsa `Alt+F4`. Esta configuración es para Windows con Google Chrome instalado.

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

## Revisión de correcciones (interfaz, POS, compras, IVA…)
- **Nuevos archivos:** `js/comun/interfaz.js` (menú ☰ abre/cierra, Esc, clic fuera), `js/comun/escaner.js` (lector de códigos: procesa solo, limpia el campo, evita que el código caiga en cantidad/costo), `js/perfil/perfil.js` (Editar perfil y Cambiar contraseña), `assets/favicon.svg` y `assets/img/*.svg` (imágenes de login e inicio).
- **IVA:** el precio se captura sin IVA en Inventario y se **guarda con IVA incluido** (`productos.precio`). `Venta.calcular()` ya no suma IVA: desglosa subtotal/IVA a partir del total. Las semillas de `conexion.js` se guardan con IVA. **Las copias viejas en localStorage conservan precios sin IVA**: reiniciar la base (`localStorage.removeItem('kamikobo_pos_db')`) o re-guardar los productos.
- **Usuarios y roles:** sin columna «Acciones»; se edita con clic en la fila y desde la edición se activa/desactiva la cuenta.
- **Base de datos:** sin cambios de esquema.
- Pendiente: probar en navegador y con un lector físico; imágenes de productos de ejemplo (`assets/img/*.jpg`) no existen en el zip (preexistente).
- **Revisión 2:** ventana propia (no la nativa del navegador) al salir con una venta en curso; botón «Agregar producto» (antes «Código manual»), «Agregar otro producto» y «Agregar a la compra» en Compras; las imágenes de producto se reducen y se guardan dentro de la BD (data URL), ya no hace falta copiarlas a `assets/img/`; marcador `sin-imagen.svg` para productos sin foto; el botón «+» del carrito respeta el stock; Historial y Devoluciones muestran detalle dinámico; calendario en filtros Desde/Hasta; contraseñas de mínimo 8 caracteres también en Perfil.
- **Revisión 3:** `js/comun/ticket.js` define el formato único del ticket (venta y devolución) con datos del negocio (KamiKōbō, Valle de Bravo 129, Col. Valle Dorado, Mazatlán, +52 1 669 227 3557; **RFC y C.P. son inventados**, cámbialos en `NEGOCIO`); el comprobante de devolución ya se imprime (botón «Imprimir comprobante», ancho 48 mm imprimibles en papel de 58 mm); pie de página de «Devolución confirmada» reubicado debajo del panel de detalle; categorías de Inventario en barra lateral izquierda; Makima en el login; nueva ilustración en Inicio.
- **Revisión 4 (58 mm, código de barras, precios):** `js/comun/codigoBarras.js` genera Code 128 propio en SVG (sin librerías); los tickets de venta y de compra imprimen el código de barras del folio y el ticket mide 58 mm (48 mm imprimibles), tanto en pantalla como al imprimir. En **Devoluciones**, escanear el folio de un ticket de venta busca la venta sin pulsar Enter; un folio `CMP-…` avisa que es una compra a proveedor. **Inventario** permite capturar y editar únicamente el precio de venta (antes de IVA, se guarda con IVA incluido); no muestra ni pide el precio de compra. **Compras** registra el precio pagado al proveedor por unidad, la cantidad y el precio de venta con IVA incluido; al confirmar actualiza el costo interno del producto y `productos.precio` con el precio final capturado. Si cambia respecto al vigente aparece la ventana de confirmación; cancelar no registra nada. Solo el administrador entra a Compras (también por URL directa). Las tarjetas del Inicio son clicables en todo el cuadro (CSS puro). **Base de datos:** sin cambios de esquema.

## Correcciones (compras / devoluciones)
- **Módulos cargados dos veces:** `compras.html`, `inventario.html`, `usuarios.html` y `reportes.html` cargaban su script de página directamente **y** `main.js` también lo importaba (con otra URL por el `?v=`). Quedaban dos copias del módulo con estado distinto: en Compras el resumen se pisaba (no sumaba) y «Quitar» borraba todas las líneas. Ahora solo `main.js` carga los módulos de página.
- **Lector de códigos (`js/comun/escaner.js`):** con lector se usa solo lo que escribió el lector; ya no se concatena con el folio/código que seguía en el campo (en Devoluciones daba «V-000001V-000002», «venta no encontrada» y contadores en blanco).
- **Ticket de devolución:** ahora se imprime directo (ticket oculto , igual que Ventas y Compras), sin vista previa.
- **Devoluciones:** el ticket oculto se crea si falta en el HTML y un error al pintar la confirmación ya no se muestra como «No se pudo registrar» cuando la devolución sí se guardó.
- **Impresión de tickets (Punto de venta, Devoluciones, Historial):** `js/comun/impresion.js` imprime el ticket oculto para Ventas y Devoluciones. En Devoluciones el ticket oculto estaba dentro de `<main>` y la regla de impresión lo escondía (salía la hoja en blanco): ahora cuelga directo de `<body>`. El comprobante de devolución se arma antes de pintar la vista de confirmación y se imprime solo al confirmar (el botón «Imprimir comprobante» sirve para reimprimir). Los márgenes del ticket de Historial y consultas son los de Compras (`@page { margin: 2mm 5mm }`, 48 mm imprimibles). Se cambiaron los `?v=` de CSS/JS para que Chrome no use archivos viejos en caché.
