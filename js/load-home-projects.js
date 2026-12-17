(function (window, document) {
  'use strict';

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function categoryLabel(category) {
    return ({ launch: 'New Launch', uc: 'Under Construction', ready: 'Ready Possession' })[category] || 'Project';
  }

  function renderFeaturedProjects(projects) {
    const container = document.getElementById('home-featured-projects');
    if (!container) return;
    const selected = projects.filter(project => project && project.featured === true).slice(0, 3);
    const visible = selected.length ? selected : projects.slice(0, 3);
    if (!visible.length) {
      container.innerHTML = '<p class="text-muted" style="grid-column:1/-1">No projects are currently published.</p>';
      return;
    }

    container.innerHTML = visible.map(project => {
      const title = escapeHTML(project.title || 'Project');
      const developer = escapeHTML(project.developer || 'Developer details on request');
      const location = escapeHTML(project.location || 'Mumbai');
      const config = escapeHTML(project.config || 'Contact for configuration');
      const possession = escapeHTML(project.possession || project.status || 'Contact for details');
      const category = escapeHTML(categoryLabel(project.category));
      const slug = encodeURIComponent(project.slug || project.id || '');
      const image = typeof project.images?.[0] === 'string' &&
        (project.images[0].startsWith('/images/') || project.images[0].startsWith('/uploads/') || /^https:\/\//i.test(project.images[0]))
        ? escapeHTML(project.images[0]) : '';
      return `
        <article class="listing-card">
          <a href="/project-detail.html?slug=${slug}" class="listing-thumb" aria-label="View ${title}">
            ${image ? `<img src="${image}" alt="${title}" loading="lazy" style="width:100%;height:100%;object-fit:cover;position:absolute;inset:0">` : '🏗️'}
            <span class="listing-badge">${category}</span>
          </a>
          <div class="listing-body">
            <div class="listing-title"><a href="/project-detail.html?slug=${slug}">${title}</a></div>
            <div class="listing-loc">🏢 ${developer} · ${location}</div>
            <div class="listing-specs">
              <div><strong>${config}</strong></div>
              <div>Possession: <strong>${possession}</strong></div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  async function init() {
    const container = document.getElementById('home-featured-projects');
    if (!container || !window.pfreApi || typeof window.pfreApi.getProjects !== 'function') return;
    try {
      const projects = await window.pfreApi.getProjects();
      if (Array.isArray(projects)) renderFeaturedProjects(projects);
    } catch (error) {
      // Keep the existing curated cards visible if the feed cannot be read.
      console.warn('Published homepage projects could not be loaded:', error?.message || 'unknown error');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window, document);
