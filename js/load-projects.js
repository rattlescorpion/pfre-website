/**
 * js/load-projects.js
 * Property Finder Real Estate - Mumbai
 * Project Catalog Loader & Dynamic Filter Engine
 */

(function (window, document) {
  'use strict';

  let allProjects = [];
  let activeCategory = 'all';
  let activeSearchTerm = '';
  let activeLocality = 'all';
  let activeDeveloper = 'all';

  function getCategoryBadge(category) {
    const map = {
      ready: { label: 'Ready Possession', class: 'badge-green' },
      uc: { label: 'Under Construction', class: 'badge-blue' },
      launch: { label: 'New Launch', class: 'badge-gold' }
    };
    const match = map[category] || { label: 'Project', class: 'badge-gray' };
    return `<span class="badge ${match.class}">${match.label}</span>`;
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function createProjectCardHtml(project) {
    const rawImage = (project.images && project.images[0]) || '/images/og-banner.jpg';
    const primaryImg = typeof rawImage === 'string' &&
      (rawImage.startsWith('/images/') || rawImage.startsWith('/uploads/') || /^https:\/\//i.test(rawImage))
      ? escapeHTML(rawImage) : '/images/og-banner.jpg';
    const detailUrl = `project-detail.html?slug=${encodeURIComponent(String(project.slug || project.id || ''))}`;
    const phone = String(window.PFRE_CONFIG?.BRAND?.phone || '+919619230958').replace(/[^\d+]/g, '');
    const phoneDigits = phone.replace(/\D/g, '');
    const title = escapeHTML(project.title || project.name || 'Project');
    const developer = escapeHTML(project.developer || 'Developer details on request');
    const location = escapeHTML(project.location || project.locality || 'Mumbai');
    const rera = escapeHTML(project.reraId || 'MahaRERA details on request');
    const type = escapeHTML(project.type || 'Residential');
    const description = escapeHTML(project.description || 'Modern architecture with thoughtfully planned configurations and amenities.');
    const config = escapeHTML(project.config || 'Contact for configuration');
    const carpetArea = escapeHTML(project.carpetArea || 'Contact for Area');
    const priceRange = escapeHTML(project.priceRange || 'Price on Request');
    const possession = escapeHTML(project.possession || project.status || 'Contact for details');
    const category = escapeHTML(project.category || 'project');
    const whatsappText = encodeURIComponent(`Hello, I am interested in ${project.title || project.name || 'this project'} by ${project.developer || 'the developer'} at ${project.location || project.locality || 'Mumbai'}. Please share floor plans and brochure.`);

    return `
      <article class="project-card-lg" data-category="${category}" data-id="${escapeHTML(project.id || '')}">
        <div class="project-img-lg">
          <img src="${primaryImg}" alt="${title}" loading="lazy" onerror="this.src='/images/og-banner.jpg'">
          <div class="prop-badge-stack">
            ${getCategoryBadge(project.category)}
            <span class="badge badge-gray">${type}</span>
          </div>
        </div>

        <div class="project-content-lg">
          <div class="project-meta-top">
            <span class="developer-tag">&#127970; ${developer}</span>
            <span class="rera-tag">&#128220; ${rera}</span>
          </div>

          <h3 class="project-title-lg">
            <a href="${detailUrl}">${title}</a>
          </h3>

          <p class="project-location-lg">&#128205; ${location}</p>
          <p class="project-desc-line">${description}</p>

          <div class="project-details-grid">
            <div class="p-detail-item">
              <label>Configuration</label>
              <strong>${config}</strong>
            </div>
            <div class="p-detail-item">
              <label>Carpet Area</label>
              <strong>${carpetArea}</strong>
            </div>
            <div class="p-detail-item">
              <label>Price Range</label>
              <strong class="text-blue">${priceRange}</strong>
            </div>
            <div class="p-detail-item">
              <label>Possession</label>
              <strong>${possession}</strong>
            </div>
          </div>

          <div class="project-card-actions">
            <a href="${detailUrl}" class="btn btn-outline btn-sm">View Floor Plans</a>
            <a href="https://wa.me/${phoneDigits}?text=${whatsappText}" target="_blank" rel="noopener" class="btn btn-green-inline btn-sm">&#128172; WhatsApp Brochure</a>
            <a href="tel:${phone}" class="btn btn-primary btn-sm">&#128222; Enquire</a>
          </div>
        </div>
      </article>
    `;
  }

  function renderProjects(projectsList) {
    const container = document.getElementById('projectsContainer') || document.querySelector('.projects-grid');
    if (!container) return;

    if (!projectsList || projectsList.length === 0) {
      container.innerHTML = `
        <div class="no-results-box" style="grid-column: 1 / -1; text-align: center; padding: 48px 20px;">
          <h3>No matching projects found</h3>
          <p>Try modifying your search criteria or explore other micro-markets in Mumbai.</p>
          <button id="resetProjectsFilterBtn" class="btn btn-outline btn-sm" style="margin-top: 12px;">Reset All Filters</button>
        </div>
      `;

      const resetBtn = document.getElementById('resetProjectsFilterBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', resetFilters);
      }
      return;
    }

    container.innerHTML = projectsList.map(createProjectCardHtml).join('');

    const countTarget = document.getElementById('projectCountLabel');
    if (countTarget) {
      countTarget.textContent = `Showing ${projectsList.length} verified projects`;
    }
  }

  function applyFilters() {
    let filtered = allProjects.slice();

    if (activeCategory !== 'all') {
      filtered = filtered.filter(p => p.category === activeCategory);
    }

    if (activeLocality !== 'all') {
      const term = activeLocality.toLowerCase();
      filtered = filtered.filter(p => String(p.location || p.locality || '').toLowerCase().includes(term));
    }

    if (activeDeveloper !== 'all') {
      const developer = activeDeveloper.toLowerCase();
      filtered = filtered.filter(p => String(p.developer || '').toLowerCase().includes(developer));
    }

    if (activeSearchTerm.trim() !== '') {
      const q = activeSearchTerm.toLowerCase().trim();
      filtered = filtered.filter(p => {
        return (
          String(p.title || p.name || '').toLowerCase().includes(q) ||
          String(p.developer || '').toLowerCase().includes(q) ||
          String(p.location || p.locality || '').toLowerCase().includes(q) ||
          (p.config && p.config.toLowerCase().includes(q))
        );
      });
    }

    renderProjects(filtered);
  }

  function resetFilters() {
    activeCategory = 'all';
    activeLocality = 'all';
    activeDeveloper = 'all';
    activeSearchTerm = '';

    const searchInput = document.getElementById('projectSearchInput');
    if (searchInput) searchInput.value = '';

    const localitySelect = document.getElementById('projectLocalitySelect') || document.getElementById('localityFilterSelect');
    if (localitySelect) localitySelect.value = 'all';

    const developerSelect = document.getElementById('developerFilterSelect');
    if (developerSelect) developerSelect.value = 'all';

    document.querySelectorAll('.tab-pill[data-project-category], .status-pill[data-status]').forEach(btn => {
      const category = btn.getAttribute('data-project-category') || btn.getAttribute('data-status');
      btn.classList.toggle('active', category === 'all');
    });

    applyFilters();
  }

  function bindEvents() {
    document.querySelectorAll('.tab-pill[data-project-category], .status-pill[data-status]').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tab-pill[data-project-category], .status-pill[data-status]').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        activeCategory = this.getAttribute('data-project-category') || this.getAttribute('data-status') || 'all';
        applyFilters();
      });
    });

    const searchInput = document.getElementById('projectSearchInput');
    if (searchInput) {
      let debounceTimer;
      searchInput.addEventListener('input', function (e) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          activeSearchTerm = e.target.value;
          applyFilters();
        }, 250);
      });
    }

    const developerSelect = document.getElementById('developerFilterSelect');
    if (developerSelect) {
      developerSelect.addEventListener('change', function (event) {
        activeDeveloper = event.target.value || 'all';
        applyFilters();
      });
    }

    const resetButton = document.getElementById('resetProjectFilters');
    if (resetButton) resetButton.addEventListener('click', resetFilters);

    const localitySelect = document.getElementById('projectLocalitySelect') || document.getElementById('localityFilterSelect');
    if (localitySelect) {
      localitySelect.addEventListener('change', function (e) {
        activeLocality = e.target.value;
        applyFilters();
      });
    }
  }

  async function init() {
    const container = document.getElementById('projectsContainer') || document.querySelector('.projects-grid');
    if (!container) return;

    try {
      if (window.pfreApi && typeof window.pfreApi.getProjects === 'function') {
        allProjects = await window.pfreApi.getProjects();
      } else {
        const res = await fetch('/data/projects.json');
        allProjects = await res.json();
      }

      bindEvents();

      const urlParams = new URLSearchParams(window.location.search);
      const catParam = urlParams.get('category');
      if (catParam) {
        activeCategory = catParam;
        const matchingBtn = document.querySelector(`.tab-pill[data-project-category="${catParam}"], .status-pill[data-status="${catParam}"]`);
        if (matchingBtn) {
          document.querySelectorAll('.tab-pill[data-project-category], .status-pill[data-status]').forEach(b => b.classList.remove('active'));
          matchingBtn.classList.add('active');
        }
      }

      applyFilters();
    } catch (err) {
      console.error('Failed to load project listings:', err);
      container.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 40px 16px;">
          <p class="text-muted">Unable to load project listings right now.</p>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window, document);