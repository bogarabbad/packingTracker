const express = require('express');
const { pool } = require('../db');
const { httpError } = require('../httpError');
const { sendData } = require('../respond');
const { paginationFromQuery, paginationMetadata } = require('../pagination');
const {
  parseOptionalBoolean,
  parseOptionalPositiveInt,
  parseOptionalPositiveIntList,
  parseOptionalQueryText,
  likeContains,
} = require('../listFilters');
const { listRecepciones } = require('./recepciones');
const {
  assertUbicacionPermitida,
  assertUsuarioPermiso,
  assertChoferExpedicion,
  requireAuthUserId,
  bindActorUsuario,
} = require('../usuarioUbicacion');
const { requirePermiso } = require('../middleware/requirePermiso');

const PERMISO_INICIAR = 'expediciones.iniciar';
const PERMISO_LLEGAR = 'expediciones.llegar';
const PERMISO_SALIR = 'expediciones.salir';

const FIELDS = [
  'ID',
  'ID_UNIDAD',
  'ID_ESTATUS',
  'FECHA_CIERRE',
  'ID_UBICACION_SALIDA',
  'UBICACION_SALIDA_ID',
  'USUARIO_ID',
  'ID_ORIGEN_USUARIO',
  'CHOFER_USUARIO_ID',
  'CREADO_EN',
  'ACTUALIZADO_EN',
].map((name) => `"${name}"`).join(', ');

const ESTATUS_ABIERTO = 1;
const ESTATUS_CERRADO = 2;
const ESTATUS_TRANSITO = 3;
const ESTATUS_FINALIZADO = 5;
const ESTATUS_PENDIENTE_RECEPCION = 6;

function parseId(value) {
  if (!/^[1-9]\d*$/.test(value)) {
    throw httpError(400, 'invalid_id');
  }

  return Number(value);
}

function requiredInteger(value, error) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw httpError(400, error);
  }

  return value;
}

function optionalInteger(value, error) {
  if (value === undefined || value === null) {
    return null;
  }

  return requiredInteger(value, error);
}

function optionalTimestamptz(value, error) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string') {
    throw httpError(400, error);
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw httpError(400, error);
  }

  return date.toISOString();
}

function parseBody(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'invalid_body');
  }

  const usuarioId = optionalInteger(body.USUARIO_ID, 'invalid_usuario_id');
  const idOrigenUsuario = optionalInteger(
    body.ID_ORIGEN_USUARIO,
    'invalid_id_origen_usuario',
  );
  if ((usuarioId === null) !== (idOrigenUsuario === null)) {
    throw httpError(400, 'invalid_usuario_origen');
  }

  return {
    ID_UNIDAD: requiredInteger(body.ID_UNIDAD, 'invalid_id_unidad'),
    FECHA_CIERRE: optionalTimestamptz(body.FECHA_CIERRE, 'invalid_fecha_cierre'),
    ID_UBICACION_SALIDA: optionalInteger(
      body.ID_UBICACION_SALIDA,
      'invalid_id_ubicacion_salida',
    ),
    UBICACION_SALIDA_ID: optionalInteger(
      body.UBICACION_SALIDA_ID,
      'invalid_ubicacion_salida_id',
    ),
    USUARIO_ID: usuarioId,
    ID_ORIGEN_USUARIO: idOrigenUsuario,
  };
}

function mapNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function mapRow(row) {
  return {
    ID: Number(row.ID),
    ID_UNIDAD: Number(row.ID_UNIDAD),
    ID_ESTATUS: Number(row.ID_ESTATUS),
    FECHA_CIERRE: row.FECHA_CIERRE,
    ID_UBICACION_SALIDA: mapNumber(row.ID_UBICACION_SALIDA),
    UBICACION_SALIDA_ID: mapNumber(row.UBICACION_SALIDA_ID),
    USUARIO_ID: mapNumber(row.USUARIO_ID),
    ID_ORIGEN_USUARIO: mapNumber(row.ID_ORIGEN_USUARIO),
    CHOFER_USUARIO_ID: mapNumber(row.CHOFER_USUARIO_ID),
    CREADO_EN: row.CREADO_EN,
    ACTUALIZADO_EN: row.ACTUALIZADO_EN,
  };
}

function translate(err) {
  if (err.publicError) {
    throw err;
  }

  if (err.code === '23505') {
    if (err.constraint === 'EXPEDICIONES_UNIDAD_ABIERTA_UQ') {
      throw httpError(409, 'unidad_ya_abierta');
    }
    throw httpError(409, 'duplicate');
  }

  if (err.code === '23503') {
    if (err.constraint === 'EXPEDICIONES_ID_UNIDAD_FK') {
      throw httpError(400, 'invalid_id_unidad');
    }
    if (
      err.constraint === 'EXPEDICIONES_ID_ESTATUS_FK'
      || err.constraint === 'EXPEDICIONES_ESTATUS_HISTORIAL_ID_ESTATUS_FK'
    ) {
      throw httpError(400, 'invalid_id_estatus');
    }
    if (err.constraint === 'EXPEDICIONES_UBICACION_SALIDA_ID_FK') {
      throw httpError(400, 'invalid_ubicacion_salida_id');
    }
    if (err.constraint === 'EXPEDICIONES_CHOFER_USUARIO_ID_FK') {
      throw httpError(400, 'invalid_chofer_usuario_id');
    }
    if (err.constraint === 'EXPEDICIONES_ID_ORIGEN_USUARIO_FK') {
      throw httpError(400, 'invalid_id_origen_usuario');
    }
    const message = typeof err.message === 'string' ? err.message : '';
    if (message.includes('usuario interno')) {
      throw httpError(400, 'invalid_usuario_id');
    }
    if (
      message.includes('EXPEDICIONES_ESTATUS')
      || message.includes('ID_ESTATUS')
    ) {
      throw httpError(400, 'invalid_id_estatus');
    }
    throw httpError(400, 'invalid_id_unidad');
  }

  if (err.code === '23514') {
    if (
      err.constraint === 'EXPEDICIONES_USUARIO_ID_CHK'
      || err.constraint === 'EXPEDICIONES_USUARIO_ORIGEN_CHK'
    ) {
      throw httpError(
        400,
        err.constraint === 'EXPEDICIONES_USUARIO_ORIGEN_CHK'
          ? 'invalid_usuario_origen'
          : 'invalid_usuario_id',
      );
    }
    if (err.constraint === 'EXPEDICIONES_FECHA_CIERRE_CHK') {
      throw httpError(400, 'invalid_fecha_cierre');
    }
    if (err.constraint === 'EXPEDICIONES_ID_UBICACION_SALIDA_CHK') {
      throw httpError(400, 'invalid_id_ubicacion_salida');
    }

    const message = typeof err.message === 'string' ? err.message : '';
    if (message.includes('origen deben ir')) {
      throw httpError(400, 'invalid_usuario_origen');
    }

    throw httpError(400, 'invalid_expedicion');
  }

  throw err;
}

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const page = paginationFromQuery(req.query);
    const filters = [];
    const params = [];

    const idUnidad = parseOptionalPositiveInt(req.query.id_unidad, 'invalid_id_unidad');
    if (idUnidad !== null) {
      params.push(idUnidad);
      filters.push(`"ID_UNIDAD" = $${params.length}`);
    }

    const abierta = parseOptionalBoolean(req.query.abierta, 'invalid_abierta');
    if (abierta === true) {
      params.push(ESTATUS_ABIERTO);
      filters.push(`"ID_ESTATUS" = $${params.length}`);
    } else if (abierta === false) {
      params.push(ESTATUS_ABIERTO);
      filters.push(`"ID_ESTATUS" <> $${params.length}`);
    }

    const idEstatusList = parseOptionalPositiveIntList(
      req.query.id_estatus,
      'invalid_id_estatus',
    );
    if (idEstatusList !== null) {
      params.push(idEstatusList);
      filters.push(`"ID_ESTATUS" = ANY($${params.length}::int[])`);
    }

    const q = parseOptionalQueryText(req.query.q, 'invalid_q');
    if (q !== null) {
      params.push(likeContains(q));
      filters.push(
        `EXISTS (
           SELECT 1
           FROM "UBICACIONES" AS ubicacion
           WHERE ubicacion."ID" = "EXPEDICIONES"."UBICACION_SALIDA_ID"
             AND (
               ubicacion."CODIGO" ILIKE $${params.length} ESCAPE '\\'
               OR ubicacion."NOMBRE" ILIKE $${params.length} ESCAPE '\\'
             )
         )`,
      );
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const totalResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM "EXPEDICIONES" ${where}`,
      params,
    );
    const listParams = [...params, page.items, page.offset];
    const result = await pool.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES"
       ${where}
       ORDER BY "CREADO_EN" DESC, "ID" DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams,
    );
    sendData(
      res,
      200,
      result.rows.map(mapRow),
      paginationMetadata(page.page, page.items, totalResult.rows[0].total),
    );
  } catch (err) {
    translate(err);
  }
});

router.get('/:id/carga', async (req, res) => {
  const id = parseId(req.params.id);
  try {
    const expedicionResult = await pool.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    const expedicion = expedicionResult.rows[0];
    if (!expedicion) {
      throw httpError(404, 'not_found');
    }

    const lotesResult = await pool.query(
      `WITH RECURSIVE cargo AS (
         SELECT
           l."ID",
           l."ID_TIPO",
           l."PADRE_ID",
           l."ID_UNIDAD",
           el."ID" AS "EMBARQUE_ID",
           el."EMBARCADO_EN",
           true AS "EMBARCADO_DIRECTO"
         FROM "EXPEDICIONES_LOTES" AS el
         JOIN "LOTES" AS l ON l."ID" = el."ID_LOTE"
         WHERE el."ID_EXPEDICION" = $1
         UNION ALL
         SELECT
           hijo."ID",
           hijo."ID_TIPO",
           hijo."PADRE_ID",
           hijo."ID_UNIDAD",
           NULL::integer AS "EMBARQUE_ID",
           NULL::timestamptz AS "EMBARCADO_EN",
           false AS "EMBARCADO_DIRECTO"
         FROM "LOTES" AS hijo
         JOIN cargo AS c ON hijo."PADRE_ID" = c."ID"
       )
       SELECT DISTINCT ON (cargo."ID")
         cargo."ID",
         cargo."ID_TIPO",
         cargo."PADRE_ID",
         cargo."ID_UNIDAD",
         cargo."EMBARQUE_ID",
         cargo."EMBARCADO_EN",
         cargo."EMBARCADO_DIRECTO",
         tipo."CODIGO" AS "TIPO_CODIGO",
         tipo."NOMBRE" AS "TIPO_NOMBRE",
         tipo."ES_FINAL" AS "TIPO_ES_FINAL"
       FROM cargo
       JOIN "LOTES_TIPOS" AS tipo ON tipo."ID" = cargo."ID_TIPO"
       ORDER BY cargo."ID", cargo."EMBARCADO_DIRECTO" DESC`,
      [id],
    );

    const lotes = lotesResult.rows.map((row) => ({
      ID: Number(row.ID),
      ID_TIPO: Number(row.ID_TIPO),
      PADRE_ID: row.PADRE_ID == null ? null : Number(row.PADRE_ID),
      ID_UNIDAD: row.ID_UNIDAD == null ? null : Number(row.ID_UNIDAD),
      EMBARQUE_ID: row.EMBARQUE_ID == null ? null : Number(row.EMBARQUE_ID),
      EMBARCADO_EN: row.EMBARCADO_EN,
      EMBARCADO_DIRECTO: Boolean(row.EMBARCADO_DIRECTO),
      TIPO: {
        ID: Number(row.ID_TIPO),
        CODIGO: row.TIPO_CODIGO,
        NOMBRE: row.TIPO_NOMBRE,
        ES_FINAL: Boolean(row.TIPO_ES_FINAL),
      },
      REFERENCIAS: [],
      PRODUCTOS: [],
    }));

    const loteIds = lotes.map((lote) => lote.ID);
    if (loteIds.length) {
      const [refsResult, prodsResult] = await Promise.all([
        pool.query(
          `SELECT r."ID", r."ID_LOTE", r."ID_TIPO", r."REFERENCIA", r."DESCRIPCION",
                  t."CODIGO" AS "TIPO_CODIGO", t."CLAVE" AS "TIPO_CLAVE",
                  t."NOMBRE" AS "TIPO_NOMBRE"
           FROM "LOTES_REFERENCIAS" AS r
           JOIN "REFERENCIAS_TIPOS" AS t ON t."ID" = r."ID_TIPO"
           WHERE r."ID_LOTE" = ANY($1::int[])
           ORDER BY r."CREADO_EN" DESC, r."ID" DESC`,
          [loteIds],
        ),
        pool.query(
          `SELECT p."ID", p."ID_LOTE", p."CLAVE_PRODUCTO", p."CANTIDAD", p."ID_UNIDAD",
                  p."ID_LOTE_REFERENCIA",
                  u."CODIGO" AS "UNIDAD_CODIGO", u."NOMBRE" AS "UNIDAD_NOMBRE"
           FROM "LOTES_PRODUCTOS" AS p
           JOIN "UNIDADES" AS u ON u."ID" = p."ID_UNIDAD"
           WHERE p."ID_LOTE" = ANY($1::int[])
           ORDER BY p."CREADO_EN" DESC, p."ID" DESC`,
          [loteIds],
        ),
      ]);

      const byId = new Map(lotes.map((lote) => [lote.ID, lote]));
      refsResult.rows.forEach((row) => {
        const lote = byId.get(Number(row.ID_LOTE));
        if (!lote) {
          return;
        }
        lote.REFERENCIAS.push({
          ID: Number(row.ID),
          ID_TIPO: Number(row.ID_TIPO),
          REFERENCIA: row.REFERENCIA,
          DESCRIPCION: row.DESCRIPCION,
          TIPO: {
            CODIGO: row.TIPO_CODIGO,
            CLAVE: row.TIPO_CLAVE,
            NOMBRE: row.TIPO_NOMBRE,
          },
        });
      });
      prodsResult.rows.forEach((row) => {
        const lote = byId.get(Number(row.ID_LOTE));
        if (!lote) {
          return;
        }
        lote.PRODUCTOS.push({
          ID: Number(row.ID),
          CLAVE_PRODUCTO: row.CLAVE_PRODUCTO,
          CANTIDAD: Number(row.CANTIDAD),
          ID_UNIDAD: Number(row.ID_UNIDAD),
          ID_LOTE_REFERENCIA: row.ID_LOTE_REFERENCIA == null
            ? null
            : Number(row.ID_LOTE_REFERENCIA),
          UNIDAD: {
            CODIGO: row.UNIDAD_CODIGO,
            NOMBRE: row.UNIDAD_NOMBRE,
          },
        });
      });
    }

    const productosTotal = lotes.reduce(
      (sum, lote) => sum + lote.PRODUCTOS.length,
      0,
    );

    const porTipoMap = new Map();
    lotes.forEach((lote) => {
      let entry = porTipoMap.get(lote.ID_TIPO);
      if (!entry) {
        entry = {
          ID_TIPO: lote.ID_TIPO,
          CODIGO: lote.TIPO.CODIGO,
          NOMBRE: lote.TIPO.NOMBRE,
          ES_FINAL: lote.TIPO.ES_FINAL,
          LOTES: 0,
          PRODUCTOS: 0,
        };
        porTipoMap.set(lote.ID_TIPO, entry);
      }
      entry.LOTES += 1;
      entry.PRODUCTOS += lote.PRODUCTOS.length;
    });
    const porTipo = [...porTipoMap.values()].sort((a, b) =>
      a.NOMBRE.localeCompare(b.NOMBRE, 'es'),
    );

    sendData(res, 200, {
      EXPEDICION: mapRow(expedicion),
      RESUMEN: {
        LOTES: lotes.length,
        PRODUCTOS: productosTotal,
        POR_TIPO: porTipo,
      },
      LOTES: lotes,
    });
  } catch (err) {
    translate(err);
  }
});

router.get('/:id/recepciones', async (req, res) => {
  const id = parseId(req.params.id);
  try {
    const existing = await pool.query(
      'SELECT 1 FROM "EXPEDICIONES" WHERE "ID" = $1',
      [id],
    );
    if (!existing.rows[0]) {
      throw httpError(404, 'not_found');
    }
    await listRecepciones(req, res, id);
  } catch (err) {
    translate(err);
  }
});

router.post('/:id/iniciar', async (req, res) => {
  const id = parseId(req.params.id);
  const client = await pool.connect();
  try {
    const choferUsuarioId = requireAuthUserId(req.auth);
    await assertUsuarioPermiso(req.auth, PERMISO_INICIAR, client);
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1 FOR UPDATE`,
      [id],
    );
    const row = existing.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    if (Number(row.ID_ESTATUS) !== ESTATUS_CERRADO) {
      throw httpError(409, 'expedicion_no_iniciable');
    }
    if (row.UBICACION_SALIDA_ID == null) {
      throw httpError(409, 'expedicion_sin_ubicacion_salida');
    }
    if (row.FECHA_CIERRE == null) {
      throw httpError(409, 'expedicion_no_iniciable');
    }

    await client.query(
      `UPDATE "EXPEDICIONES"
       SET "CHOFER_USUARIO_ID" = $2
       WHERE "ID" = $1`,
      [id, choferUsuarioId],
    );
    await client.query(
      'SELECT expedicion_registrar_estatus($1, $2)',
      [id, ESTATUS_TRANSITO],
    );
    const updated = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    await client.query('COMMIT');
    sendData(res, 200, mapRow(updated.rows[0]));
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    translate(err);
  } finally {
    client.release();
  }
});

router.post('/:id/llegar', async (req, res) => {
  const id = parseId(req.params.id);
  const client = await pool.connect();
  try {
    await assertUsuarioPermiso(req.auth, PERMISO_LLEGAR, client);
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1 FOR UPDATE`,
      [id],
    );
    const row = existing.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    if (Number(row.ID_ESTATUS) !== ESTATUS_TRANSITO) {
      throw httpError(409, 'expedicion_no_llegable');
    }
    await assertChoferExpedicion(req.auth, row.CHOFER_USUARIO_ID, client);

    await client.query(
      'SELECT expedicion_registrar_estatus($1, $2)',
      [id, ESTATUS_PENDIENTE_RECEPCION],
    );
    const updated = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    await client.query('COMMIT');
    sendData(res, 200, mapRow(updated.rows[0]));
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    translate(err);
  } finally {
    client.release();
  }
});

router.post('/:id/salir', async (req, res) => {
  const id = parseId(req.params.id);
  const client = await pool.connect();
  try {
    await assertUsuarioPermiso(req.auth, PERMISO_SALIR, client);
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1 FOR UPDATE`,
      [id],
    );
    const row = existing.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    if (Number(row.ID_ESTATUS) !== ESTATUS_PENDIENTE_RECEPCION) {
      throw httpError(409, 'expedicion_no_salible');
    }
    await assertChoferExpedicion(req.auth, row.CHOFER_USUARIO_ID, client);

    const abiertas = await client.query(
      `SELECT COUNT(*)::int AS total
       FROM "RECEPCIONES"
       WHERE "ID_EXPEDICION" = $1
         AND "FECHA_CIERRE" IS NULL`,
      [id],
    );
    if (abiertas.rows[0].total > 0) {
      throw httpError(409, 'expedicion_recepcion_abierta');
    }

    const cerradas = await client.query(
      `SELECT COUNT(*)::int AS total
       FROM "RECEPCIONES"
       WHERE "ID_EXPEDICION" = $1
         AND "FECHA_CIERRE" IS NOT NULL`,
      [id],
    );
    if (cerradas.rows[0].total < 1) {
      throw httpError(409, 'expedicion_sin_recepcion');
    }

    await client.query(
      'SELECT expedicion_registrar_estatus($1, $2)',
      [id, ESTATUS_TRANSITO],
    );
    const updated = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    await client.query('COMMIT');
    sendData(res, 200, mapRow(updated.rows[0]));
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    translate(err);
  } finally {
    client.release();
  }
});

router.post('/:id/finalizar', async (req, res) => {
  const id = parseId(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1 FOR UPDATE`,
      [id],
    );
    const row = existing.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    if (Number(row.ID_ESTATUS) !== ESTATUS_TRANSITO) {
      throw httpError(409, 'expedicion_no_finalizable');
    }
    await assertChoferExpedicion(req.auth, row.CHOFER_USUARIO_ID, client);

    const abiertas = await client.query(
      `SELECT COUNT(*)::int AS total
       FROM "RECEPCIONES"
       WHERE "ID_EXPEDICION" = $1
         AND "FECHA_CIERRE" IS NULL`,
      [id],
    );
    if (abiertas.rows[0].total > 0) {
      throw httpError(409, 'expedicion_recepcion_abierta');
    }

    const pendientes = await client.query(
      `SELECT COUNT(*)::int AS total
       FROM "EXPEDICIONES_LOTES" AS el
       WHERE el."ID_EXPEDICION" = $1
         AND NOT EXISTS (
           SELECT 1
           FROM "RECEPCIONES_LOTES" AS rl
           JOIN "RECEPCIONES" AS r ON r."ID" = rl."ID_RECEPCION"
           WHERE rl."ID_LOTE" = el."ID_LOTE"
             AND r."ID_EXPEDICION" = $1
         )`,
      [id],
    );
    if (pendientes.rows[0].total > 0) {
      throw httpError(409, 'expedicion_carga_incompleta');
    }

    await client.query(
      'SELECT expedicion_registrar_estatus($1, $2)',
      [id, ESTATUS_FINALIZADO],
    );
    const updated = await client.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    await client.query('COMMIT');
    sendData(res, 200, mapRow(updated.rows[0]));
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    translate(err);
  } finally {
    client.release();
  }
});

router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  try {
    const result = await pool.query(
      `SELECT ${FIELDS} FROM "EXPEDICIONES" WHERE "ID" = $1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    sendData(res, 200, mapRow(row));
  } catch (err) {
    translate(err);
  }
});

router.post('/', requirePermiso('expediciones.crear'), async (req, res) => {
  let record = parseBody(req.body);
  try {
    record = bindActorUsuario(req.auth, record);
    await assertUbicacionPermitida(
      record.USUARIO_ID,
      record.ID_ORIGEN_USUARIO,
      record.UBICACION_SALIDA_ID,
    );
    const result = await pool.query(
      `INSERT INTO "EXPEDICIONES" (
         "ID_UNIDAD", "ID_ESTATUS", "FECHA_CIERRE", "ID_UBICACION_SALIDA",
         "UBICACION_SALIDA_ID", "USUARIO_ID", "ID_ORIGEN_USUARIO"
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${FIELDS}`,
      [
        record.ID_UNIDAD,
        ESTATUS_ABIERTO,
        record.FECHA_CIERRE,
        record.ID_UBICACION_SALIDA,
        record.UBICACION_SALIDA_ID,
        record.USUARIO_ID,
        record.ID_ORIGEN_USUARIO,
      ],
    );
    sendData(res, 201, mapRow(result.rows[0]));
  } catch (err) {
    translate(err);
  }
});

router.put('/:id', requirePermiso('expediciones.editar'), async (req, res) => {
  const id = parseId(req.params.id);
  let record = parseBody(req.body);
  try {
    record = bindActorUsuario(req.auth, record);
    await assertUbicacionPermitida(
      record.USUARIO_ID,
      record.ID_ORIGEN_USUARIO,
      record.UBICACION_SALIDA_ID,
    );
    const result = await pool.query(
      `UPDATE "EXPEDICIONES"
       SET "ID_UNIDAD" = $1,
           "FECHA_CIERRE" = $2,
           "ID_UBICACION_SALIDA" = $3,
           "UBICACION_SALIDA_ID" = $4,
           "USUARIO_ID" = $5,
           "ID_ORIGEN_USUARIO" = $6
       WHERE "ID" = $7
       RETURNING ${FIELDS}`,
      [
        record.ID_UNIDAD,
        record.FECHA_CIERRE,
        record.ID_UBICACION_SALIDA,
        record.UBICACION_SALIDA_ID,
        record.USUARIO_ID,
        record.ID_ORIGEN_USUARIO,
        id,
      ],
    );
    const row = result.rows[0];
    if (!row) {
      throw httpError(404, 'not_found');
    }
    sendData(res, 200, mapRow(row));
  } catch (err) {
    translate(err);
  }
});

router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  try {
    const blockers = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM "EXPEDICIONES_LOTES" WHERE "ID_EXPEDICION" = $1) AS lotes,
         (SELECT COUNT(*)::int FROM "RECEPCIONES" WHERE "ID_EXPEDICION" = $1) AS recepciones`,
      [id],
    );
    const counts = blockers.rows[0];
    if (Number(counts.lotes) > 0) {
      throw httpError(409, 'expedicion_has_lotes');
    }
    if (Number(counts.recepciones) > 0) {
      throw httpError(409, 'expedicion_has_recepciones');
    }

    const result = await pool.query(
      `DELETE FROM "EXPEDICIONES" WHERE "ID" = $1 RETURNING "ID"`,
      [id],
    );
    if (!result.rows[0]) {
      throw httpError(404, 'not_found');
    }
    sendData(res, 200, null);
  } catch (err) {
    if (err.code === '23503') {
      throw httpError(409, 'record_in_use');
    }
    translate(err);
  }
});

module.exports = router;
