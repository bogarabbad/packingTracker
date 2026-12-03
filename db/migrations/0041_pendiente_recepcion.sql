-- Migración 0041. Estatus PENDIENTE_RECEPCION (ID 6).
-- TRANSITO → llegar → PENDIENTE_RECEPCION → abrir recepción → RECEPCION;
-- cerrar última abierta → PENDIENTE_RECEPCION; salir → TRANSITO.
-- No editar este archivo. El siguiente cambio va en una migración nueva
-- y debe reflejarse en db/init.sql.

BEGIN;

INSERT INTO "EXPEDICIONES_ESTATUS" ("ID", "CODIGO", "NOMBRE", "ES_SEMILLA")
VALUES (6, 'PENDIENTE_RECEPCION', 'Pendiente de recepción', true);

SELECT setval(
  pg_get_serial_sequence('"EXPEDICIONES_ESTATUS"', 'ID'),
  (SELECT MAX("ID") FROM "EXPEDICIONES_ESTATUS")
);

CREATE OR REPLACE FUNCTION recepciones_expedicion_estatus()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  estatus_actual integer;
  abiertas integer;
  id_expedicion integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    id_expedicion := OLD."ID_EXPEDICION";
  ELSE
    id_expedicion := NEW."ID_EXPEDICION";
  END IF;

  SELECT e."ID_ESTATUS" INTO estatus_actual
  FROM "EXPEDICIONES" AS e
  WHERE e."ID" = id_expedicion;

  IF TG_OP = 'INSERT' THEN
    IF NEW."FECHA_CIERRE" IS NULL AND estatus_actual = 6 THEN
      PERFORM expedicion_registrar_estatus(id_expedicion, 4);
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD."FECHA_CIERRE" IS NULL
       AND NEW."FECHA_CIERRE" IS NOT NULL
       AND estatus_actual = 4 THEN
      SELECT COUNT(*)::int INTO abiertas
      FROM "RECEPCIONES" AS r
      WHERE r."ID_EXPEDICION" = id_expedicion
        AND r."FECHA_CIERRE" IS NULL
        AND r."ID" <> NEW."ID";

      IF abiertas = 0 THEN
        PERFORM expedicion_registrar_estatus(id_expedicion, 6);
      END IF;
    ELSIF OLD."FECHA_CIERRE" IS NOT NULL
          AND NEW."FECHA_CIERRE" IS NULL
          AND estatus_actual = 6 THEN
      PERFORM expedicion_registrar_estatus(id_expedicion, 4);
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."FECHA_CIERRE" IS NULL AND estatus_actual = 4 THEN
      SELECT COUNT(*)::int INTO abiertas
      FROM "RECEPCIONES" AS r
      WHERE r."ID_EXPEDICION" = id_expedicion
        AND r."FECHA_CIERRE" IS NULL;

      IF abiertas = 0 THEN
        PERFORM expedicion_registrar_estatus(id_expedicion, 6);
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION recepciones_expedicion_estatus() OWNER TO packing;

COMMIT;
