-- Migración 0047. Una recepción cerrada no admite altas ni bajas de lotes.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

CREATE OR REPLACE FUNCTION recepciones_lotes_validar()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  ubicacion_recepcion integer;
  categoria_recepcion integer;
  es_receptor boolean;
  padre_id integer;
  destino_id integer;
  receptor_id integer;
  fecha_cierre timestamptz;
  id_expedicion integer;
  embarcado boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT r."FECHA_CIERRE" INTO fecha_cierre
    FROM "RECEPCIONES" AS r
    WHERE r."ID" = OLD."ID_RECEPCION";

    IF fecha_cierre IS NOT NULL THEN
      RAISE EXCEPTION 'no se modifican lotes en una recepcion cerrada'
        USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  SELECT r."UBICACION_ID", u."ID_CATEGORIA", c."ES_RECEPTOR", r."FECHA_CIERRE", r."ID_EXPEDICION"
    INTO ubicacion_recepcion, categoria_recepcion, es_receptor, fecha_cierre, id_expedicion
  FROM "RECEPCIONES" AS r
  JOIN "UBICACIONES" AS u ON u."ID" = r."UBICACION_ID"
  JOIN "UBICACIONES_CATEGORIAS" AS c ON c."ID" = u."ID_CATEGORIA"
  WHERE r."ID" = NEW."ID_RECEPCION";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'recepcion inexistente' USING ERRCODE = '23503';
  END IF;

  IF fecha_cierre IS NOT NULL THEN
    RAISE EXCEPTION 'no se reciben lotes en una recepcion cerrada' USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM "EXPEDICIONES_LOTES" AS el
    WHERE el."ID_EXPEDICION" = id_expedicion
      AND el."ID_LOTE" = NEW."ID_LOTE"
  ) INTO embarcado;

  IF NOT embarcado THEN
    RAISE EXCEPTION 'el lote no pertenece a la expedicion' USING ERRCODE = '23514';
  END IF;

  SELECT "PADRE_ID" INTO padre_id
  FROM "LOTES"
  WHERE "ID" = NEW."ID_LOTE";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'lote inexistente' USING ERRCODE = '23503';
  END IF;

  IF padre_id IS NOT NULL THEN
    RAISE EXCEPTION 'solo se reciben lotes sin padre' USING ERRCODE = '23514';
  END IF;

  SELECT relacion."UBICACION_ID" INTO destino_id
  FROM "LOTES_UBICACIONES" AS relacion
  JOIN "LOTES_UBICACIONES_TIPOS" AS tipo ON tipo."ID" = relacion."ID_TIPO"
  WHERE relacion."ID_LOTE" = NEW."ID_LOTE"
    AND tipo."CODIGO" = 'DESTINO';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'el lote no tiene destino' USING ERRCODE = '23514';
  END IF;

  IF destino_id = ubicacion_recepcion THEN
    RETURN NEW;
  END IF;

  IF es_receptor THEN
    receptor_id := ubicacion_padre_por_categoria(destino_id, categoria_recepcion);
    IF receptor_id = ubicacion_recepcion THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'el destino del lote no coincide con la recepcion'
    USING ERRCODE = '23514';
END;
$$;

ALTER FUNCTION recepciones_lotes_validar() OWNER TO packing;

COMMIT;
