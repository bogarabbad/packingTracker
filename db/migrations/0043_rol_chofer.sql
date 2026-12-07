-- Migración 0043. Rol semilla `chofer` para expediciones en tránsito
-- (iniciar, llegar, salir). No editar este archivo. El siguiente cambio
-- va en una migración nueva y debe reflejarse en db/init.sql.

BEGIN;

INSERT INTO "ROLES" ("ID", "CODIGO", "NOMBRE", "DESCRIPCION", "ES_SEMILLA")
VALUES (
  5,
  'chofer',
  'Chofer',
  'Opera expediciones en tránsito: iniciar viaje, llegada y salida de destino',
  true
);

INSERT INTO "ROLES_PERMISOS" ("ROL_ID", "PERMISO_ID", "ES_SEMILLA")
SELECT 5, p."ID", true
FROM "PERMISOS" AS p
WHERE p."CODIGO" IN (
  'expediciones.leer',
  'expediciones.editar',
  'expediciones_lotes.leer',
  'unidades_transporte.leer',
  'ubicaciones.leer',
  'recepciones.leer',
  'recepciones_lotes.leer'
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
