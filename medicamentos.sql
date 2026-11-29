BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "medicamentos" (
	"nombre"	TEXT NOT NULL,
	"lote"	NUMERIC,
	"id"	INTEGER,
	"proveedor"	TEXT,
	"feccad"	INTEGER,
	"fecing"	INTEGER,
	"cantidad"	NUMERIC,
	"precio"	NUMERIC,
	"clasificacion"	INTEGER,
	PRIMARY KEY("id" AUTOINCREMENT)
);
COMMIT;
