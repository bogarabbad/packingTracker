-- Migración 0048. LOTES_PRODUCTOS puede ligar opcionalmente a una
-- LOTES_REFERENCIAS del mismo lote (p. ej. folio packing por línea).
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

ALTER TABLE "LOTES_PRODUCTOS"
  ADD COLUMN "ID_LOTE_REFERENCIA" integer;

ALTER TABLE "LOTES_PRODUCTOS"
  ADD CONSTRAINT "LOTES_PRODUCTOS_ID_LOTE_REFERENCIA_FK"
    FOREIGN KEY ("ID_LOTE_REFERENCIA")
    REFERENCES "LOTES_REFERENCIAS" ("ID")
    ON DELETE SET NULL;

CREATE INDEX "LOTES_PRODUCTOS_ID_LOTE_REFERENCIA_IDX"
  ON "LOTES_PRODUCTOS" ("ID_LOTE_REFERENCIA");

CREATE OR REPLACE FUNCTION lotes_productos_validar()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  es_final boolean;
  entera boolean;
  referencia_lote integer;
BEGIN
  SELECT tipo."ES_FINAL" INTO es_final
  FROM "LOTES" AS lote
  JOIN "LOTES_TIPOS" AS tipo ON tipo."ID" = lote."ID_TIPO"
  WHERE lote."ID" = NEW."ID_LOTE";

  IF es_final IS NULL THEN
    RAISE EXCEPTION 'lote inexistente' USING ERRCODE = '23503';
  END IF;

  IF NOT es_final THEN
    RAISE EXCEPTION 'solo un lote final contiene productos' USING ERRCODE = '23514';
  END IF;

  SELECT "ENTERA" INTO entera
  FROM "UNIDADES"
  WHERE "ID" = NEW."ID_UNIDAD";

  IF entera IS NULL THEN
    RAISE EXCEPTION 'unidad inexistente' USING ERRCODE = '23503';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM "LOTES" AS lote
    JOIN "LOTES_TIPOS_UNIDADES" AS relacion ON relacion."ID_TIPO" = lote."ID_TIPO"
    WHERE lote."ID" = NEW."ID_LOTE"
      AND relacion."ID_UNIDAD" = NEW."ID_UNIDAD"
  ) THEN
    RAISE EXCEPTION 'la medida del producto no corresponde al tipo de lote' USING ERRCODE = '23514';
  END IF;

  IF entera AND NEW."CANTIDAD" <> trunc(NEW."CANTIDAD") THEN
    RAISE EXCEPTION 'la cantidad de esta unidad debe ser entera' USING ERRCODE = '23514';
  END IF;

  IF NEW."ID_LOTE_REFERENCIA" IS NOT NULL THEN
    SELECT "ID_LOTE" INTO referencia_lote
    FROM "LOTES_REFERENCIAS"
    WHERE "ID" = NEW."ID_LOTE_REFERENCIA";

    IF referencia_lote IS NULL THEN
      RAISE EXCEPTION 'referencia de lote inexistente' USING ERRCODE = '23503';
    END IF;

    IF referencia_lote IS DISTINCT FROM NEW."ID_LOTE" THEN
      RAISE EXCEPTION 'la referencia del producto debe pertenecer al mismo lote'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
