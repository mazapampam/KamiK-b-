/* ============================================================
   js/database/conexion.js
   SQLite local con sql.js sobre data/tienda_pos.db + localStorage.
   Aquí están las utilidades que usan TODOS los módulos:
   consultar, ejecutar, transaccion, folios, hash y datos semilla.
   ============================================================ */

let db = null;
const CLAVE_BD = "kamikobo_pos_db";

/* ---------- utilidades de dinero / fecha ---------- */
export function aPesos(valor) {
  return Number(valor || 0).toFixed(2);
}
export function fechaHora(fecha = new Date()) {
  const dos = n => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ` +
         `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
}

/* ---------- contraseñas con sal (nunca texto plano) ---------- */
function hashInterno(texto) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < texto.length; i++) {
    a = Math.imul(a ^ texto.charCodeAt(i), 16777619);
    b = Math.imul(b + texto.charCodeAt(i), 16777619);
  }
  return (a >>> 0).toString(16).padStart(8, '0') +
         (b >>> 0).toString(16).padStart(8, '0');
}
export function hashClave(clave) {
  const sal = Math.random().toString(36).slice(2, 10);
  return `demo$${sal}$${hashInterno(sal + String(clave))}`;
}
export function verificarClave(clave, guardada) {
  const partes = String(guardada || '').split('$');
  if (partes.length !== 3 || partes[0] !== 'demo') return false;
  return hashInterno(partes[1] + String(clave)) === partes[2];
}

/* ---------- consultas parametrizadas ---------- */
// sql.js no acepta undefined: se guarda como NULL.
const limpiar = params => params.map(v => (v === undefined ? null : v));

export function consultar(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(limpiar(params));
  const filas = [];
  while (stmt.step()) filas.push(stmt.getAsObject());
  stmt.free();
  return filas;
}
export function buscarUno(sql, params = []) {
  return consultar(sql, params)[0] || null;
}

export function guardarTicketMovimiento(tipo, idMovimiento, contenido) {
  if (!db) throw new Error("La base de datos no está inicializada.");
  if (!tipo || !Number.isInteger(Number(idMovimiento)) || !contenido) {
    throw new Error("No se puede guardar el ticket: faltan datos del movimiento.");
  }
  db.run(
    `INSERT OR REPLACE INTO tickets_movimientos (tipo, id_movimiento, contenido)
     VALUES (?, ?, ?)`,
    [tipo, Number(idMovimiento), contenido]
  );
  if (profundidad === 0) respaldarBD();
}

let profundidad = 0; // > 0 mientras hay una transacción abierta

/* INSERT/UPDATE/DELETE -> { id, cambios }. Fuera de una transacción guarda la
   base; dentro, se guarda al hacer COMMIT. */
export function ejecutar(sql, params = []) {
  db.run(sql, limpiar(params));
  const cambios = db.getRowsModified();
  const fila = db.exec("SELECT last_insert_rowid() AS id")[0];
  const id = fila ? fila.values[0][0] : null;
  if (profundidad === 0) respaldarBD();
  return { id, cambios };
}

/* Transacción SQLite: todo o nada (apdo. 3.3 del PDF).
   Acepta funciones normales (síncronas) o async: si fn devuelve una promesa,
   el COMMIT/ROLLBACK se hace cuando la promesa termina. */
export function transaccion(fn) {
  if (profundidad > 0) return fn();           // ya hay una abierta: se reutiliza
  db.run("BEGIN");
  profundidad++;
  const cerrar = (ok) => {
    profundidad--;
    if (ok) { db.run("COMMIT"); respaldarBD(); }
    else { try { db.run("ROLLBACK"); } catch (_) { /* sin transacción activa */ } }
  };
  let resultado;
  try { resultado = fn(); }
  catch (error) { cerrar(false); throw error; }
  if (resultado && typeof resultado.then === "function") {
    return resultado.then(v => { cerrar(true); return v; },
                          e => { cerrar(false); throw e; });
  }
  cerrar(true);
  return resultado;
}

/* Folios consecutivos. Se llama DENTRO de una transacción. */
export function siguienteFolio(tipo, prefijo) {
  db.run("CREATE TABLE IF NOT EXISTS folios (tipo TEXT PRIMARY KEY, ultimo INTEGER DEFAULT 0)");
  db.run("INSERT OR IGNORE INTO folios (tipo, ultimo) VALUES (?, 0)", [tipo]);
  db.run("UPDATE folios SET ultimo = ultimo + 1 WHERE tipo = ?", [tipo]);
  const fila = buscarUno("SELECT ultimo FROM folios WHERE tipo = ?", [tipo]);
  return `${prefijo}-${String(fila.ultimo).padStart(6, '0')}`;
}

/* ---------- apertura de la base ---------- */
/* Una sola apertura aunque varios módulos la pidan a la vez (evita dos copias de la base). */
let abriendo = null;
export function inicializarBD() {
  if (!abriendo) abriendo = abrirBD().catch(e => { abriendo = null; throw e; });
  return abriendo;
}

async function abrirBD() {
  if (db) return db;

  const SQL = await window.initSqlJs({
    locateFile: archivo =>
      `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${archivo}`
  });

  const guardado = localStorage.getItem(CLAVE_BD);
  let cambios = false;

  if (guardado) {
    db = new SQL.Database(new Uint8Array(JSON.parse(guardado)));
  } else {
    const rutaBD = new URL("../../data/tienda_pos.db", import.meta.url);
    const respuesta = await fetch(rutaBD);
    if (!respuesta.ok) throw new Error("No se pudo cargar la base de datos");
    db = new SQL.Database(new Uint8Array(await respuesta.arrayBuffer()));
    cambios = true;
  }

  db.run("PRAGMA foreign_keys = ON;");

  /* El archivo original traía un marcador en vez de contraseña. */
  const marcador = db.exec(
    "SELECT id_usuario FROM usuarios WHERE contrasena = 'REEMPLAZAR_CON_HASH'"
  );
  if (marcador.length > 0) {
    db.run("UPDATE usuarios SET contrasena = ? WHERE contrasena = 'REEMPLAZAR_CON_HASH'",
           [hashClave("admin123")]);
    cambios = true;
  }

  if (migrarEsquema()) cambios = true;
  if (sembrarDatos()) cambios = true;
  if (cambios || !guardado) respaldarBD();
  return db;
}

/* ---------- migraciones del esquema (idempotentes) ----------
   Equivalen a las sentencias:
     ALTER TABLE devoluciones ADD COLUMN folio TEXT;
     CREATE UNIQUE INDEX ux_devoluciones_folio ON devoluciones(folio);
     ALTER TABLE productos ADD COLUMN codigo_interno TEXT;
     CREATE UNIQUE INDEX ux_productos_codigo_interno ON productos(codigo_interno);
   Se repiten aquí porque el navegador puede tener una copia vieja de la base
   en localStorage. Si la columna ya existe, no se hace nada. */
function agregarColumna(tabla, columna) {
  const existe = consultar(`PRAGMA table_info(${tabla})`).some(c => c.name === columna);
  if (!existe) { db.run(`ALTER TABLE ${tabla} ADD COLUMN ${columna} TEXT`); return true; }
  return false;
}
function migrarEsquema() {
  let cambio = false;
  const existenTickets = consultar(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tickets_movimientos'"
  ).length > 0;
  db.run(`CREATE TABLE IF NOT EXISTS tickets_movimientos (
    tipo TEXT NOT NULL,
    id_movimiento INTEGER NOT NULL,
    contenido TEXT NOT NULL,
    PRIMARY KEY (tipo, id_movimiento)
  )`);
  if (!existenTickets) cambio = true;
  if (agregarColumna("productos", "codigo_interno")) cambio = true;
  if (agregarColumna("devoluciones", "folio")) cambio = true;
  db.run("CREATE UNIQUE INDEX IF NOT EXISTS ux_productos_codigo_interno ON productos(codigo_interno)");
  db.run("CREATE UNIQUE INDEX IF NOT EXISTS ux_devoluciones_folio ON devoluciones(folio)");

  /* Productos sin imagen: marcador visible en lugar de un icono roto. */
  db.run("UPDATE productos SET imagen_ruta = '../assets/img/sin-imagen.svg' WHERE imagen_ruta IS NULL OR imagen_ruta = ''");

  /* Rellena los registros que ya existían sin código/folio. */
  const sinCodigo = consultar("SELECT id_producto FROM productos WHERE codigo_interno IS NULL OR codigo_interno = '' ORDER BY id_producto");
  if (sinCodigo.length) {
    let n = consultar("SELECT COALESCE(MAX(CAST(SUBSTR(codigo_interno, 5) AS INTEGER)), 0) AS n FROM productos WHERE codigo_interno LIKE 'FIG-%'")[0].n;
    for (const f of sinCodigo) {
      db.run("UPDATE productos SET codigo_interno = ? WHERE id_producto = ?",
             ["FIG-" + String(++n).padStart(3, "0"), f.id_producto]);
    }
    cambio = true;
  }
  const sinFolio = consultar("SELECT id_devolucion FROM devoluciones WHERE folio IS NULL OR folio = '' ORDER BY id_devolucion");
  if (sinFolio.length) {
    let n = consultar("SELECT COALESCE(MAX(CAST(SUBSTR(folio, 5) AS INTEGER)), 0) AS n FROM devoluciones WHERE folio LIKE 'DEV-%'")[0].n;
    for (const f of sinFolio) {
      db.run("UPDATE devoluciones SET folio = ? WHERE id_devolucion = ?",
             ["DEV-" + String(++n).padStart(6, "0"), f.id_devolucion]);
    }
    cambio = true;
  }
  return cambio;
}

/* ---------- datos de prueba (solo si falta algo) ---------- */
function sembrarDatos() {
  let cambio = false;

  if (consultar("SELECT COUNT(*) AS n FROM usuarios")[0].n < 2) {
    db.run(`INSERT OR IGNORE INTO usuarios
            (nombre, usuario, contrasena, rol, estado, fecha_creacion)
            VALUES (?, ?, ?, ?, 1, ?)`,
           ["Luis Pérez", "operador", hashClave("operador123"), "Operador", fechaHora()]);
    cambio = true;
  }

  /* Categorías que usa el inventario (las "chips" de la pantalla). */
  if (consultar("SELECT COUNT(*) AS n FROM categorias")[0].n <= 1) {
    for (const nombre of ["Figuras estáticas", "Figuras articuladas", "Figuras chibi",
                          "Figuras escala", "Armables", "Devoluciones", "Artículos dañados"]) {
      db.run("INSERT OR IGNORE INTO categorias (nombre, descripcion, estado, fecha_creacion) VALUES (?, ?, 1, ?)",
             [nombre, nombre, fechaHora()]);
    }
    cambio = true;
  }

  if (consultar("SELECT COUNT(*) AS n FROM proveedores")[0].n === 0) {
    db.run(`INSERT INTO proveedores (nombre, telefono, correo, direccion, estado, fecha_creacion)
            VALUES ('Distribuidora Sakura', '55 1111 2222', 'ventas@sakura.mx', 'Centro 12', 1, ?)`,
           [fechaHora()]);
    db.run(`INSERT INTO proveedores (nombre, telefono, correo, direccion, estado, fecha_creacion)
            VALUES ('Kawai Import', '55 3333 4444', 'contacto@kawai.mx', 'Norte 45', 1, ?)`,
           [fechaHora()]);
    cambio = true;
  }

  if (consultar("SELECT COUNT(*) AS n FROM productos")[0].n === 0) {
    const catalogo = [
      ['7501234567893', 'Sakura · primavera', 'Figura decorativa', 620, 480, 12],
      ['7501234567894', 'Kanade', 'Figura decorativa', 480, 350, 8],
      ['7501234567895', 'Hatsune Miku', 'Edición especial', 850, 600, 6],
      ['7501234567896', 'Gudetama', 'Figura mini', 350, 220, 20],
      ['7501234567897', 'Totoro', 'Edición coleccionista', 990, 700, 5],
      ['7501234567898', 'Pikachu', 'Figura mini', 150, 90, 30],
      ['7501234567899', 'Keroppi', 'Figura mini', 240, 150, 15],
      ['7501234567900', 'Hello Kitty', 'Edición especial', 780, 540, 9],
      ['7501234567909', 'Sakura · verano', 'Edición promocional', 850, 500, 7]
    ];
    const cats = consultar("SELECT id_categoria FROM categorias WHERE estado = 1 ORDER BY id_categoria").map(c => c.id_categoria);
    let i = 0;
    for (const [codigo, nombre, desc, precio, costo, stock] of catalogo) {
      i++;
      db.run(`INSERT INTO productos
              (codigo_interno, codigo_barras, nombre, id_categoria, stock, descripcion, precio, costo,
               imagen_ruta, estado, fecha_creacion)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, '../assets/img/sin-imagen.svg', 1, ?)`,
             ["FIG-" + String(i).padStart(3, "0"), codigo, nombre, cats[i % cats.length],
              stock, desc, precio, costo, fechaHora()]);
    }
    /* NO insertar movimientos aquí: el trigger trg_mi_actualiza_stock
       sumaría el stock otra vez. El stock inicial ya va en el INSERT. */
    cambio = true;
  }
  return cambio;
}

export function obtenerBD() {
  if (!db) throw new Error("La base de datos no está inicializada");
  return db;
}

export function respaldarBD() {
  if (!db) throw new Error("La base de datos no está inicializada");
  const datos = db.export();
  try {
    localStorage.setItem(CLAVE_BD, JSON.stringify(Array.from(datos)));
  } finally {
    db.run("PRAGMA foreign_keys = ON;");
  }
}
