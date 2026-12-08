document.addEventListener('DOMContentLoaded', async () => {
  if (!window.PackingApi.isAuthenticated()) {
    return;
  }

  const state = {
    tipos: [],
    lastQuery: null,
  };

  const form = document.getElementById('tr-search-form');
  const referenciaInput = document.getElementById('tr-referencia');
  const tipoSelect = document.getElementById('tr-id-tipo');
  const clearBtn = document.getElementById('tr-clear');
  const statusNode = document.getElementById('tr-status');
  const resultsNode = document.getElementById('tr-results');

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function formatDate(value) {
    if (!value) {
      return '—';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return String(value);
    }
    return date.toLocaleString('es-MX');
  }

  function userLabel(user) {
    if (!user) {
      return '—';
    }
    const codigo = user.CODIGO ? escapeHtml(user.CODIGO) : `#${user.ID}`;
    const nombre = user.NOMBRE ? escapeHtml(user.NOMBRE) : 'Sin nombre';
    return `${codigo} · ${nombre}`;
  }

  function ubicacionLabel(ubicacion) {
    if (!ubicacion) {
      return '—';
    }
    return `${escapeHtml(ubicacion.CODIGO)} · ${escapeHtml(ubicacion.NOMBRE)}`;
  }

  function tipoLabel(tipo) {
    if (!tipo) {
      return '—';
    }
    const clave = tipo.CLAVE ? `[ ${escapeHtml(tipo.CLAVE)} ] ` : '';
    return `${clave}${escapeHtml(tipo.NOMBRE || tipo.CODIGO || `#${tipo.ID}`)}`;
  }

  function loteLabel(lote) {
    if (!lote) {
      return '—';
    }
    const tipo = lote.TIPO ? escapeHtml(lote.TIPO.NOMBRE || lote.TIPO.CODIGO || `#${lote.TIPO.ID}`) : '—';
    return `#${lote.ID} · ${tipo}`;
  }

  function renderProductos(productos) {
    if (!productos.length) {
      return '<p class="text-sm text-muted-foreground">Sin productos ligados a esta referencia.</p>';
    }
    return `
      <div class="ui-table-wrap">
        <table class="ui-table" aria-label="Productos por referencia">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col">Cantidad</th>
              <th scope="col">Unidad</th>
              <th scope="col">Lote</th>
            </tr>
          </thead>
          <tbody>
            ${productos.map((producto) => `
              <tr>
                <td class="font-medium">${escapeHtml(producto.CLAVE_PRODUCTO)}</td>
                <td>${escapeHtml(producto.CANTIDAD)}</td>
                <td>${escapeHtml(producto.UNIDAD?.CODIGO || producto.UNIDAD?.NOMBRE || '—')}</td>
                <td>#${producto.ID_LOTE}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderResultados(items) {
    if (!items.length) {
      resultsNode.innerHTML = `
        <section class="ui-card">
          <div class="ui-card-content">
            <p class="text-sm text-muted-foreground">No hubo coincidencias para esa referencia.</p>
          </div>
        </section>
      `;
      return;
    }

    resultsNode.innerHTML = items.map((item) => {
      const expedicion = item.EXPEDICION;
      const embarque = item.EMBARQUE;
      const recepcion = item.RECEPCION;
      return `
        <section class="ui-card">
          <header class="ui-card-header">
            <h2 class="ui-card-title">${tipoLabel(item.REFERENCIA.TIPO)} ${escapeHtml(item.REFERENCIA.REFERENCIA)}</h2>
            <p class="ui-card-description">
              Lote empaque ${loteLabel(item.LOTE)} · Lote raíz ${loteLabel(item.LOTE_RAIZ)}
            </p>
          </header>
          <div class="ui-card-content grid gap-6">
            <section class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div class="ui-stat">
                <p class="ui-stat-label">Ubicación origen</p>
                <p class="mt-1 text-sm font-medium">${ubicacionLabel(item.UBICACION_ORIGEN)}</p>
              </div>
              <div class="ui-stat">
                <p class="ui-stat-label">Ubicación destino</p>
                <p class="mt-1 text-sm font-medium">${ubicacionLabel(item.UBICACION_DESTINO)}</p>
              </div>
              <div class="ui-stat">
                <p class="ui-stat-label">Llegada a destino</p>
                <p class="mt-1 text-sm font-medium">${escapeHtml(formatDate(item.LLEGADA_EN))}</p>
              </div>
              <div class="ui-stat">
                <p class="ui-stat-label">Creación referencia</p>
                <p class="mt-1 text-sm font-medium">${escapeHtml(formatDate(item.REFERENCIA.CREADO_EN))}</p>
              </div>
            </section>

            <section class="grid gap-6 lg:grid-cols-2">
              <div class="grid gap-3">
                <div>
                  <h3 class="text-sm font-semibold">Expedición</h3>
                  ${
                    expedicion
                      ? `
                        <p class="mt-1 text-sm">
                          <a class="font-medium hover:underline" href="/operacion/expediciones/${expedicion.ID}">
                            Expedición #${expedicion.ID}
                          </a>
                        </p>
                        <p class="mt-1 text-sm text-muted-foreground">
                          Unidad: ${escapeHtml(expedicion.UNIDAD?.CODIGO || '—')}${expedicion.UNIDAD?.PLACAS ? ` · ${escapeHtml(expedicion.UNIDAD.PLACAS)}` : ''}
                        </p>
                      `
                      : '<p class="mt-1 text-sm text-muted-foreground">Sin expedición asociada.</p>'
                  }
                </div>
                <div>
                  <h3 class="text-sm font-semibold">Embarque en origen</h3>
                  ${
                    embarque
                      ? `
                        <p class="mt-1 text-sm text-muted-foreground">Fecha: ${escapeHtml(formatDate(embarque.FECHA))}</p>
                        <p class="mt-1 text-sm text-muted-foreground">Usuario: ${userLabel(embarque.USUARIO)}</p>
                      `
                      : '<p class="mt-1 text-sm text-muted-foreground">Sin embarque registrado.</p>'
                  }
                </div>
                <div>
                  <h3 class="text-sm font-semibold">Recepción en destino</h3>
                  ${
                    recepcion
                      ? `
                        <p class="mt-1 text-sm text-muted-foreground">Fecha: ${escapeHtml(formatDate(recepcion.FECHA))}</p>
                        <p class="mt-1 text-sm text-muted-foreground">Usuario: ${userLabel(recepcion.USUARIO)}</p>
                        <p class="mt-1 text-sm text-muted-foreground">Ubicación: ${ubicacionLabel(recepcion.UBICACION)}</p>
                        ${recepcion.OBSERVACIONES ? `<p class="mt-1 text-sm text-muted-foreground">Obs.: ${escapeHtml(recepcion.OBSERVACIONES)}</p>` : ''}
                      `
                      : '<p class="mt-1 text-sm text-muted-foreground">Sin recepción registrada.</p>'
                  }
                </div>
              </div>

              <div class="grid gap-3">
                <div>
                  <h3 class="text-sm font-semibold">Referencia</h3>
                  <p class="mt-1 text-sm text-muted-foreground">ID: #${item.REFERENCIA.ID}</p>
                  <p class="mt-1 text-sm text-muted-foreground">Tipo: ${tipoLabel(item.REFERENCIA.TIPO)}</p>
                  <p class="mt-1 text-sm text-muted-foreground">Valor: ${escapeHtml(item.REFERENCIA.REFERENCIA)}</p>
                  ${item.REFERENCIA.DESCRIPCION ? `<p class="mt-1 text-sm text-muted-foreground">Descripción: ${escapeHtml(item.REFERENCIA.DESCRIPCION)}</p>` : ''}
                </div>
                <div>
                  <h3 class="text-sm font-semibold">Jerarquía de lotes</h3>
                  <p class="mt-1 text-sm text-muted-foreground">Empaque: ${loteLabel(item.LOTE)}</p>
                  <p class="mt-1 text-sm text-muted-foreground">Raíz embarcada: ${loteLabel(item.LOTE_RAIZ)}</p>
                </div>
              </div>
            </section>

            <section>
              <h3 class="mb-3 text-sm font-semibold">Productos relacionados</h3>
              ${renderProductos(item.PRODUCTOS)}
            </section>
          </div>
        </section>
      `;
    }).join('');
  }

  function fillTipos(rows) {
    tipoSelect.innerHTML = '<option value="">Todos</option>';
    rows.forEach((row) => {
      const option = document.createElement('option');
      option.value = String(row.ID);
      option.textContent = `${row.CLAVE ? `[ ${row.CLAVE} ] ` : ''}${row.NOMBRE}`;
      tipoSelect.appendChild(option);
    });
  }

  function mapError(code) {
    const messages = {
      invalid_referencia: 'Captura una referencia válida.',
      invalid_id_tipo: 'El tipo de referencia es inválido.',
      forbidden: 'Tu usuario no tiene permiso para consultar trazabilidad.',
      unauthorized: 'Sesión no válida.',
    };
    return messages[code] || 'No se pudo consultar la trazabilidad.';
  }

  async function loadTipos() {
    const result = await window.PackingApi.request('/referencias-tipos?items=100');
    if (!result.ok || !Array.isArray(result.data)) {
      throw new Error(result.error || 'load_tipos_failed');
    }
    state.tipos = result.data.slice().sort((a, b) => a.NOMBRE.localeCompare(b.NOMBRE, 'es'));
    fillTipos(state.tipos);
  }

  async function search() {
    const referencia = referenciaInput.value.trim();
    const idTipo = tipoSelect.value.trim();
    if (!referencia) {
      statusNode.textContent = 'Captura una referencia para buscar.';
      referenciaInput.focus();
      return;
    }

    state.lastQuery = { referencia, idTipo };
    statusNode.textContent = 'Consultando trazabilidad…';
    resultsNode.innerHTML = `
      <section class="ui-card">
        <div class="ui-card-content">
          <p class="text-sm text-muted-foreground">Consultando…</p>
        </div>
      </section>
    `;

    const params = new URLSearchParams({ referencia });
    if (idTipo) {
      params.set('id_tipo', idTipo);
    }

    const result = await window.PackingApi.request(`/trazabilidad/referencias?${params.toString()}`);
    if (!result.ok || !result.data || !Array.isArray(result.data.ITEMS)) {
      const message = mapError(result.error);
      statusNode.textContent = message;
      resultsNode.innerHTML = `
        <section class="ui-card">
          <div class="ui-card-content">
            <p class="text-sm text-destructive">${escapeHtml(message)}</p>
          </div>
        </section>
      `;
      if (window.PackingToast) {
        window.PackingToast.toast(message, 'error');
      }
      return;
    }

    const items = result.data.ITEMS;
    statusNode.textContent = `${items.length} coincidencia(s) para ${referencia}.`;
    renderResultados(items);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await search();
  });

  clearBtn.addEventListener('click', () => {
    form.reset();
    fillTipos(state.tipos);
    statusNode.textContent = 'Listo para buscar.';
    resultsNode.innerHTML = `
      <section class="ui-card">
        <div class="ui-card-content">
          <p class="text-sm text-muted-foreground">Ingresa una referencia para consultar su trazabilidad.</p>
        </div>
      </section>
    `;
    referenciaInput.focus();
  });

  try {
    await loadTipos();
  } catch {
    statusNode.textContent = 'No se pudieron cargar los tipos de referencia.';
    if (window.PackingToast) {
      window.PackingToast.toast('No se pudieron cargar los tipos de referencia.', 'error');
    }
  }
});
