(() => {
  const TOKEN_KEY = 'packingTracker.accessToken';
  const USER_KEY = 'packingTracker.usuario';

  function getToken() {
    return window.localStorage.getItem(TOKEN_KEY);
  }

  function getUsuario() {
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function setSession(payload) {
    window.localStorage.setItem(TOKEN_KEY, payload.access_token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(payload.usuario));
  }

  function clearSession() {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  }

  function parseJwtPayload(token) {
    if (typeof token !== 'string') {
      return null;
    }
    const parts = token.split('.');
    if (parts.length !== 3 || !parts.every((part) => part.length > 0)) {
      return null;
    }
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      return JSON.parse(window.atob(padded));
    } catch {
      return null;
    }
  }

  function isTokenUsable(token) {
    const payload = parseJwtPayload(token);
    if (!payload || typeof payload.exp !== 'number') {
      return false;
    }
    // Margen de 5s para evitar usar un token a punto de vencer.
    return payload.exp * 1000 > Date.now() + 5000;
  }

  function redirectToLogin() {
    if (window.location.pathname === '/login') {
      return;
    }
    window.location.replace('/login');
  }

  function isAuthenticated() {
    const token = getToken();
    if (!token) {
      return false;
    }
    if (!isTokenUsable(token)) {
      clearSession();
      return false;
    }
    return true;
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    const token = getToken();
    if (token) {
      if (!isTokenUsable(token)) {
        clearSession();
        redirectToLogin();
        return {
          ok: false,
          status: 401,
          data: null,
          metadata: {},
          error: 'token_expired',
          envelope: null,
        };
      }
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(path, {
      ...options,
      headers,
    });

    let envelope = null;
    const text = await response.text();
    if (text) {
      try {
        envelope = JSON.parse(text);
      } catch {
        envelope = null;
      }
    }

    if (response.status === 401) {
      const code = envelope && envelope.error && envelope.error.error;
      if (code !== 'invalid_credentials') {
        clearSession();
        redirectToLogin();
      }
    }

    return {
      ok: response.ok,
      status: response.status,
      data: envelope ? envelope.data : null,
      metadata: envelope ? envelope._metadata : {},
      error: envelope && envelope.error ? envelope.error.error : null,
      envelope,
    };
  }

  async function login(codigo, contrasena) {
    const result = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        CODIGO: codigo,
        CONTRASENA: contrasena,
      }),
    });

    if (result.ok && result.data) {
      setSession(result.data);
    }

    return result;
  }

  function logout() {
    clearSession();
  }

  window.PackingApi = {
    request,
    login,
    logout,
    getToken,
    getUsuario,
    isAuthenticated,
    clearSession,
  };
})();
