/**
 * PFRE property catalog filters.
 * Selectors are aligned with properties.html.
 */
(function (window, document) {
  'use strict';

  const state = { intent: 'all', bhk: [], locality: 'all', keyword: '' };
  let debounceTimer = null;
  let initialized = false;

  function parseUrlParameters() {
    const params = new URLSearchParams(window.location.search);
    const intent = (params.get('intent') || params.get('purpose') || params.get('type') || 'all').toLowerCase();
    if (['buy', 'rent', 'commercial'].includes(intent)) state.intent = intent;

    const locality = params.get('locality');
    if (locality) state.locality = locality.trim().toLowerCase();

    const rawBhk = params.get('bhk') || params.get('configuration') ||
      (/^\d+\s*bhk$/i.test(params.get('type') || '') ? params.get('type') : '');
    if (rawBhk) {
      const numbers = rawBhk.match(/\d+/g);
      if (numbers) state.bhk = [...new Set(numbers.map(Number).filter(n => n > 0))];
    }
    state.keyword = (params.get('q') || params.get('keyword') || '').trim();
  }

  function syncControls() {
    document.querySelectorAll('[data-filter-intent]').forEach(button => {
      button.classList.toggle('active', button.dataset.filterIntent === state.intent);
    });
    document.querySelectorAll('[data-filter-bhk]').forEach(button => {
      const value = button.dataset.filterBhk;
      const active = value === 'all' ? state.bhk.length === 0 :
        (value === '4' ? state.bhk.some(n => n >= 4) : state.bhk.includes(Number(value)));
      button.classList.toggle('active', active);
    });
    const locality = document.getElementById('localitySelect');
    if (locality) {
      const requested = state.locality;
      locality.value = [...locality.options].some(o => o.value.toLowerCase() === requested)
        ? requested : (requested === '' ? 'all' : locality.value);
    }
    const search = document.getElementById('propertySearchInput');
    if (search) search.value = state.keyword;
  }

  function matches(item) {
    if (state.intent !== 'all' && String(item.intent || 'buy').toLowerCase() !== state.intent) return false;
    if (state.bhk.length) {
      const bhk = Number(item.bhk) || 0;
      if (!state.bhk.some(n => n >= 4 ? bhk >= 4 : bhk === n)) return false;
    }
    if (state.locality !== 'all' && state.locality !== '') {
      const locality = String(item.locality || '').toLowerCase();
      const address = String(item.address || '').toLowerCase();
      if (!locality.includes(state.locality) && !address.includes(state.locality)) return false;
    }
    if (state.keyword) {
      const haystack = [item.title, item.address, item.locality, item.propertyCode, item.reraId, item.intent]
        .map(v => String(v || '')).join(' ').toLowerCase();
      if (!haystack.includes(state.keyword.toLowerCase())) return false;
    }
    return true;
  }

  function updateUrl() {
    const params = new URLSearchParams();
    if (state.intent !== 'all') params.set('intent', state.intent);
    if (state.locality !== 'all' && state.locality) params.set('locality', state.locality);
    if (state.bhk.length) params.set('bhk', state.bhk.join(','));
    if (state.keyword) params.set('q', state.keyword);
    const query = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
  }

  function applyFilters() {
    const properties = Array.isArray(window.allPropertiesCache) ? window.allPropertiesCache : [];
    const filtered = properties.filter(matches);
    window.filteredPropertiesCache = filtered;
    window.dispatchEvent(new CustomEvent('pfre:properties-filtered', {
      detail: { filtered, total: filtered.length, criteria: { ...state } }
    }));
    const count = document.getElementById('resultsCount');
    if (count) count.textContent = 'Showing ' + filtered.length + ' of ' + properties.length + ' properties';
    const empty = document.getElementById('noResults');
    if (empty) empty.style.display = filtered.length ? 'none' : 'block';
    updateUrl();
  }

  function resetFilters() {
    state.intent = 'all'; state.bhk = []; state.locality = 'all'; state.keyword = '';
    syncControls();
    applyFilters();
  }

  function bindEvents() {
    // Delegate pill clicks so controls remain functional if the catalog UI is refreshed.
    document.addEventListener('click', event => {
      const intentButton = event.target.closest('[data-filter-intent]');
      if (intentButton) {
        event.preventDefault();
        state.intent = intentButton.dataset.filterIntent || 'all';
        syncControls(); applyFilters();
        return;
      }
      const bhkButton = event.target.closest('[data-filter-bhk]');
      if (bhkButton) {
        event.preventDefault();
        const value = bhkButton.dataset.filterBhk;
        state.bhk = (!value || value === 'all') ? [] : [Number(value)];
        syncControls(); applyFilters();
      }
    });
    const locality = document.getElementById('localitySelect');
    if (locality) locality.addEventListener('change', () => {
      state.locality = locality.value || 'all'; applyFilters();
    });
    const search = document.getElementById('propertySearchInput');
    if (search) search.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => { state.keyword = search.value.trim(); applyFilters(); }, 200);
    });
    const reset = document.getElementById('resetFiltersBtn');
    if (reset) reset.addEventListener('click', resetFilters);
    const openButton = document.getElementById('mobileFilterBtn');
    const closeButton = document.getElementById('closeMobileFilterBtn');
    const sidebar = document.getElementById('filterSidebar');
    if (openButton && sidebar) openButton.addEventListener('click', () => {
      const open = sidebar.classList.toggle('open');
      openButton.setAttribute('aria-expanded', String(open));
    });
    if (closeButton && sidebar) closeButton.addEventListener('click', () => {
      sidebar.classList.remove('open');
      if (openButton) openButton.setAttribute('aria-expanded', 'false');
    });
  }

  function init() {
    if (initialized) return;
    initialized = true;
    parseUrlParameters();
    bindEvents();
    syncControls();
    applyFilters();
    // The property loader may finish its async request after this script initializes.
    window.addEventListener('pfre:properties-loaded', applyFilters);
  }

  window.pfreFilter = { init, apply: applyFilters, reset: resetFilters, getState: () => ({ ...state, bhk: [...state.bhk] }) };
  document.addEventListener('DOMContentLoaded', init);
})(window, document);
