-- Un padre embarcado/recibido (o ancestro) no admite agregar ni quitar hijos.
-- El estatus embarcado se considera heredado por la cadena PADRE_ID.

CREATE OR REPLACE FUNCTION lote_ancestro_en_transito(p_lote_id integer)
RETURNS boolean
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  actual_id integer := p_lote_id;
  profundidad integer := 0;
BEGIN
  WHILE actual_id IS NOT NULL AND profundidad < 32 LOOP
    IF EXISTS (
      SELECT 1
      FROM "EXPEDICIONES_LOTES"
      WHERE "ID_LOTE" = actual_id
    ) OR EXISTS (
      SELECT 1
      FROM "RECEPCIONES_LOTES"
      WHERE "ID_LOTE" = actual_id
    ) THEN
      RETURN true;
    END IF;

    SELECT "PADRE_ID" INTO actual_id
    FROM "LOTES"
    WHERE "ID" = actual_id;

    profundidad := profundidad + 1;
  END LOOP;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION lotes_validar()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  tipo_final boolean;
  padre_final boolean;
BEGIN
  SELECT "ES_FINAL" INTO tipo_final
  FROM "LOTES_TIPOS"
  WHERE "ID" = NEW."ID_TIPO";

  IF tipo_final IS NULL THEN
    RAISE EXCEPTION 'tipo de lote inexistente' USING ERRCODE = '23503';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD."PADRE_ID" IS NOT NULL
     AND NEW."PADRE_ID" IS NULL THEN
    IF lote_ancestro_en_transito(OLD."PADRE_ID") THEN
      RAISE EXCEPTION 'no se puede desasociar un lote de un padre embarcado'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF tipo_final THEN
    IF NEW."ID_UNIDAD" IS NOT NULL THEN
      RAISE EXCEPTION 'un lote final no se embarca en la unidad' USING ERRCODE = '23514';
    END IF;

    IF NEW."PADRE_ID" IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM "EXPEDICIONES_LOTES"
        WHERE "ID_LOTE" = NEW."ID"
      ) THEN
        RAISE EXCEPTION 'un lote embarcado no puede tener padre' USING ERRCODE = '23514';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM "RECEPCIONES_LOTES"
        WHERE "ID_LOTE" = NEW."ID"
      ) THEN
        RAISE EXCEPTION 'un lote recibido no puede tener padre' USING ERRCODE = '23514';
      END IF;

      SELECT tipo."ES_FINAL" INTO padre_final
      FROM "LOTES" AS padre
      JOIN "LOTES_TIPOS" AS tipo ON tipo."ID" = padre."ID_TIPO"
      WHERE padre."ID" = NEW."PADRE_ID";

      IF padre_final IS NULL THEN
        RAISE EXCEPTION 'lote padre inexistente' USING ERRCODE = '23503';
      END IF;

      IF padre_final THEN
        RAISE EXCEPTION 'una categoria final no contiene lotes' USING ERRCODE = '23514';
      END IF;

      IF lote_ancestro_en_transito(NEW."PADRE_ID") THEN
        RAISE EXCEPTION 'un lote padre embarcado no admite hijos' USING ERRCODE = '23514';
      END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW."ID_TIPO" IS DISTINCT FROM OLD."ID_TIPO" THEN
      IF EXISTS (SELECT 1 FROM "LOTES" WHERE "PADRE_ID" = NEW."ID") THEN
        RAISE EXCEPTION 'una categoria final no contiene lotes' USING ERRCODE = '23514';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM "LOTES_PRODUCTOS" AS producto
        WHERE producto."ID_LOTE" = NEW."ID"
          AND NOT EXISTS (
            SELECT 1
            FROM "LOTES_TIPOS_UNIDADES" AS relacion
            WHERE relacion."ID_TIPO" = NEW."ID_TIPO"
              AND relacion."ID_UNIDAD" = producto."ID_UNIDAD"
          )
      ) THEN
        RAISE EXCEPTION 'la medida del producto no corresponde al tipo de lote' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    IF NEW."PADRE_ID" IS NOT NULL THEN
      RAISE EXCEPTION 'solo un lote final puede ir dentro de otro lote' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (SELECT 1 FROM "LOTES_PRODUCTOS" WHERE "ID_LOTE" = NEW."ID") THEN
      RAISE EXCEPTION 'un lote que no es final no contiene productos' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION lote_ancestro_en_transito(integer) OWNER TO packing;
ALTER FUNCTION lotes_validar() OWNER TO packing;
