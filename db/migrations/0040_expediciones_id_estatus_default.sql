-- Migración 0040. DEFAULT 1 (ABIERTO) en EXPEDICIONES.ID_ESTATUS.
-- La 0036 lo dejó NOT NULL sin default; el INSERT de la API no enviaba
-- ID_ESTATUS y fallaba con 500. init.sql ya trae DEFAULT 1.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

ALTER TABLE "EXPEDICIONES"
  ALTER COLUMN "ID_ESTATUS" SET DEFAULT 1;

COMMIT;
