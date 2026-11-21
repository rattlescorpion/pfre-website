(function () {
  'use strict';

  const API = '/api/website/v1';
  let projects = [];
  let selectedProject = null;
  let buildings = [];
  let configurations = [];
  let floorsByBuilding = {};
  const canManage = function () {
    const user = window.pfreAuth && window.pfreAuth.getUser();
    return Boolean(user && Array.isArray(user.permissions) &&
      (user.permissions.includes('real_estate_projects.manage') || user.permissions.includes('*')));
  };
  const el = function (id) { return document.getElementById(id); };
  const esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  };
  const request = async function (url, options) {
    const response = await fetch(url, Object.assign({
      credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json' }
    }, options || {}));
    const body = await response.json().catch(function () { return {}; });
    if (!response.ok || body.success !== true) {
      const error = new Error(body.message || body.error || ('Request failed (' + response.status + ')'));
      error.status = response.status;
      throw error;
    }
    return body;
  };
  const notify = function (message, type) {
    if (typeof window.showToast === 'function') window.showToast(message, type || 'info');
    else window.alert(message);
  };
  const showModal = function (id) { el(id).classList.add('open'); };
  const closeModal = function (id) { el(id).classList.remove('open'); };
  const locationText = function (project) {
    return [project.locality, project.area_name, project.city, project.state].filter(Boolean).join(', ');
  };

  function renderProjectList() {
    const query = el('pmProjectSearch').value.trim().toLowerCase();
    const filtered = projects.filter(function (project) {
      return [project.name, project.developer_name, project.locality, project.city, project.project_rera_id]
        .some(function (value) { return String(value || '').toLowerCase().includes(query); });
    });
    el('pmProjectCount').textContent = projects.length;
    if (!filtered.length) {
      el('pmProjectList').innerHTML = '<div class="pm-empty">No projects match your search.</div>';
      return;
    }
    el('pmProjectList').innerHTML = filtered.map(function (project) {
      return '<button type="button" class="pm-project-button' + (selectedProject && selectedProject.id === project.id ? ' active' : '') + '" data-project-id="' + esc(project.id) + '">' +
        '<strong class="d-block">' + esc(project.name) + '</strong>' +
        '<span class="pm-muted">' + esc(project.developer_name || 'Developer not specified') + '</span><br>' +
        '<span class="pm-muted">' + esc(locationText(project)) + '</span></button>';
    }).join('');
  }

  async function loadProjects() {
    el('pmNotice').textContent = 'Loading projects from the organisation database…';
    try {
      const result = await request(API + '/projects?limit=200');
      projects = Array.isArray(result.data) ? result.data : [];
      renderProjectList();
      el('pmNotice').textContent = projects.length + ' projects loaded from the organisation database.';
      if (selectedProject) {
        const current = projects.find(function (project) { return project.id === selectedProject.id; });
        if (current) await selectProject(current.id);
        else {
          selectedProject = null;
          renderProjectPlaceholder();
        }
      } else if (projects.length) {
        await selectProject(projects[0].id);
      } else {
        renderProjectPlaceholder('No projects are currently recorded for this organisation.');
      }
    } catch (error) {
      el('pmNotice').textContent = error.status === 401 ? 'Your session has expired. Sign in again.' :
        error.status === 403 ? 'Your account does not have permission to view projects.' :
        'Projects could not be loaded: ' + error.message;
      el('pmProjectList').innerHTML = '<div class="pm-empty">Unable to load projects.</div>';
    }
  }

  function renderProjectPlaceholder(message) {
    el('pmProjectDetail').innerHTML = '<div class="pm-empty">' + esc(message || 'Select a project to view its structure.') + '</div>';
  }

  async function selectProject(projectId) {
    selectedProject = projects.find(function (project) { return project.id === projectId; }) || null;
    if (!selectedProject) return renderProjectPlaceholder();
    renderProjectList();
    el('pmProjectDetail').innerHTML = '<div class="pm-empty">Loading project structure…</div>';
    try {
      const [buildingResult, unitResult] = await Promise.all([
        request(API + '/projects/' + encodeURIComponent(projectId) + '/buildings?limit=100'),
        request(API + '/projects/' + encodeURIComponent(projectId) + '/unit-configurations?limit=100')
      ]);
      buildings = Array.isArray(buildingResult.data) ? buildingResult.data : [];
      configurations = Array.isArray(unitResult.data) ? unitResult.data : [];
      floorsByBuilding = {};
      await Promise.all(buildings.map(async function (building) {
        const result = await request(API + '/buildings/' + encodeURIComponent(building.id) + '/floors?limit=100');
        floorsByBuilding[building.id] = Array.isArray(result.data) ? result.data : [];
      }));
      renderProjectDetail();
    } catch (error) {
      el('pmProjectDetail').innerHTML = '<div class="pm-empty">Project structure could not be loaded: ' + esc(error.message) + '</div>';
    }
  }

  function renderProjectDetail() {
    const project = selectedProject;
    if (!project) return renderProjectPlaceholder();
    const buildingsHtml = buildings.length ? buildings.map(function (building) {
      const floors = floorsByBuilding[building.id] || [];
      return '<article class="pm-card"><div class="pm-row"><div><h3>' + esc(building.building_name) + '</h3>' +
        '<span class="pm-muted">' + esc(building.building_type) + ' · ' + esc(building.construction_status) +
        (building.total_floor_count != null ? ' · ' + esc(building.total_floor_count) + ' floors' : '') + '</span></div>' +
        (canManage() ? '<button type="button" class="btn btn-outline btn-sm" data-add-floor="' + esc(building.id) + '">+ Add Floor</button>' : '') +
        '</div><div class="pm-muted mt-3">' + (floors.length ? floors.map(function (floor) {
          return '<span class="pm-chip mr-1">' + esc(floor.floor_label) + '</span>';
        }).join('') : 'No floors recorded yet.') + '</div></article>';
    }).join('') : '<div class="pm-empty">No buildings or wings have been added yet.</div>';

    const configsHtml = configurations.length ? '<div class="table-responsive"><table class="data-table w-100 text-xs"><thead><tr><th>Configuration</th><th>Bedrooms</th><th>Carpet Area</th><th>Availability</th></tr></thead><tbody>' +
      configurations.map(function (item) {
        const area = item.carpet_area_min != null ? (item.carpet_area_min === item.carpet_area_max || item.carpet_area_max == null
          ? item.carpet_area_min : item.carpet_area_min + '–' + item.carpet_area_max) : 'Not specified';
        return '<tr><td><strong>' + esc(item.configuration_name) + '</strong></td><td>' + esc(item.bedroom_count == null ? '—' : item.bedroom_count) +
          '</td><td>' + esc(area) + ' ' + esc(item.area_unit || 'sq_ft') + '</td><td>' + esc(item.availability_status || 'unknown') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="pm-empty">No unit configurations have been added yet.</div>';

    el('pmProjectDetail').innerHTML =
      '<div class="pm-row"><div><h2 class="text-lg fw-bold">' + esc(project.name) + '</h2><div class="pm-muted">' + esc(locationText(project)) + '</div></div>' +
      (canManage() ? '<div class="d-flex gap-2 flex-wrap"><button type="button" class="btn btn-primary btn-sm" id="pmAddBuildingBtn">+ Building / Wing</button><button type="button" class="btn btn-outline btn-sm" id="pmAddUnitBtn">+ Unit Configuration</button></div>' : '') +
      '</div><div class="pm-grid mt-4"><div class="pm-card"><div class="pm-muted">Developer</div><strong>' + esc(project.developer_name || 'Not specified') + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Project status</div><strong>' + esc(project.project_status || 'unknown') + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">RERA number</div><strong>' + esc(project.project_rera_id || 'Not recorded') + '</strong></div></div>' +
      '<section class="mt-5"><div class="pm-row"><h3 class="text-md fw-bold">Buildings / Wings</h3><span class="pm-chip">' + buildings.length + '</span></div>' + buildingsHtml + '</section>' +
      '<section class="mt-5"><div class="pm-row"><h3 class="text-md fw-bold">Exact Unit Configurations</h3><span class="pm-chip">' + configurations.length + '</span></div>' + configsHtml + '</section>';
    const addBuilding = el('pmAddBuildingBtn');
    if (addBuilding) addBuilding.addEventListener('click', function () { showModal('pmBuildingModal'); });
    const addUnit = el('pmAddUnitBtn');
    if (addUnit) addUnit.addEventListener('click', function () { populateUnitParents(); showModal('pmUnitModal'); });
  }

  function populateUnitParents() {
    el('pmUnitBuilding').innerHTML = '<option value="">Not specified</option>' + buildings.map(function (building) {
      return '<option value="' + esc(building.id) + '">' + esc(building.building_name) + '</option>';
    }).join('');
    populateUnitFloors();
  }
  function populateUnitFloors() {
    const buildingId = el('pmUnitBuilding').value;
    const floors = floorsByBuilding[buildingId] || [];
    el('pmUnitFloor').innerHTML = '<option value="">Not specified</option>' + floors.map(function (floor) {
      return '<option value="' + esc(floor.id) + '">' + esc(floor.floor_label) + '</option>';
    }).join('');
  }

  async function submitBuilding(event) {
    event.preventDefault();
    const form = el('pmBuildingForm');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const payload = {
        building_name: el('pmBuildingName').value.trim(),
        building_code: el('pmBuildingCode').value.trim() || null,
        building_type: el('pmBuildingType').value,
        construction_status: el('pmBuildingStatus').value,
        total_floor_count: el('pmBuildingFloors').value === '' ? null : Number(el('pmBuildingFloors').value)
      };
      await request(API + '/projects/' + encodeURIComponent(selectedProject.id) + '/buildings', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmBuildingModal'); form.reset(); await selectProject(selectedProject.id);
      notify('Building / wing saved.', 'success');
    } catch (error) { notify('Building was not saved: ' + error.message, 'error'); }
    finally { button.disabled = false; }
  }

  async function submitFloor(event) {
    event.preventDefault();
    const form = el('pmFloorForm');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const buildingId = el('pmFloorBuildingId').value;
    try {
      const payload = {
        floor_number: el('pmFloorNumber').value === '' ? null : Number(el('pmFloorNumber').value),
        floor_label: el('pmFloorLabel').value.trim(),
        floor_type: el('pmFloorType').value,
        is_habitable: el('pmFloorHabitable').checked
      };
      await request(API + '/buildings/' + encodeURIComponent(buildingId) + '/floors', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmFloorModal'); form.reset(); await selectProject(selectedProject.id);
      notify('Floor saved.', 'success');
    } catch (error) { notify('Floor was not saved: ' + error.message, 'error'); }
    finally { button.disabled = false; }
  }

  async function submitUnit(event) {
    event.preventDefault();
    const form = el('pmUnitForm');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const area = el('pmUnitArea').value === '' ? null : Number(el('pmUnitArea').value);
    const price = el('pmUnitPrice').value === '' ? null : Number(el('pmUnitPrice').value);
    try {
      const payload = {
        configuration_name: el('pmUnitName').value.trim(),
        bedroom_count: el('pmUnitBedrooms').value === '' ? null : Number(el('pmUnitBedrooms').value),
        carpet_area_min: area,
        carpet_area_max: area,
        area_unit: 'sq_ft',
        price_min: price,
        price_max: price,
        price_currency: 'INR',
        availability_status: el('pmUnitAvailability').value,
        building_id: el('pmUnitBuilding').value ? Number(el('pmUnitBuilding').value) : null,
        floor_id: el('pmUnitFloor').value ? Number(el('pmUnitFloor').value) : null,
        source_text: el('pmUnitSource').value.trim() || null
      };
      await request(API + '/projects/' + encodeURIComponent(selectedProject.id) + '/unit-configurations', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmUnitModal'); form.reset(); await selectProject(selectedProject.id);
      notify('Unit configuration saved.', 'success');
    } catch (error) { notify('Unit configuration was not saved: ' + error.message, 'error'); }
    finally { button.disabled = false; }
  }

  document.addEventListener('DOMContentLoaded', function () {
    el('pmProjectSearch').addEventListener('input', renderProjectList);
    el('pmProjectList').addEventListener('click', function (event) {
      const button = event.target.closest('[data-project-id]');
      if (button) selectProject(button.getAttribute('data-project-id'));
    });
    el('pmProjectDetail').addEventListener('click', function (event) {
      const button = event.target.closest('[data-add-floor]');
      if (button) {
        el('pmFloorBuildingId').value = button.getAttribute('data-add-floor');
        showModal('pmFloorModal');
      }
    });
    el('pmUnitBuilding').addEventListener('change', populateUnitFloors);
    document.querySelectorAll('[data-close-modal]').forEach(function (button) {
      button.addEventListener('click', function () { closeModal(button.getAttribute('data-close-modal')); });
    });
    el('pmBuildingForm').addEventListener('submit', submitBuilding);
    el('pmFloorForm').addEventListener('submit', submitFloor);
    el('pmUnitForm').addEventListener('submit', submitUnit);
    el('refreshProjectsBtn').addEventListener('click', loadProjects);
    loadProjects();
  });
})();