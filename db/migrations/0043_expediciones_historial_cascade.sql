-- El historial de estatus pertenece a la expedición: al eliminarla debe irse
-- con ella. Sin CASCADE, una expedición vacía (recién creada) no se puede borrar
-- porque ya tiene la fila inicial ABIERTO en el historial.

BEGIN;

ALTER TABLE "EXPEDICIONES_ESTATUS_HISTORIAL"
  DROP CONSTRAINT "EXPEDICIONES_ESTATUS_HISTORIAL_ID_EXPEDICION_FK";

ALTER TABLE "EXPEDICIONES_ESTATUS_HISTORIAL"
  ADD CONSTRAINT "EXPEDICIONES_ESTATUS_HISTORIAL_ID_EXPEDICION_FK"
    FOREIGN KEY ("ID_EXPEDICION") REFERENCES "EXPEDICIONES" ("ID")
    ON DELETE CASCADE;

COMMIT;
