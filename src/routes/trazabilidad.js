const express = require('express');
const { pool } = require('../db');
const { httpError } = require('../httpError');
const { sendData, sendError } = require('../respond');
const {
  parseOptionalPositiveInt,
  parseOptionalQueryText,
} = require('../listFilters');
const { requirePermiso } = require('../middleware/requirePermiso');

const ID_TIPO_UBICACION_ORIGEN = 1;
const ID_TIPO_UBICACION_DESTINO = 2;
const ID_ESTATUS_TRANSITO = 3;
const ID_ESTATUS_PENDIENTE_RECEPCION = 6;

function mapNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function parseFilters(query) {
  const referencia = parseOptionalQueryText(query.referencia, 'invalid_referencia', {
    maxLength: 120,
  });
  if (!referencia) {
    throw httpError(400, 'invalid_referencia');
  }

  return {
    referencia,
    idTipo: parseOptionalPositiveInt(query.id_tipo, 'invalid_id_tipo'),
  };
}

function mapUser(id, codigo, nombre) {
  const userId = mapNumber(id);
  if (userId == null) {
    return null;
  }
  return {
    ID: userId,
    CODIGO: codigo,
    NOMBRE: nombre,
  };
}

function mapUbicacion(id, codigo, nombre) {
  const ubicacionId = mapNumber(id);
  if (ubicacionId == null) {
    return null;
  }
  return {
    ID: ubicacionId,
    CODIGO: codigo,
    NOMBRE: nombre,
  };
}

function mapTipo(id, codigo, nombre, esFinal = null) {
  const tipoId = mapNumber(id);
  if (tipoId == null) {
    return null;
  }
  return {
    ID: tipoId,
    CODIGO: codigo,
    NOMBRE: nombre,
    ES_FINAL: esFinal,
  };
}

function mapUnidad(id, codigo, placas) {
  const unidadId = mapNumber(id);
  if (unidadId == null) {
    return null;
  }
  return {
    ID: unidadId,
    CODIGO: codigo,
    PLACAS: placas,
  };
}

async function listReferenciasTrazabilidad({ referencia, idTipo }) {
  const params = [referencia];
  let tipoWhere = '';
  if (idTipo !== null) {
    params.push(idTipo);
    tipoWhere = ` AND r."ID_TIPO" = $${params.length}`;
  }

  const referenciasResult = await pool.query(
    `WITH RECURSIVE refs AS (
       SELECT
         r."ID" AS ref_id,
         r."ID_LOTE" AS lote_id,
         r."ID_TIPO" AS tipo_id,
         r."REFERENCIA" AS referencia,
         r."DESCRIPCION" AS descripcion,
         r."CREADO_EN" AS referencia_creado_en,
         rt."CODIGO" AS tipo_codigo,
         rt."CLAVE" AS tipo_clave,
         rt."NOMBRE" AS tipo_nombre,
         lote."PADRE_ID" AS lote_padre_id,
         lote."CREADO_EN" AS lote_creado_en,
         lote."ACTUALIZADO_EN" AS lote_actualizado_en,
         lt."ID" AS lote_tipo_id,
         lt."CODIGO" AS lote_tipo_codigo,
         lt."NOMBRE" AS lote_tipo_nombre,
         lt."ES_FINAL" AS lote_tipo_es_final
       FROM "LOTES_REFERENCIAS" AS r
       JOIN "REFERENCIAS_TIPOS" AS rt ON rt."ID" = r."ID_TIPO"
       JOIN "LOTES" AS lote ON lote."ID" = r."ID_LOTE"
       LEFT JOIN "LOTES_TIPOS" AS lt ON lt."ID" = lote."ID_TIPO"
       WHERE r."REFERENCIA" = $1${tipoWhere}
     ),
     ancestors AS (
       SELECT
         ref_id,
         lote_id,
         lote_padre_id AS padre_id,
         0 AS depth
       FROM refs
       UNION ALL
       SELECT
         a.ref_id,
         lote."ID" AS lote_id,
         lote."PADRE_ID" AS padre_id,
         a.depth + 1 AS depth
       FROM ancestors AS a
       JOIN "LOTES" AS lote ON lote."ID" = a.padre_id
     ),
     roots AS (
       SELECT DISTINCT ON (ref_id)
         ref_id,
         lote_id AS root_lote_id
       FROM ancestors
       ORDER BY ref_id, depth DESC
     )
     SELECT
       refs.*,
       root_lote."ID" AS root_id,
       root_lote."PADRE_ID" AS root_padre_id,
       root_lote."CREADO_EN" AS root_creado_en,
       root_lote."ACTUALIZADO_EN" AS root_actualizado_en,
       root_tipo."ID" AS root_tipo_id,
       root_tipo."CODIGO" AS root_tipo_codigo,
       root_tipo."NOMBRE" AS root_tipo_nombre,
       root_tipo."ES_FINAL" AS root_tipo_es_final
     FROM refs
     JOIN roots ON roots.ref_id = refs.ref_id
     JOIN "LOTES" AS root_lote ON root_lote."ID" = roots.root_lote_id
     LEFT JOIN "LOTES_TIPOS" AS root_tipo ON root_tipo."ID" = root_lote."ID_TIPO"
     ORDER BY refs.referencia_creado_en DESC, refs.ref_id DESC`,
    params,
  );

  if (referenciasResult.rows.length === 0) {
    return [];
  }

  const refIds = referenciasResult.rows.map((row) => Number(row.ref_id));
  const lotIds = [...new Set(referenciasResult.rows.map((row) => Number(row.lote_id)))];
  const rootIds = [...new Set(referenciasResult.rows.map((row) => Number(row.root_id)))];
  const ubicacionLoteIds = [...new Set([...lotIds, ...rootIds])];

  const [
    productosResult,
    ubicacionesResult,
    expedicionesResult,
    recepcionesResult,
  ] = await Promise.all([
    pool.query(
      `SELECT
         producto."ID_LOTE_REFERENCIA" AS ref_id,
         producto."ID",
         producto."ID_LOTE",
         producto."CLAVE_PRODUCTO",
         producto."CANTIDAD",
         producto."ID_UNIDAD",
         producto."CREADO_EN",
         producto."ACTUALIZADO_EN",
         unidad."CODIGO" AS unidad_codigo,
         unidad."NOMBRE" AS unidad_nombre
       FROM "LOTES_PRODUCTOS" AS producto
       LEFT JOIN "UNIDADES" AS unidad ON unidad."ID" = producto."ID_UNIDAD"
       WHERE producto."ID_LOTE_REFERENCIA" = ANY($1::int[])
       ORDER BY producto."CLAVE_PRODUCTO" ASC, producto."ID" ASC`,
      [refIds],
    ),
    pool.query(
      `SELECT DISTINCT ON (relacion."ID_LOTE", relacion."ID_TIPO")
         relacion."ID_LOTE" AS lote_id,
         relacion."ID_TIPO" AS tipo_id,
         ubicacion."ID" AS ubicacion_id,
         ubicacion."CODIGO" AS ubicacion_codigo,
         ubicacion."NOMBRE" AS ubicacion_nombre
       FROM "LOTES_UBICACIONES" AS relacion
       JOIN "UBICACIONES" AS ubicacion ON ubicacion."ID" = relacion."UBICACION_ID"
       WHERE relacion."ID_LOTE" = ANY($1::int[])
         AND relacion."ID_TIPO" IN (${ID_TIPO_UBICACION_ORIGEN}, ${ID_TIPO_UBICACION_DESTINO})
       ORDER BY
         relacion."ID_LOTE" ASC,
         relacion."ID_TIPO" ASC,
         relacion."CREADO_EN" DESC,
         relacion."ID" DESC`,
      [ubicacionLoteIds],
    ),
    pool.query(
      `SELECT
         embarque."ID" AS embarque_id,
         embarque."ID_LOTE" AS root_lote_id,
         embarque."ID_EXPEDICION" AS expedicion_id,
         embarque."EMBARCADO_EN" AS embarcado_en,
         embarque."USUARIO_ID" AS embarco_usuario_id,
         usuario."CODIGO" AS embarco_usuario_codigo,
         usuario."NOMBRE" AS embarco_usuario_nombre,
         expedicion."ID_UNIDAD" AS unidad_id,
         expedicion."ID_ESTATUS" AS estatus_id,
         expedicion."UBICACION_SALIDA_ID" AS ubicacion_salida_id,
         expedicion."CREADO_EN" AS expedicion_creado_en,
         expedicion."FECHA_CIERRE" AS expedicion_fecha_cierre,
         unidad."CODIGO" AS unidad_codigo,
         unidad."PLACAS" AS unidad_placas
       FROM "EXPEDICIONES_LOTES" AS embarque
       JOIN "EXPEDICIONES" AS expedicion ON expedicion."ID" = embarque."ID_EXPEDICION"
       LEFT JOIN "UNIDADES_TRANSPORTE" AS unidad ON unidad."ID" = expedicion."ID_UNIDAD"
       LEFT JOIN "USUARIOS" AS usuario ON usuario."ID" = embarque."USUARIO_ID"
       WHERE embarque."ID_LOTE" = ANY($1::int[])`,
      [rootIds],
    ),
    pool.query(
      `SELECT
         recibido."ID" AS recepcion_lote_id,
         recibido."ID_LOTE" AS root_lote_id,
         recibido."OBSERVACIONES" AS observaciones,
         recibido."CREADO_EN" AS recibido_en,
         recibido."USUARIO_ID" AS recibio_usuario_id,
         usuario."CODIGO" AS recibio_usuario_codigo,
         usuario."NOMBRE" AS recibio_usuario_nombre,
         recepcion."ID" AS recepcion_id,
         recepcion."UBICACION_ID" AS recepcion_ubicacion_id,
         ubicacion."CODIGO" AS recepcion_ubicacion_codigo,
         ubicacion."NOMBRE" AS recepcion_ubicacion_nombre
       FROM "RECEPCIONES_LOTES" AS recibido
       JOIN "RECEPCIONES" AS recepcion ON recepcion."ID" = recibido."ID_RECEPCION"
       LEFT JOIN "USUARIOS" AS usuario ON usuario."ID" = recibido."USUARIO_ID"
       LEFT JOIN "UBICACIONES" AS ubicacion ON ubicacion."ID" = recepcion."UBICACION_ID"
       WHERE recibido."ID_LOTE" = ANY($1::int[])`,
      [rootIds],
    ),
  ]);

  const productosByRefId = new Map();
  productosResult.rows.forEach((row) => {
    const refId = Number(row.ref_id);
    if (!productosByRefId.has(refId)) {
      productosByRefId.set(refId, []);
    }
    productosByRefId.get(refId).push({
      ID: Number(row.ID),
      ID_LOTE: Number(row.ID_LOTE),
      CLAVE_PRODUCTO: row.CLAVE_PRODUCTO,
      CANTIDAD: Number(row.CANTIDAD),
      ID_UNIDAD: Number(row.ID_UNIDAD),
      UNIDAD: {
        ID: Number(row.ID_UNIDAD),
        CODIGO: row.unidad_codigo,
        NOMBRE: row.unidad_nombre,
      },
      CREADO_EN: row.CREADO_EN,
      ACTUALIZADO_EN: row.ACTUALIZADO_EN,
    });
  });

  const ubicacionesByLoteTipo = new Map();
  ubicacionesResult.rows.forEach((row) => {
    ubicacionesByLoteTipo.set(
      `${Number(row.lote_id)}:${Number(row.tipo_id)}`,
      mapUbicacion(row.ubicacion_id, row.ubicacion_codigo, row.ubicacion_nombre),
    );
  });

  const expedicionByRootId = new Map();
  expedicionesResult.rows.forEach((row) => {
    expedicionByRootId.set(Number(row.root_lote_id), {
      EMBARQUE: {
        ID: Number(row.embarque_id),
        FECHA: row.embarcado_en,
        USUARIO: mapUser(
          row.embarco_usuario_id,
          row.embarco_usuario_codigo,
          row.embarco_usuario_nombre,
        ),
      },
      EXPEDICION: {
        ID: Number(row.expedicion_id),
        ID_ESTATUS: Number(row.estatus_id),
        CREADO_EN: row.expedicion_creado_en,
        FECHA_CIERRE: row.expedicion_fecha_cierre,
        UBICACION_SALIDA_ID: mapNumber(row.ubicacion_salida_id),
        UNIDAD: mapUnidad(row.unidad_id, row.unidad_codigo, row.unidad_placas),
      },
    });
  });

  const expedicionIds = [...new Set(expedicionesResult.rows.map((row) => Number(row.expedicion_id)))];
  const llegadaByExpedicionId = new Map();
  if (expedicionIds.length > 0) {
    const llegadaResult = await pool.query(
      `WITH historial_ordenado AS (
         SELECT
           historial."ID_EXPEDICION" AS expedicion_id,
           historial."ID_ESTATUS" AS estatus_id,
           historial."FECHA" AS fecha,
           historial."ID" AS historial_id,
           LAG(historial."ID_ESTATUS") OVER (
             PARTITION BY historial."ID_EXPEDICION"
             ORDER BY historial."FECHA" ASC, historial."ID" ASC
           ) AS estatus_previo
         FROM "EXPEDICIONES_ESTATUS_HISTORIAL" AS historial
         WHERE historial."ID_EXPEDICION" = ANY($1::int[])
       )
       SELECT DISTINCT ON (expedicion_id)
         expedicion_id,
         fecha
       FROM historial_ordenado
       WHERE estatus_id = $2
         AND estatus_previo = $3
       ORDER BY expedicion_id ASC, fecha DESC, historial_id DESC`,
      [expedicionIds, ID_ESTATUS_PENDIENTE_RECEPCION, ID_ESTATUS_TRANSITO],
    );

    llegadaResult.rows.forEach((row) => {
      llegadaByExpedicionId.set(Number(row.expedicion_id), row.fecha);
    });
  }

  const recepcionByRootId = new Map();
  recepcionesResult.rows.forEach((row) => {
    recepcionByRootId.set(Number(row.root_lote_id), {
      ID: Number(row.recepcion_id),
      LOTE_RECIBIDO_ID: Number(row.recepcion_lote_id),
      FECHA: row.recibido_en,
      OBSERVACIONES: row.observaciones,
      UBICACION: mapUbicacion(
        row.recepcion_ubicacion_id,
        row.recepcion_ubicacion_codigo,
        row.recepcion_ubicacion_nombre,
      ),
      USUARIO: mapUser(
        row.recibio_usuario_id,
        row.recibio_usuario_codigo,
        row.recibio_usuario_nombre,
      ),
    });
  });

  return referenciasResult.rows.map((row) => {
    const refId = Number(row.ref_id);
    const loteId = Number(row.lote_id);
    const rootId = Number(row.root_id);
    const expedicionData = expedicionByRootId.get(rootId) || null;
    const origen = ubicacionesByLoteTipo.get(`${rootId}:${ID_TIPO_UBICACION_ORIGEN}`)
      || ubicacionesByLoteTipo.get(`${loteId}:${ID_TIPO_UBICACION_ORIGEN}`)
      || null;
    const destino = ubicacionesByLoteTipo.get(`${rootId}:${ID_TIPO_UBICACION_DESTINO}`)
      || ubicacionesByLoteTipo.get(`${loteId}:${ID_TIPO_UBICACION_DESTINO}`)
      || null;

    return {
      REFERENCIA: {
        ID: refId,
        ID_TIPO: Number(row.tipo_id),
        REFERENCIA: row.referencia,
        DESCRIPCION: row.descripcion,
        CREADO_EN: row.referencia_creado_en,
        TIPO: {
          ID: Number(row.tipo_id),
          CODIGO: row.tipo_codigo,
          CLAVE: row.tipo_clave,
          NOMBRE: row.tipo_nombre,
        },
      },
      PRODUCTOS: productosByRefId.get(refId) || [],
      LOTE: {
        ID: loteId,
        PADRE_ID: mapNumber(row.lote_padre_id),
        CREADO_EN: row.lote_creado_en,
        ACTUALIZADO_EN: row.lote_actualizado_en,
        TIPO: mapTipo(
          row.lote_tipo_id,
          row.lote_tipo_codigo,
          row.lote_tipo_nombre,
          row.lote_tipo_es_final,
        ),
      },
      LOTE_RAIZ: {
        ID: rootId,
        PADRE_ID: mapNumber(row.root_padre_id),
        CREADO_EN: row.root_creado_en,
        ACTUALIZADO_EN: row.root_actualizado_en,
        TIPO: mapTipo(
          row.root_tipo_id,
          row.root_tipo_codigo,
          row.root_tipo_nombre,
          row.root_tipo_es_final,
        ),
      },
      UBICACION_ORIGEN: origen,
      UBICACION_DESTINO: destino,
      EXPEDICION: expedicionData ? expedicionData.EXPEDICION : null,
      EMBARQUE: expedicionData ? expedicionData.EMBARQUE : null,
      LLEGADA_EN: expedicionData
        ? (llegadaByExpedicionId.get(expedicionData.EXPEDICION.ID) || null)
        : null,
      RECEPCION: recepcionByRootId.get(rootId) || null,
    };
  });
}

const router = express.Router();

router.get('/referencias', requirePermiso('trazabilidad.leer'), async (req, res, next) => {
  try {
    const filters = parseFilters(req.query);
    const items = await listReferenciasTrazabilidad(filters);
    sendData(res, 200, { ITEMS: items });
  } catch (err) {
    if (err.publicError) {
      sendError(res, err.status || 400, { error: err.publicError });
      return;
    }
    next(err);
  }
});

module.exports = router;
