// ========================================
// COLOMBIA EXPLORER v5 - Ajustes: favoritos instantáneos y departamentos expandibles
// ========================================

const API_BASE = 'https://api-colombia.com/api/v1';
const STORAGE_KEY = 'colombia-explorer:v5';

// Estado global
const state = {
  regions: [],
  departments: [],
  cities: [],
  favorites: [],
  notes: [],
  currentRegion: null,
  expandedDepartments: new Set(),
  searchTerm: '',
  showingFavoritesOnly: false,
  editingNote: null,
  imageCache: new Map(),
};

// ========== UTILIDADES ==========
function $(sel, root = document) {
  return root.querySelector(sel);
}
function $all(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}
function escapeHTML(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
function truncate(str, length) {
  if (!str) return '';
  return str.length > length ? str.substring(0, length) + '...' : str;
}
function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { favorites: [], notes: [] };
  } catch {
    return { favorites: [], notes: [] };
  }
}
function saveStore() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    favorites: state.favorites,
    notes: state.notes,
  }));
}

// ========== UI helpers ==========
function showLoading() {
  const grid = $('#cardsGrid');
  if (!grid) return;
  grid.innerHTML = `
    <div class="card" style="grid-column: 1/-1;">
      <p class="center muted">⏳ Cargando datos de Colombia...</p>
    </div>`;
}
function showError(message) {
  const grid = $('#cardsGrid');
  if (!grid) return;
  grid.innerHTML = `
    <div class="card" style="grid-column: 1/-1;">
      <p class="center" style="color: var(--accent);">❌ ${message}</p>
      <p class="center muted">Verifica tu conexión e intenta de nuevo.</p>
    </div>`;
}

// ========== WIKIPEDIA IMAGE FETCHING ==========
async function findRegionImage(name) {
  if (state.imageCache.has(name)) return state.imageCache.get(name);
  const queries = [
    `${name} (región de Colombia)`,
    `${name} Colombia región`,
    `Región ${name} (Colombia)`
  ];

  for (const q of queries) {
    try {
      const url = new URL('https://es.wikipedia.org/w/api.php');
      url.search = new URLSearchParams({
        origin: '*',
        action: 'query',
        format: 'json',
        generator: 'search',
        gsrlimit: '1',
        gsrsearch: q,
        prop: 'pageimages',
        piprop: 'thumbnail|original',
        pithumbsize: '1280'
      }).toString();

      const res = await fetch(url);
      const data = await res.json();

      if (data.query && data.query.pages) {
        const page = Object.values(data.query.pages)[0];
        const src = page.thumbnail?.source || page.original?.source;
        if (src) {
          state.imageCache.set(name, src);
          return src;
        }
      }
    } catch (_) {}
  }

  const fallback = 'https://upload.wikimedia.org/wikipedia/commons/2/21/Colombia_departments_blank_map.svg';
  state.imageCache.set(name, fallback);
  return fallback;
}

// ========== CARGA DE DATOS ==========
async function loadData() {
  try {
    console.log('🔄 Cargando datos desde la API...');
    const [regionsRes, deptsRes, citiesRes] = await Promise.all([
      axios.get(`${API_BASE}/Region`),
      axios.get(`${API_BASE}/Department`),
      axios.get(`${API_BASE}/City`)
    ]);
    state.regions = regionsRes.data;
    state.departments = deptsRes.data;
    state.cities = citiesRes.data;
    console.log('✅ Datos cargados:', {
      regiones: state.regions.length,
      departamentos: state.departments.length,
      ciudades: state.cities.length,
    });
  } catch (err) {
    console.error('❌ Error cargando API:', err);
    showError('No se pudieron cargar los datos desde la API de Colombia.');
  }
}

// ========== RENDERIZADO DE REGIONES (tarjetas) ==========
async function renderCards() {
  const grid = $('#cardsGrid');
  if (!grid) return;

  let filtered = [...state.regions];
  if (state.searchTerm) {
    filtered = filtered.filter(r =>
      (r.name || '').toLowerCase().includes(state.searchTerm.toLowerCase()) ||
      (r.description || '').toLowerCase().includes(state.searchTerm.toLowerCase())
    );
  }
  if (state.showingFavoritesOnly) {
    filtered = filtered.filter(r => state.favorites.some(f => f.id === r.id && f.type === 'region'));
  }

  $('#resultsCount').textContent = filtered.length;

  if (filtered.length === 0) {
    grid.innerHTML = `<p class='center muted'>No se encontraron resultados.</p>`;
    return;
  }

  grid.innerHTML = '<div class="loading-grid">Cargando imágenes...</div>';

  const cards = await Promise.all(filtered.map(async (region) => {
    const isFav = state.favorites.some(f => f.id === region.id && f.type === 'region');
    const deptCount = state.departments.filter(d => d.regionId === region.id).length;
    const img = await findRegionImage(region.name || region.nombre || '');
    // data attributes: data-fav-id and data-fav-type (útiles para actualizar UI)
    return `
      <div class="card" data-region-id="${region.id}">
        <div class="thumb" style="background-image:url('${img}');">
          <div class="thumb-overlay"></div>
        </div>
        <div class="meta">
          <span class="title">${escapeHTML(region.name)}</span>
          <button 
            class="fav-btn ${isFav ? 'active' : ''}" 
            data-fav-id="${region.id}" 
            data-fav-type="region"
            aria-pressed="${isFav ? 'true' : 'false'}"
            onclick="toggleFavorite(${region.id}, 'region', '${escapeHTML(region.name)}', this)">
            ${isFav ? '❤️' : '🤍'}
          </button>
        </div>
        <p class="small muted">${truncate(region.description || '', 85)}</p>
        <div class="chips">
          <span class="chip">📍 ${deptCount} departamentos</span>
        </div>
        <div class="actions">
          <button class="link" onclick="showRegionDetail(${region.id})">Ver más →</button>
        </div>
      </div>`;
  }));

  grid.innerHTML = cards.join('');
}

// ========== DETALLE DE REGIÓN y departamentos expandibles ==========
async function showRegionDetail(regionId) {
  const region = state.regions.find(r => r.id === regionId);
  if (!region) return;

  state.currentRegion = region;
  const intro = $('#detailIntro');
  const regionDetail = $('#regionDetail');
  if (intro) intro.style.display = 'none';
  if (regionDetail) regionDetail.style.display = 'block';

  $('#regionName').textContent = region.name;
  $('#regionDesc').textContent = region.description;

  // botón favorito en detalle
  const favBtn = $('#addFavoriteDetail');
  const isFav = state.favorites.some(f => f.id === region.id && f.type === 'region');
  if (favBtn) {
    favBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    favBtn.textContent = isFav ? '❤️ Quitar de favoritos' : '🤍 Añadir a favoritos';
    favBtn.onclick = () => {
      // llamar toggleFavorite y pasar el elemento favBtn para actualización inmediata
      toggleFavorite(region.id, 'region', region.name, favBtn);
    };
  }

  // renderiza departamentos (con expand)
  await renderDepartments(regionId);
  renderNotesSection(regionId);
}

// Renderiza lista de departamentos para la región con botón expand
async function renderDepartments(regionId) {
  const depts = state.departments.filter(d => d.regionId === regionId);
  const deptList = $('#deptList');
  if (!deptList) return;
  deptList.innerHTML = '';

  for (const dept of depts) {
    const cities = state.cities.filter(c => c.departmentId === dept.id);
    const isFav = state.favorites.some(f => f.id === dept.id && f.type === 'department');
    const isExpanded = state.expandedDepartments.has(dept.id);

    // wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'dept-item-wrapper';
    wrapper.dataset.deptId = dept.id;

    // inner HTML: expand button + info + fav btn
    wrapper.innerHTML = `
      <div class="dept-item">
        <div style="display:flex; align-items:center; gap:10px; width:100%;">
          <button class="expand-btn ${isExpanded ? 'expanded' : ''}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${isExpanded ? 'Ocultar municipios' : 'Ver municipios'}" onclick="toggleDepartmentDetails(${dept.id}, this)">▶</button>
          <div style="flex:1;">
            <strong>${escapeHTML(dept.name)}</strong>
            <div class="small muted">${cities.length} municipios</div>
          </div>
        </div>
        <button 
          class="fav-btn ${isFav ? 'active' : ''}" 
          data-fav-id="${dept.id}" 
          data-fav-type="department"
          aria-pressed="${isFav ? 'true' : 'false'}"
          onclick="toggleFavorite(${dept.id}, 'department', '${escapeHTML(dept.name)}', this)">
          ${isFav ? '❤️' : '🤍'}
        </button>
      </div>
      <div class="municipalities-list" style="display:${isExpanded ? 'block' : 'none'}; padding:10px 12px;"></div>
    `;

    deptList.appendChild(wrapper);

    // if expanded, fill municipalities-list
    if (isExpanded) {
      fillMunicipalities(wrapper, cities);
    }
  }
}

// Llena las ciudades dentro del wrapper de departamento
function fillMunicipalities(wrapperEl, cities) {
  const listDiv = wrapperEl.querySelector('.municipalities-list');
  if (!listDiv) return;
  if (!cities.length) {
    listDiv.innerHTML = '<p class="small muted">No hay municipios registrados</p>';
    return;
  }
  // mostrar hasta 50 y texto de "... y X más"
  const max = 50;
  const shown = cities.slice(0, max);
  const html = shown.map(c =>
    `<div class="municipality-item" title="${escapeHTML(c.name)}">📍 ${escapeHTML(c.name)}</div>`
  ).join('');
  const more = cities.length > max ? `<div class="municipality-item small muted">... y ${cities.length - max} más</div>` : '';
  listDiv.innerHTML = `<div class="municipalities-grid">${html}${more}</div>`;
}

// Toggle expand/close departamentos (invocado desde botón ▶)
function toggleDepartmentDetails(deptId, btnEl) {
  const wrapper = document.querySelector(`.dept-item-wrapper[data-dept-id="${deptId}"]`);
  if (!wrapper) return;
  const listDiv = wrapper.querySelector('.municipalities-list');

  if (state.expandedDepartments.has(deptId)) {
    // cerrar
    state.expandedDepartments.delete(deptId);
    if (listDiv) listDiv.style.display = 'none';
    if (btnEl) {
      btnEl.classList.remove('expanded');
      btnEl.setAttribute('aria-expanded', 'false');
    }
  } else {
    // abrir
    state.expandedDepartments.add(deptId);
    const cities = state.cities.filter(c => c.departmentId === deptId);
    fillMunicipalities(wrapper, cities);
    if (listDiv) listDiv.style.display = 'block';
    if (btnEl) {
      btnEl.classList.add('expanded');
      btnEl.setAttribute('aria-expanded', 'true');
    }
  }
  // No re-renderizamos toda la lista: solo actualizamos el DOM local.
}

// ========== FAVORITOS (optimizado: actualiza UI sin renderear todo) ==========
function toggleFavorite(id, type, name, el = null) {
  // id: number or string, type: 'region'|'department', el: elemento botón opcional
  const index = state.favorites.findIndex(f => f.id === id && f.type === type);
  let added = false;
  if (index >= 0) {
    state.favorites.splice(index, 1);
  } else {
    state.favorites.push({ id, type, name, date: new Date().toISOString() });
    added = true;
  }
  // persistir
  saveStore();
  updateFavoriteCount();

  // actualizar botón que disparó el evento (si se pasó)
  if (el) {
    if (added) {
      el.classList.add('active');
      el.setAttribute('aria-pressed', 'true');
      el.textContent = '❤️';
    } else {
      el.classList.remove('active');
      el.setAttribute('aria-pressed', 'false');
      el.textContent = '🤍';
    }
  }

  // también actualizar otros botones que representen el mismo item (si hay)
  const selector = `[data-fav-id="${id}"][data-fav-type="${type}"]`;
  $all(selector).forEach(btn => {
    if (btn === el) return;
    if (added) {
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = '❤️';
    } else {
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = '🤍';
    }
  });

  // Si estamos en la vista detalle, y el botón de detalle no fue el que llamó, actualizarlo
  const detailFav = $('#addFavoriteDetail');
  if (detailFav && (!el || detailFav !== el)) {
    const isFav = state.favorites.some(f => f.id === state.currentRegion?.id && f.type === 'region');
    detailFav.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    detailFav.textContent = isFav ? '❤️ Quitar de favoritos' : '🤍 Añadir a favoritos';
  }

  // Nota: no llamamos a renderCards() para evitar recargar imágenes y hacer el click instantáneo.
}

// Actualiza el contador visual de favoritos
function updateFavoriteCount() {
  const count = state.favorites.length;
  const el = $('#favCount');
  if (el) {
    el.textContent = count;
  }
}

// ========== NOTAS (CRUD) ==========
function renderNotesSection(regionId) {
  const section = $('#notesSection');
  if (!section) return;
  const regionNotes = state.notes.filter(n => n.regionId === regionId);

  section.innerHTML = `
    <div class="notes-crud">
      <h4>📝 Notas de ${escapeHTML(state.currentRegion?.name || '')}</h4>
      <input class="note-input" id="noteTitle" placeholder="Título" value="${state.editingNote?.title || ''}" />
      <textarea class="note-input" id="noteText" placeholder="Escribe tus observaciones...">${state.editingNote?.text || ''}</textarea>
      <button class="btn" id="saveNoteBtn">${state.editingNote ? '💾 Actualizar' : '➕ Guardar'} nota</button>
      <div class="notes-list">
        ${regionNotes.length ? regionNotes.map(n => `
          <div class="note" data-note-id="${n.id}">
            <strong>${escapeHTML(n.title)}</strong>
            <p>${escapeHTML(n.text)}</p>
            <small class="muted">${formatDate(n.date)}</small>
            <div class="actions">
              <button class="icon-btn" onclick="editNote('${n.id}')">✏️</button>
              <button class="icon-btn" onclick="deleteNote('${n.id}')">🗑️</button>
            </div>
          </div>`).join('') : '<p class="muted small">Sin notas aún.</p>'}
      </div>
    </div>`;

  // asignar evento al botón guardar (por si lo reemplazamos)
  const saveBtn = $('#saveNoteBtn');
  if (saveBtn) {
    saveBtn.onclick = () => saveNote();
  }
}

function saveNote() {
  const titleEl = $('#noteTitle');
  const textEl = $('#noteText');
  if (!titleEl) return;
  const title = titleEl.value.trim();
  const text = textEl ? textEl.value.trim() : '';
  if (!title) return alert('⚠️ Escribe un título');

  if (state.editingNote) {
    const note = state.notes.find(n => n.id === state.editingNote.id);
    if (note) {
      note.title = title;
      note.text = text;
      note.date = new Date().toISOString();
    }
    state.editingNote = null;
  } else {
    state.notes.push({
      id: crypto.randomUUID(),
      title,
      text,
      regionId: state.currentRegion.id,
      date: new Date().toISOString(),
    });
  }
  saveStore();
  renderNotesSection(state.currentRegion.id);
}

function editNote(id) {
  const note = state.notes.find(n => n.id === id);
  if (!note) return;
  state.editingNote = note;
  renderNotesSection(state.currentRegion.id);
}

function deleteNote(id) {
  if (!confirm('¿Eliminar esta nota?')) return;
  state.notes = state.notes.filter(n => n.id !== id);
  saveStore();
  renderNotesSection(state.currentRegion.id);
}

// ========== FILTROS Y EVENTOS ==========
function handleSearch(term) {
  state.searchTerm = term.trim();
  renderCards();
}
function clearSearch() {
  const input = $('#searchInput');
  if (input) input.value = '';
  state.searchTerm = '';
  renderCards();
}
function toggleFavoritesFilter() {
  state.showingFavoritesOnly = !state.showingFavoritesOnly;
  const btn = $('#showFavorites');
  if (btn) {
    btn.textContent = state.showingFavoritesOnly ? 'Mostrar todas' : `Favoritos (${state.favorites.length})`;
  }
  renderCards();
}

// ========== INICIALIZACIÓN ==========
async function init() {
  showLoading();
  const store = loadStore();
  state.favorites = store.favorites || [];
  state.notes = store.notes || [];
  await loadData();
  updateFavoriteCount();
  await renderCards(); // render inicial

  // listeners
  const searchInput = $('#searchInput');
  if (searchInput) searchInput.addEventListener('input', (e) => handleSearch(e.target.value));
  const clearBtn = $('#clearSearch');
  if (clearBtn) clearBtn.addEventListener('click', clearSearch);
  const favFilterBtn = $('#showFavorites');
  if (favFilterBtn) favFilterBtn.addEventListener('click', toggleFavoritesFilter);
}

document.addEventListener('DOMContentLoaded', init);
