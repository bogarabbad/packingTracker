-- Migración 0049. Permiso de lectura para trazabilidad web por referencia.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

INSERT INTO "PERMISOS" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES (
  69,
  'trazabilidad.leer',
  'Leer trazabilidad',
  'Consultar la trazabilidad operativa por referencia',
  true
)
ON CONFLICT ("ID") DO NOTHING;

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT rol."ID", permiso."ID", true
FROM "ROLES" AS rol
JOIN "PERMISOS" AS permiso ON permiso."CODIGO" = 'trazabilidad.leer'
WHERE rol."CODIGO" IN ('admin', 'empacador', 'embarque', 'supervisor', 'chofer')
ON CONFLICT ("ROL_ID", "PERMISO_ID") DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('"PERMISOS"', 'ID'),
  (SELECT MAX("ID") FROM "PERMISOS")
);
SELECT setval(
  pg_get_serial_sequence('"ROLES_PERMISOS"', 'ID'),
  (SELECT MAX("ID") FROM "ROLES_PERMISOS")
);

COMMIT;
