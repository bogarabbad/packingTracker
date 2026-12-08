const { pool } = require('./db');
const { httpError } = require('./httpError');

const PERMISO_UBICACIONES_TODAS = 'ubicaciones.todas';

/**
 * Exige un usuario interno (`ID_ORIGEN_USUARIO = 1`) con `UBICACION_ID` asignada.
 * Usar al crear entidades ligadas a ubicación (lotes, expediciones, lotes-ubicaciones, recepciones).
 * @returns {Promise<number>} UBICACION_ID del usuario
 */
async function requireUsuarioUbicacion(usuarioId, idOrigenUsuario, db = pool) {
  if (usuarioId === null || idOrigenUsuario !== 1) {
    throw httpError(400, 'usuario_sin_ubicacion');
  }

  const result = await db.query(
    'SELECT "UBICACION_ID" FROM "USUARIOS" WHERE "ID" = $1',
    [usuarioId],
  );
  const row = result.rows[0];
  if (!row) {
    throw httpError(400, 'invalid_usuario_id');
  }

  if (row.UBICACION_ID === null || row.UBICACION_ID === undefined) {
    throw httpError(400, 'usuario_sin_ubicacion');
  }

  return Number(row.UBICACION_ID);
}

/**
 * True si el usuario tiene el permiso (vía algún rol activo).
 */
async function usuarioTienePermiso(usuarioId, codigoPermiso, db = pool) {
  const result = await db.query(
    `SELECT 1
     FROM "USUARIOS_ROLES" AS ur
     JOIN "ROLES" AS r ON r."ID" = ur."ROL_ID"
     JOIN "ROLES_PERMISOS" AS rp ON rp."ROL_ID" = ur."ROL_ID"
     JOIN "PERMISOS" AS p ON p."ID" = rp."PERMISO_ID"
     WHERE ur."USUARIO_ID" = $1
       AND p."CODIGO" = $2
       AND r."ACTIVO" = true
       AND p."ACTIVO" = true
     LIMIT 1`,
    [usuarioId, codigoPermiso],
  );
  return result.rows.length > 0;
}

/**
 * Exige JWT de usuario (no solo token de equipo).
 * @returns {number} USUARIOS.ID
 */
function requireAuthUserId(auth) {
  const userId = auth && auth.userId != null ? Number(auth.userId) : null;
  if (!Number.isInteger(userId) || userId < 1) {
    throw httpError(401, 'auth_required');
  }
  return userId;
}

const ORIGEN_USUARIO_INTERNO = 1;

/**
 * Exige usuario autenticado con el permiso indicado.
 * El modo libre (solo token de equipo) ya no omite RBAC.
 */
async function assertUsuarioPermiso(auth, codigoPermiso, db = pool) {
  const userId = requireAuthUserId(auth);
  const ok = await usuarioTienePermiso(userId, codigoPermiso, db);
  if (!ok) {
    throw httpError(403, 'forbidden');
  }
  return userId;
}

/**
 * Actor interno tomado solo de la sesión JWT (B5: no del body).
 * @returns {{ USUARIO_ID: number, ID_ORIGEN_USUARIO: number }}
 */
function actorFromAuth(auth) {
  return {
    USUARIO_ID: requireAuthUserId(auth),
    ID_ORIGEN_USUARIO: ORIGEN_USUARIO_INTERNO,
  };
}

/**
 * Sobrescribe USUARIO_ID / ID_ORIGEN_USUARIO del registro con la sesión.
 * Si el body trae otro USUARIO_ID, responde `usuario_suplantado`.
 */
function bindActorUsuario(auth, record) {
  const actor = actorFromAuth(auth);
  if (
    record.USUARIO_ID != null
    && Number(record.USUARIO_ID) !== actor.USUARIO_ID
  ) {
    throw httpError(403, 'usuario_suplantado');
  }
  return {
    ...record,
    USUARIO_ID: actor.USUARIO_ID,
    ID_ORIGEN_USUARIO: actor.ID_ORIGEN_USUARIO,
  };
}

/**
 * True si el usuario tiene el rol activo `codigoRol`.
 */
async function usuarioTieneRol(usuarioId, codigoRol, db = pool) {
  const result = await db.query(
    `SELECT 1
     FROM "USUARIOS_ROLES" AS ur
     JOIN "ROLES" AS r ON r."ID" = ur."ROL_ID"
     WHERE ur."USUARIO_ID" = $1
       AND r."CODIGO" = $2
       AND r."ACTIVO" = true
     LIMIT 1`,
    [usuarioId, codigoRol],
  );
  return result.rows.length > 0;
}

/**
 * En tránsito: solo el chofer asignado o un admin pueden operar.
 * Si aún no hay chofer (expediciones legacy), basta con el permiso ya validado.
 */
async function assertChoferExpedicion(auth, choferUsuarioId, db = pool) {
  const userId = requireAuthUserId(auth);
  if (choferUsuarioId === null || choferUsuarioId === undefined) {
    return userId;
  }
  if (Number(choferUsuarioId) === userId) {
    return userId;
  }
  const admin = await usuarioTieneRol(userId, 'admin', db);
  if (admin) {
    return userId;
  }
  throw httpError(403, 'expedicion_otro_chofer');
}

/**
 * Códigos de permiso activos del usuario (roles activos).
 * @returns {Promise<string[]>}
 */
async function listPermisosUsuario(usuarioId, db = pool) {
  const result = await db.query(
    `SELECT DISTINCT p."CODIGO"
     FROM "USUARIOS_ROLES" AS ur
     JOIN "ROLES" AS r ON r."ID" = ur."ROL_ID"
     JOIN "ROLES_PERMISOS" AS rp ON rp."ROL_ID" = ur."ROL_ID"
     JOIN "PERMISOS" AS p ON p."ID" = rp."PERMISO_ID"
     WHERE ur."USUARIO_ID" = $1
       AND r."ACTIVO" = true
       AND p."ACTIVO" = true
     ORDER BY p."CODIGO"`,
    [usuarioId],
  );
  return result.rows.map((row) => row.CODIGO);
}

/**
 * Roles activos del usuario (ordenados por nombre).
 * @returns {Promise<Array<{ID: number, CODIGO: string, NOMBRE: string}>>}
 */
async function listRolesUsuario(usuarioId, db = pool) {
  const result = await db.query(
    `SELECT r."ID", r."CODIGO", r."NOMBRE"
     FROM "USUARIOS_ROLES" AS ur
     JOIN "ROLES" AS r ON r."ID" = ur."ROL_ID"
     WHERE ur."USUARIO_ID" = $1
       AND r."ACTIVO" = true
     ORDER BY r."NOMBRE", r."ID"`,
    [usuarioId],
  );
  return result.rows.map((row) => ({
    ID: Number(row.ID),
    CODIGO: row.CODIGO,
    NOMBRE: row.NOMBRE,
  }));
}

/**
 * Exige usuario interno con ubicación y, salvo `ubicaciones.todas`,
 * que `ubicacionId` sea la `UBICACION_ID` del usuario.
 * Si `ubicacionId` es null, solo exige la ubicación del usuario.
 * @returns {Promise<number>} UBICACION_ID del usuario
 */
async function assertUbicacionPermitida(
  usuarioId,
  idOrigenUsuario,
  ubicacionId,
  db = pool,
) {
  const ubicacionUsuario = await requireUsuarioUbicacion(
    usuarioId,
    idOrigenUsuario,
    db,
  );

  if (ubicacionId === null || ubicacionId === undefined) {
    return ubicacionUsuario;
  }

  if (Number(ubicacionId) === ubicacionUsuario) {
    return ubicacionUsuario;
  }

  const libre = await usuarioTienePermiso(
    usuarioId,
    PERMISO_UBICACIONES_TODAS,
    db,
  );
  if (!libre) {
    throw httpError(400, 'ubicacion_no_permitida');
  }

  return ubicacionUsuario;
}

module.exports = {
  PERMISO_UBICACIONES_TODAS,
  ORIGEN_USUARIO_INTERNO,
  requireUsuarioUbicacion,
  requireAuthUserId,
  usuarioTienePermiso,
  usuarioTieneRol,
  assertUsuarioPermiso,
  assertChoferExpedicion,
  actorFromAuth,
  bindActorUsuario,
  listPermisosUsuario,
  listRolesUsuario,
  assertUbicacionPermitida,
};
