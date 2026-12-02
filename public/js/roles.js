document.addEventListener('DOMContentLoaded', async () => {
  if (!window.PackingApi.isAuthenticated()) {
    return;
  }

  const state = {
    page: 1,
    items: 20,
    total: 0,
    deleteId: null,
    detailRol: null,
    permisos: new Map(),
    relaciones: [],
    filters: { q: '', activo: '' },
  };

  const statusNode = document.getElementById('ro-status');
  const tbody = document.getElementById('ro-tbody');
  const pageLabel = document.getElementById('ro-page-label');
  const prevBtn = document.getElementById('ro-prev');
  const nextBtn = document.getElementById('ro-next');
  const formDialog = document.getElementById('ro-form-dialog');
  const detailDialog = document.getElementById('ro-detail-dialog');
  const deleteDialog = document.getElementById('ro-delete-dialog');
  const form = document.getElementById('ro-form');
  const formError = document.getElementById('ro-form-error');
  const formTitle = document.getElementById('ro-form-title');
  const detailPermisosStatus = document.getElementById('ro-detail-permisos-status');
  const detailPermisosError = document.getElementById('ro-detail-permisos-error');
  const detailPermisosTbody = document.getElementById('ro-detail-permisos-tbody');
  const detailPermisoSelect = document.getElementById('ro-detail-permiso');

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function optionalText(value) {
    const trimmed = String(value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  }

  function mapError(code) {
    const messages = {
      duplicate_codigo: 'Ya existe un rol con ese código.',
      duplicate_relacion: 'Ese permiso ya está asignado al rol.',
      invalid_codigo: 'Código inválido.',
      invalid_nombre: 'Nombre inválido.',
      invalid_descripcion: 'Descripción inválida.',
      invalid_activo: 'Estado activo inválido.',
      invalid_rol_id: 'Rol inválido.',
      invalid_permiso_id: 'Permiso inválido.',
      seed_not_deletable: 'Este registro no se puede eliminar.',
      record_in_use: 'El rol está en uso y no se puede eliminar.',
      not_found: 'Registro no encontrado.',
      unauthorized: 'Sesión no válida.',
    };
    return messages[code] || 'No se pudo completar la operación.';
  }

  function showFormError(message) {
    formError.textContent = message;
    formError.classList.toggle('hidden', !message);
  }

  function showDetailPermisosError(message) {
    detailPermisosError.textContent = message;
    detailPermisosError.classList.toggle('hidden', !message);
  }

  function openForm(row) {
    showFormError('');
    form.reset();
    document.getElementById('ro-activo').checked = true;
    document.getElementById('ro-id').value = row ? String(row.ID) : '';
    formTitle.textContent = row ? 'Editar rol' : 'Nuevo rol';

    if (row) {
      document.getElementById('ro-codigo').value = row.CODIGO || '';
      document.getElementById('ro-nombre').value = row.NOMBRE || '';
      document.getElementById('ro-descripcion').value = row.DESCRIPCION || '';
      document.getElementById('ro-activo').checked = Boolean(row.ACTIVO);
    }

    formDialog.showModal();
  }

  function closeForm() {
    if (formDialog.open) {
      formDialog.close();
    }
  }

  function closeDetail() {
    state.detailRol = null;
    state.relaciones = [];
    if (detailDialog.open) {
      detailDialog.close();
    }
  }

  function fillPermisoSelect(available) {
    detailPermisoSelect.innerHTML = '';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = available.length ? 'Selecciona un permiso' : 'Sin permisos disponibles';
    detailPermisoSelect.appendChild(blank);
    available
      .slice()
      .sort((a, b) => a.CODIGO.localeCompare(b.CODIGO, 'es'))
      .forEach((row) => {
        const option = document.createElement('option');
        option.value = String(row.ID);
        option.textContent = `${row.CODIGO} · ${row.NOMBRE}`;
        detailPermisoSelect.appendChild(option);
      });
    detailPermisoSelect.disabled = available.length === 0;
    document.getElementById('ro-detail-add').disabled = available.length === 0;
  }

  function renderDetailPermisos() {
    const rows = state.relaciones;
    detailPermisosStatus.textContent = rows.length
      ? `${rows.length} permiso(s)`
      : 'Sin permisos';

    if (!rows.length) {
      detailPermisosTbody.innerHTML = '<tr><td colspan="3" class="text-muted-foreground">Sin permisos.</td></tr>';
    } else {
      detailPermisosTbody.innerHTML = rows.map((rel) => {
        const permiso = state.permisos.get(rel.PERMISO_ID);
        const codigo = permiso ? permiso.CODIGO : `#${rel.PERMISO_ID}`;
        const nombre = permiso ? permiso.NOMBRE : '—';
        const deleteDisabled = rel.ES_SEMILLA ? 'disabled title="Registro semilla"' : '';
        return `
          <tr data-rel-id="${rel.ID}">
            <td><code>${escapeHtml(codigo)}</code></td>
            <td>${escapeHtml(nombre)}</td>
            <td class="text-right">
              <button type="button" class="ui-btn ui-btn-destructive ui-btn-sm" data-action="remove-permiso" ${deleteDisabled}>
                Quitar
              </button>
            </td>
          </tr>
        `;
      }).join('');
    }

    const assigned = new Set(rows.map((rel) => Number(rel.PERMISO_ID)));
    const available = [...state.permisos.values()].filter((row) => !assigned.has(Number(row.ID)));
    fillPermisoSelect(available);
  }

  async function loadDetailPermisos(rolId) {
    showDetailPermisosError('');
    detailPermisosStatus.textContent = 'Cargando…';
    const result = await window.PackingApi.request(
      `/roles-permisos?rol_id=${rolId}&items=200`,
    );
    if (!result.ok) {
      detailPermisosStatus.textContent = 'Error al cargar';
      showDetailPermisosError(mapError(result.error));
      window.PackingToast.toast(mapError(result.error), 'error');
      return;
    }
    state.relaciones = Array.isArray(result.data) ? result.data : [];
    renderDetailPermisos();
  }

  async function openDetail(row) {
    state.detailRol = row;
    document.getElementById('ro-detail-title').textContent = row.NOMBRE || 'Detalle del rol';
    document.getElementById('ro-detail-subtitle').textContent = row.CODIGO || '';
    document.getElementById('ro-detail-descripcion').textContent = row.DESCRIPCION || 'Sin descripción.';

    const activoBadge = document.getElementById('ro-detail-activo');
    activoBadge.textContent = row.ACTIVO ? 'Activo' : 'Inactivo';
    activoBadge.className = `ui-badge ${row.ACTIVO ? 'ui-badge-secondary' : 'ui-badge-outline'}`;

    detailDialog.showModal();
    await loadDetailPermisos(row.ID);
  }

  function renderRows(rows) {
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-muted-foreground">Sin registros.</td></tr>';
      return;
    }

    tbody.innerHTML = rows.map((row) => {
      const deleteDisabled = row.ES_SEMILLA ? 'disabled title="Registro semilla"' : '';
      return `
        <tr data-id="${row.ID}">
          <td><code>${escapeHtml(row.CODIGO)}</code></td>
          <td>${escapeHtml(row.NOMBRE)}</td>
          <td>${escapeHtml(row.DESCRIPCION || '—')}</td>
          <td>
            <span class="ui-badge ${row.ACTIVO ? 'ui-badge-secondary' : 'ui-badge-outline'}">
              ${row.ACTIVO ? 'Activo' : 'Inactivo'}
            </span>
          </td>
          <td class="text-right">
            <div class="inline-flex flex-wrap justify-end gap-2">
              <button type="button" class="ui-btn ui-btn-outline ui-btn-sm" data-action="detail">Permisos</button>
              <button type="button" class="ui-btn ui-btn-outline ui-btn-sm" data-action="edit">Editar</button>
              <button type="button" class="ui-btn ui-btn-destructive ui-btn-sm" data-action="delete" ${deleteDisabled}>Eliminar</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function updatePager() {
    const pages = Math.max(1, Math.ceil(state.total / state.items) || 1);
    pageLabel.textContent = state.total
      ? `Página ${state.page} de ${pages} · ${state.total} registro(s)`
      : '';
    prevBtn.disabled = state.page <= 1;
    nextBtn.disabled = state.page >= pages || state.total === 0;
  }

  async function loadPermisosCatalog() {
    const result = await window.PackingApi.request('/permisos?items=200');
    if (!result.ok) {
      throw new Error('permisos');
    }
    const rows = Array.isArray(result.data) ? result.data : [];
    state.permisos = new Map(rows.map((row) => [Number(row.ID), row]));
  }

  function buildListUrl() {
    const params = new URLSearchParams({
      page: String(state.page),
      items: String(state.items),
    });
    if (state.filters.q) {
      params.set('q', state.filters.q);
    }
    if (state.filters.activo) {
      params.set('activo', state.filters.activo);
    }
    return `/roles?${params}`;
  }

  function readFilters() {
    state.filters.q = document.getElementById('ro-filter-q').value.trim();
    state.filters.activo = document.getElementById('ro-filter-activo').value;
  }

  async function loadList() {
    statusNode.textContent = 'Cargando…';
    const result = await window.PackingApi.request(buildListUrl());

    if (!result.ok) {
      statusNode.textContent = 'Error al cargar';
      tbody.innerHTML = '<tr><td colspan="5" class="text-destructive">No se pudo obtener el catálogo.</td></tr>';
      window.PackingToast.toast(mapError(result.error), 'error');
      if (result.status === 401) {
        window.location.replace('/login');
      }
      return;
    }

    const rows = Array.isArray(result.data) ? result.data : [];
    state.total = result.metadata.total ?? rows.length;
    statusNode.textContent = `${state.total} registro(s)`;
    renderRows(rows);
    updatePager();
  }

  document.getElementById('ro-btn-new').addEventListener('click', () => openForm(null));
  document.getElementById('ro-form-cancel').addEventListener('click', closeForm);
  document.getElementById('ro-filters').addEventListener('submit', async (event) => {
    event.preventDefault();
    readFilters();
    state.page = 1;
    await loadList();
  });
  document.getElementById('ro-filters-clear').addEventListener('click', async () => {
    document.getElementById('ro-filters').reset();
    state.filters = { q: '', activo: '' };
    state.page = 1;
    await loadList();
  });
  document.getElementById('ro-detail-close').addEventListener('click', closeDetail);
  document.getElementById('ro-detail-edit').addEventListener('click', () => {
    const rol = state.detailRol;
    closeDetail();
    if (rol) {
      openForm(rol);
    }
  });
  document.getElementById('ro-delete-cancel').addEventListener('click', () => {
    state.deleteId = null;
    if (deleteDialog.open) {
      deleteDialog.close();
    }
  });

  prevBtn.addEventListener('click', async () => {
    if (state.page <= 1) {
      return;
    }
    state.page -= 1;
    await loadList();
  });

  nextBtn.addEventListener('click', async () => {
    const pages = Math.max(1, Math.ceil(state.total / state.items) || 1);
    if (state.page >= pages) {
      return;
    }
    state.page += 1;
    await loadList();
  });

  tbody.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }
    const row = button.closest('tr[data-id]');
    if (!row) {
      return;
    }
    const id = Number(row.dataset.id);
    const action = button.dataset.action;

    if (action === 'detail' || action === 'edit') {
      const result = await window.PackingApi.request(`/roles/${id}`);
      if (!result.ok) {
        window.PackingToast.toast(mapError(result.error), 'error');
        return;
      }
      if (action === 'detail') {
        await openDetail(result.data);
      } else {
        openForm(result.data);
      }
      return;
    }

    if (action === 'delete') {
      state.deleteId = id;
      document.getElementById('ro-delete-text').textContent = `¿Eliminar el rol ${row.children[0].textContent}?`;
      deleteDialog.showModal();
    }
  });

  detailPermisosTbody.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action="remove-permiso"]');
    if (!button || !state.detailRol) {
      return;
    }
    const row = button.closest('tr[data-rel-id]');
    if (!row) {
      return;
    }
    const relId = Number(row.dataset.relId);
    const result = await window.PackingApi.request(`/roles-permisos/${relId}`, {
      method: 'DELETE',
    });
    if (!result.ok) {
      showDetailPermisosError(mapError(result.error));
      window.PackingToast.toast(mapError(result.error), 'error');
      return;
    }
    window.PackingToast.toast('Permiso quitado');
    await loadDetailPermisos(state.detailRol.ID);
  });

  document.getElementById('ro-detail-add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.detailRol) {
      return;
    }
    showDetailPermisosError('');
    const permisoId = Number(detailPermisoSelect.value);
    if (!Number.isInteger(permisoId) || permisoId < 1) {
      showDetailPermisosError(mapError('invalid_permiso_id'));
      return;
    }

    const addBtn = document.getElementById('ro-detail-add');
    addBtn.disabled = true;
    try {
      const result = await window.PackingApi.request('/roles-permisos', {
        method: 'POST',
        body: JSON.stringify({
          ROL_ID: Number(state.detailRol.ID),
          PERMISO_ID: permisoId,
        }),
      });
      if (!result.ok) {
        showDetailPermisosError(mapError(result.error));
        window.PackingToast.toast(mapError(result.error), 'error');
        return;
      }
      window.PackingToast.toast('Permiso agregado');
      await loadDetailPermisos(state.detailRol.ID);
    } catch {
      showDetailPermisosError('Error de red.');
      window.PackingToast.toast('Error de red', 'error');
    } finally {
      addBtn.disabled = false;
    }
  });

  document.getElementById('ro-delete-confirm').addEventListener('click', async () => {
    if (!state.deleteId) {
      return;
    }
    const id = state.deleteId;
    const result = await window.PackingApi.request(`/roles/${id}`, { method: 'DELETE' });
    if (!result.ok) {
      window.PackingToast.toast(mapError(result.error), 'error');
      return;
    }
    state.deleteId = null;
    deleteDialog.close();
    window.PackingToast.toast('Rol eliminado');
    if (state.page > 1 && (state.total - 1) <= (state.page - 1) * state.items) {
      state.page -= 1;
    }
    await loadList();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError('');

    const idValue = document.getElementById('ro-id').value;
    const payload = {
      CODIGO: document.getElementById('ro-codigo').value.trim(),
      NOMBRE: document.getElementById('ro-nombre').value.trim(),
      DESCRIPCION: optionalText(document.getElementById('ro-descripcion').value),
      ACTIVO: document.getElementById('ro-activo').checked,
    };

    const submit = document.getElementById('ro-form-submit');
    submit.disabled = true;

    try {
      const result = idValue
        ? await window.PackingApi.request(`/roles/${idValue}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
        : await window.PackingApi.request('/roles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

      if (!result.ok) {
        showFormError(mapError(result.error));
        window.PackingToast.toast(mapError(result.error), 'error');
        return;
      }

      closeForm();
      window.PackingToast.toast(idValue ? 'Rol actualizado' : 'Rol creado');
      if (!idValue) {
        state.page = 1;
      }
      await loadList();
    } catch {
      showFormError('Error de red.');
      window.PackingToast.toast('Error de red', 'error');
    } finally {
      submit.disabled = false;
    }
  });

  try {
    await loadPermisosCatalog();
    await loadList();
  } catch {
    statusNode.textContent = 'Error al cargar';
    window.PackingToast.toast('Error de red', 'error');
  }
});
