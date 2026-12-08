-- Migración 0046. Reglas bloqueantes de embarque/recepción:
--   - No se embarca un lote sin DESTINO.
--   - Solo se reciben lotes que estén en EXPEDICIONES_LOTES de la expedición.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

CREATE OR REPLACE FUNCTION expediciones_lotes_validar()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  estatus_id integer;
  creada timestamptz;
  estatus_anterior integer;
  padre_id integer;
  tiene_destino boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT "ID_ESTATUS" INTO estatus_id
    FROM "EXPEDICIONES"
    WHERE "ID" = OLD."ID_EXPEDICION";

    IF estatus_id IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'la expedicion cerrada conserva sus lotes' USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT "ID_ESTATUS" INTO estatus_anterior
    FROM "EXPEDICIONES"
    WHERE "ID" = OLD."ID_EXPEDICION";

    IF estatus_anterior IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'la expedicion cerrada conserva sus lotes' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT "ID_ESTATUS", "CREADO_EN" INTO estatus_id, creada
  FROM "EXPEDICIONES"
  WHERE "ID" = NEW."ID_EXPEDICION";

  IF creada IS NULL THEN
    RAISE EXCEPTION 'expedicion inexistente' USING ERRCODE = '23503';
  END IF;

  IF estatus_id IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'no se embarcan lotes en una expedicion cerrada' USING ERRCODE = '23514';
  END IF;

  IF NEW."EMBARCADO_EN" < creada THEN
    RAISE EXCEPTION 'el embarque no puede ser anterior a la expedicion' USING ERRCODE = '23514';
  END IF;

  SELECT "PADRE_ID" INTO padre_id
  FROM "LOTES"
  WHERE "ID" = NEW."ID_LOTE";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'lote inexistente' USING ERRCODE = '23503';
  END IF;

  IF padre_id IS NOT NULL THEN
    RAISE EXCEPTION 'solo se embarcan lotes sin padre' USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM "LOTES_UBICACIONES" AS relacion
    JOIN "LOTES_UBICACIONES_TIPOS" AS tipo ON tipo."ID" = relacion."ID_TIPO"
    WHERE relacion."ID_LOTE" = NEW."ID_LOTE"
      AND tipo."CODIGO" = 'DESTINO'
  ) INTO tiene_destino;

  IF NOT tiene_destino THEN
    RAISE EXCEPTION 'el lote no tiene destino' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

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

ALTER FUNCTION expediciones_lotes_validar() OWNER TO packing;
ALTER FUNCTION recepciones_lotes_validar() OWNER TO packing;

COMMIT;
