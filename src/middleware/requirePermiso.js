const { assertUsuarioPermiso } = require('../usuarioUbicacion');
const { sendError } = require('../respond');

/**
 * Middleware: exige usuario autenticado con al menos uno de los permisos.
 * @param {...string} codigos
 */
function requirePermiso(...codigos) {
  const lista = codigos.filter((codigo) => typeof codigo === 'string' && codigo.trim());
  if (lista.length === 0) {
    throw new Error('requirePermiso necesita al menos un código');
  }

  return async function requirePermisoMiddleware(req, res, next) {
    try {
      let lastError = null;
      for (const codigo of lista) {
        try {
          await assertUsuarioPermiso(req.auth, codigo);
          next();
          return;
        } catch (err) {
          lastError = err;
          if (err.publicError === 'auth_required') {
            break;
          }
        }
      }
      if (lastError && lastError.publicError) {
        sendError(res, lastError.status || 403, { error: lastError.publicError });
        return;
      }
      next(lastError);
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Aplica `recurso.leer|crear|editar|eliminar` según el método HTTP.
 * @param {string} recurso p. ej. `usuarios`, `roles`, `catalogos`
 */
function requirePermisoByMethod(recurso) {
  const map = {
    GET: `${recurso}.leer`,
    HEAD: `${recurso}.leer`,
    POST: `${recurso}.crear`,
    PUT: `${recurso}.editar`,
    PATCH: `${recurso}.editar`,
    DELETE: `${recurso}.eliminar`,
  };

  return function requirePermisoByMethodMiddleware(req, res, next) {
    const codigo = map[req.method];
    if (!codigo) {
      next();
      return;
    }
    return requirePermiso(codigo)(req, res, next);
  };
}

module.exports = { requirePermiso, requirePermisoByMethod };
