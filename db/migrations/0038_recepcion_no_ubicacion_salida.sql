-- Migración 0038. Una recepción no puede usarse en la misma ubicación
-- de salida (origen) de la expedición (`UBICACION_SALIDA_ID`).
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

CREATE OR REPLACE FUNCTION recepciones_validar_ubicacion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  ubicacion_salida integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT e."UBICACION_SALIDA_ID"
    INTO ubicacion_salida
  FROM "EXPEDICIONES" AS e
  WHERE e."ID" = NEW."ID_EXPEDICION";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'expedicion inexistente' USING ERRCODE = '23503';
  END IF;

  IF ubicacion_salida IS NOT NULL
     AND ubicacion_salida = NEW."UBICACION_ID" THEN
    RAISE EXCEPTION 'recepcion en ubicacion de salida'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "RECEPCIONES_UBICACION_TRG"
  BEFORE INSERT OR UPDATE ON "RECEPCIONES"
  FOR EACH ROW
  EXECUTE FUNCTION recepciones_validar_ubicacion();

ALTER FUNCTION recepciones_validar_ubicacion() OWNER TO packing;

COMMIT;
