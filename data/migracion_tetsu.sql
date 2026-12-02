-- Cambios a la BD pedidos para los módulos de Tetsu (ya aplicados a tienda_pos.db)
ALTER TABLE devoluciones ADD COLUMN folio TEXT;
CREATE UNIQUE INDEX ux_devoluciones_folio ON devoluciones(folio);

ALTER TABLE productos ADD COLUMN codigo_interno TEXT;
CREATE UNIQUE INDEX ux_productos_codigo_interno ON productos(codigo_interno);
