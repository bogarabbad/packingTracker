-- Migración 0044. Matriz operativa de roles:
--   chofer → solo tránsito (iniciar / llegar / salir)
--   empacador → lotes + recepciones
--   embarque → cargar/descargar lotes (sin tránsito ni recepciones)
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

INSERT INTO "PERMISOS" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES
  (66, 'expediciones.iniciar', 'Iniciar expedición', 'Poner en tránsito una expedición cerrada', true),
  (67, 'expediciones.llegar', 'Estacionar expedición', 'Marcar llegada a destino (pendiente de recepción)', true),
  (68, 'expediciones.salir', 'Salir de destino', 'Reanudar tránsito tras recepción en destino', true)
ON CONFLICT ("ID") DO NOTHING;

INSERT INTO "ROLES" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES (
  5,
  'chofer',
  'Chofer',
  'Opera expediciones en tránsito: iniciar viaje, llegada y salida de destino',
  true
)
ON CONFLICT ("ID") DO UPDATE
SET
  "CODIGO" = EXCLUDED."CODIGO",
  "NOMBRE" = EXCLUDED."NOMBRE",
  "DESCRIPCION" = EXCLUDED."DESCRIPCION",
  "ES_SEMILLA" = true;

UPDATE "ROLES"
SET
  "DESCRIPCION" = 'Opera lotes, productos, referencias, origen y recepciones'
WHERE "CODIGO" = 'empacador';

UPDATE "ROLES"
SET
  "DESCRIPCION" = 'Opera expediciones: crear/cerrar y cargar/descargar lotes'
WHERE "CODIGO" = 'embarque';

-- Empacador: recepciones (antes en embarque).
INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 2, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" IN (
  'recepciones.crear',
  'recepciones.editar',
  'recepciones_lotes.crear',
  'recepciones_lotes.editar'
)
ON CONFLICT ("ROL_ID", "PERMISO_ID") DO NOTHING;

-- Embarque: quitar recepciones; conservar crear/editar expedición y carga/descarga.
-- El tránsito (iniciar/llegar/salir) queda solo en chofer vía permisos nuevos.
DELETE FROM "ROLES_PERMISOS" AS rp
USING "PERMISOS" AS p
WHERE rp."PERMISO_ID" = p."ID"
  AND rp."ROL_ID" = 3
  AND rp."ES_SEMILLA" = true
  AND p."CODIGO" IN (
    'recepciones.crear',
    'recepciones.editar',
    'recepciones_lotes.crear',
    'recepciones_lotes.editar'
  );

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 3, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" = 'expediciones_lotes.eliminar'
ON CONFLICT ("ROL_ID", "PERMISO_ID") DO NOTHING;

-- Supervisor: sin tránsito; sí descarga de lotes.
DELETE FROM "ROLES_PERMISOS" AS rp
USING "PERMISOS" AS p
WHERE rp."PERMISO_ID" = p."ID"
  AND rp."ROL_ID" = 4
  AND rp."ES_SEMILLA" = true
  AND p."CODIGO" IN (
    'expediciones.iniciar',
    'expediciones.llegar',
    'expediciones.salir'
  );

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 4, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" = 'expediciones_lotes.eliminar'
ON CONFLICT ("ROL_ID", "PERMISO_ID") DO NOTHING;

-- Admin: los tres permisos nuevos.
INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 1, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" IN (
  'expediciones.iniciar',
  'expediciones.llegar',
  'expediciones.salir'
)
ON CONFLICT ("ROL_ID", "PERMISO_ID") DO NOTHING;

-- Chofer: solo tránsito + lecturas operativas (sin editar expedición genérica).
DELETE FROM "ROLES_PERMISOS"
WHERE "ROL_ID" = 5
  AND "ES_SEMILLA" = true;

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 5, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" IN (
  'expediciones.leer',
  'expediciones.iniciar',
  'expediciones.llegar',
  'expediciones.salir',
  'expediciones_lotes.leer',
  'unidades_transporte.leer',
  'ubicaciones.leer',
  'recepciones.leer',
  'recepciones_lotes.leer'
);

SELECT setval(
  pg_get_serial_sequence('"PERMISOS"', 'ID'),
  (SELECT MAX("ID") FROM "PERMISOS")
);
SELECT setval(
  pg_get_serial_sequence('"ROLES"', 'ID'),
  (SELECT MAX("ID") FROM "ROLES")
);
SELECT setval(
  pg_get_serial_sequence('"ROLES_PERMISOS"', 'ID'),
  (SELECT MAX("ID") FROM "ROLES_PERMISOS")
);

COMMIT;
