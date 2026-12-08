-- Migración 0045. Chofer que toma la expedición en tránsito.
-- Al iniciar (CERRADO → TRANSITO) se asigna CHOFER_USUARIO_ID.
-- Solo ese chofer (o admin) puede marcar llegada / salir de destino.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

ALTER TABLE "EXPEDICIONES"
  ADD COLUMN "CHOFER_USUARIO_ID" integer;

ALTER TABLE "EXPEDICIONES"
  ADD CONSTRAINT "EXPEDICIONES_CHOFER_USUARIO_ID_FK"
    FOREIGN KEY ("CHOFER_USUARIO_ID") REFERENCES "USUARIOS" ("ID");

ALTER TABLE "EXPEDICIONES"
  ADD CONSTRAINT "EXPEDICIONES_CHOFER_USUARIO_ID_CHK"
    CHECK ("CHOFER_USUARIO_ID" IS NULL OR "CHOFER_USUARIO_ID" > 0);

CREATE INDEX "EXPEDICIONES_CHOFER_USUARIO_ID_IDX"
  ON "EXPEDICIONES" ("CHOFER_USUARIO_ID");

-- El tránsito solo ocurre con POST /expediciones/{id}/iniciar (asigna chofer).
-- Fijar UBICACION_SALIDA_ID ya no avanza a TRANSITO.
CREATE OR REPLACE FUNCTION expediciones_estatus_despues_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM expedicion_registrar_estatus(NEW."ID", 1);

  IF NEW."FECHA_CIERRE" IS NOT NULL THEN
    PERFORM expedicion_registrar_estatus(NEW."ID", 2);
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION expediciones_estatus_despues_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  estatus_actual integer;
BEGIN
  SELECT e."ID_ESTATUS" INTO estatus_actual
  FROM "EXPEDICIONES" AS e
  WHERE e."ID" = NEW."ID";

  IF OLD."FECHA_CIERRE" IS NULL
     AND NEW."FECHA_CIERRE" IS NOT NULL
     AND estatus_actual = 1 THEN
    PERFORM expedicion_registrar_estatus(NEW."ID", 2);
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION expediciones_estatus_despues_insert() OWNER TO packing;
ALTER FUNCTION expediciones_estatus_despues_update() OWNER TO packing;

COMMIT;
