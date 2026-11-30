-- Migración 0039. Permiso `ubicaciones.todas` y rol `supervisor`.
-- Sin ese permiso, expediciones y recepciones solo en USUARIOS.UBICACION_ID.
-- Con el permiso (admin o supervisor) se opera en cualquier ubicación.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

INSERT INTO "PERMISOS" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES (
  65,
  'ubicaciones.todas',
  'Operar en cualquier ubicación',
  'Crear expediciones y recepciones fuera de la ubicación asignada al usuario',
  true
);

INSERT INTO "ROLES" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES (
  4,
  'supervisor',
  'Supervisor',
  'Expediciones y recepciones en cualquier ubicación',
  true
);

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 1, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" = 'ubicaciones.todas';

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 4, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" LIKE '%.leer';

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 4, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" IN (
  'expediciones.crear',
  'expediciones.editar',
  'expediciones_lotes.crear',
  'expediciones_lotes.editar',
  'recepciones.crear',
  'recepciones.editar',
  'recepciones_lotes.crear',
  'recepciones_lotes.editar',
  'unidades_transporte.crear',
  'unidades_transporte.editar',
  'ubicaciones.todas'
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
