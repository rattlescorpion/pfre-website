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
  const showModal = function (id) {
    const modal = el(id);
    modal.classList.add('open');
    document.body.classList.add('pm-modal-open');
    const firstField = modal.querySelector('input:not([type="hidden"]), select, textarea, button');
    if (firstField) window.setTimeout(function () { firstField.focus(); }, 30);
  };
  const closeModal = function (id) {
    el(id).classList.remove('open');
    if (!document.querySelector('.pm-modal.open')) document.body.classList.remove('pm-modal-open');
  };
  const locationText = function (project) {
    return [project.district, project.taluka, project.village, project.locality, project.area_name, project.city, project.state].filter(Boolean).join(', ');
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
        '<span class="pm-muted">' + esc(building.building_type) + (building.parent_building_id ? ' under ' + esc((buildings.find(function (parent) { return String(parent.id) === String(building.parent_building_id); }) || {}).building_name || 'parent building') : '') + ' · ' + esc(building.construction_status) +
        (building.total_floor_count != null ? ' · ' + esc(building.total_floor_count) + ' floors' : '') + ' · ' + esc(building.verification_status || 'unverified') + '</span>' + (building.possession_text ? '<div class="pm-muted">Possession: ' + esc(building.possession_text) + '</div>' : '') + '</div>' +
        (canManage() ? '<div class="pm-actions"><button type="button" class="btn btn-outline btn-sm" data-edit-building="' + esc(building.id) + '">Edit building</button><button type="button" class="btn btn-outline btn-sm" data-add-floor="' + esc(building.id) + '">+ Add floor</button></div>' : '') +
        '</div><div class="pm-floor-list">' + (floors.length ? floors.map(function (floor) {
          return canManage() ? '<button type="button" class="pm-chip pm-floor-chip" data-edit-floor="' + esc(floor.id) + '" data-building-id="' + esc(building.id) + '">' + esc(floor.floor_label) + ' · Edit</button>' : '<span class="pm-chip pm-floor-chip-readonly">' + esc(floor.floor_label) + '</span>';
        }).join('') : '<span class="pm-muted">No floors recorded yet.</span>') + '</div></article>';
    }).join('') : '<div class="pm-empty">No buildings or wings have been added yet.</div>';

    const configsHtml = configurations.length ? '<div class="pm-table-wrap"><table class="data-table w-100 text-xs"><thead><tr><th>Configuration</th><th>Bedrooms</th><th>Carpet Area</th><th>Availability</th><th>Verification</th>' + (canManage() ? '<th>Action</th>' : '') + '</tr></thead><tbody>' +
      configurations.map(function (item) {
        const area = item.carpet_area_min != null ? (item.carpet_area_min === item.carpet_area_max || item.carpet_area_max == null
          ? item.carpet_area_min : item.carpet_area_min + '–' + item.carpet_area_max) : 'Not specified';
        return '<tr><td><strong>' + esc(item.configuration_name) + '</strong><div class="pm-muted">' + esc([item.configuration_code, item.series_label].filter(Boolean).join(' · ') || 'No series label') + '</div></td><td>' + esc(item.bedroom_count == null ? '—' : item.bedroom_count) +
          '</td><td>' + esc(area) + ' ' + esc(item.area_unit || 'sq_ft') + '</td><td>' + esc(item.planned_unit_count == null ? '—' : item.planned_unit_count) + '</td><td>' + esc(item.availability_status || 'unknown') + '</td><td><span class="pm-chip">' + esc(item.verification_status || 'unverified') + '</span></td>' + (canManage() ? '<td><button type="button" class="btn btn-outline btn-sm" data-edit-unit="' + esc(item.id) + '">Edit</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>' : '<div class="pm-empty">No unit configurations have been added yet.</div>';

    el('pmProjectDetail').innerHTML =
      '<div class="pm-row"><div><h2 class="text-lg fw-bold">' + esc(project.name) + '</h2><div class="pm-muted">' + esc(locationText(project)) + '</div></div>' +
      (canManage() ? '<div class="d-flex gap-2 flex-wrap"><button type="button" class="btn btn-primary btn-sm" id="pmAddBuildingBtn">+ Building / Wing</button><button type="button" class="btn btn-outline btn-sm" id="pmAddUnitBtn">+ Unit Configuration</button></div>' : '') +
      '</div><div class="pm-grid mt-4"><div class="pm-card"><div class="pm-muted">Developer</div><strong>' + esc(project.developer_name || 'Not specified') + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Project status</div><strong>' + esc(project.project_status || 'unknown') + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">RERA number</div><strong>' + esc(project.project_rera_id || 'Not recorded') + '</strong></div></div>' +
      '<div class="pm-grid mt-2"><div class="pm-card"><div class="pm-muted">Buildings</div><strong>' + buildings.filter(function (b) { return !b.parent_building_id && b.building_type !== 'wing'; }).length + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Wings</div><strong>' + buildings.filter(function (b) { return b.building_type === 'wing' && b.parent_building_id; }).length + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Recorded Floors</div><strong>' + Object.keys(floorsByBuilding).reduce(function (sum, id) { return sum + (floorsByBuilding[id] || []).length; }, 0) + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Unit Series / Configurations</div><strong>' + configurations.length + '</strong></div>' +
      '<div class="pm-card"><div class="pm-muted">Planned Units (entered)</div><strong>' + configurations.reduce(function (sum, item) { return sum + (item.planned_unit_count == null ? 0 : Number(item.planned_unit_count)); }, 0) + '</strong><div class="pm-muted">Unknown counts are excluded; actual Property records are separate.</div></div></div>' +
      '<section class="mt-5"><div class="pm-row"><h3 class="text-md fw-bold">Buildings / Wings</h3><span class="pm-chip">' + buildings.length + '</span></div>' + buildingsHtml + '</section>' +
      '<section class="mt-5"><div class="pm-row"><h3 class="text-md fw-bold">Exact Unit Configurations</h3><span class="pm-chip">' + configurations.length + '</span></div>' + configsHtml + '</section>';
    const addBuilding = el('pmAddBuildingBtn');
    if (addBuilding) addBuilding.addEventListener('click', function () {
      el('pmBuildingForm').reset(); el('pmBuildingForm').dataset.editId = ''; populateBuildingParents(); toggleParentBuilding();
      el('pmBuildingTitle').textContent = 'Add Building / Wing'; showModal('pmBuildingModal');
    });
    const addUnit = el('pmAddUnitBtn');
    if (addUnit) addUnit.addEventListener('click', function () {
      el('pmUnitForm').reset(); el('pmUnitForm').dataset.editId = '';
      el('pmUnitTitle').textContent = 'Add Exact Unit Configuration'; populateUnitParents(); showModal('pmUnitModal');
    });
  }

  function populateBuildingParents(excludeId) {
    const eligible = buildings.filter(function (building) { return !building.parent_building_id && ['tower','block','phase','other'].includes(building.building_type) && String(building.id) !== String(excludeId || ''); });
    el('pmParentBuilding').innerHTML = '<option value="">Select parent building</option>' + eligible.map(function (building) { return '<option value="' + esc(building.id) + '">' + esc(building.building_name) + '</option>'; }).join('');
  }
  function toggleParentBuilding() {
    const isWing = el('pmBuildingType').value === 'wing';
    el('pmParentBuildingWrap').hidden = !isWing;
    el('pmParentBuilding').required = isWing;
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
        parent_building_id: el('pmBuildingType').value === 'wing' && el('pmParentBuilding').value ? Number(el('pmParentBuilding').value) : null,
        construction_status: el('pmBuildingStatus').value,
        verification_status: el('pmBuildingVerification').value,
        total_floor_count: el('pmBuildingFloors').value === '' ? null : Number(el('pmBuildingFloors').value)
      };
      const editId = form.dataset.editId;
      await request(editId ? API + '/buildings/' + encodeURIComponent(editId) : API + '/projects/' + encodeURIComponent(selectedProject.id) + '/buildings', {
        method: editId ? 'PATCH' : 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmBuildingModal'); form.reset(); form.dataset.editId = ''; el('pmBuildingTitle').textContent = 'Add Building / Wing'; await selectProject(selectedProject.id);
      notify(editId ? 'Building / wing updated.' : 'Building / wing saved.', 'success');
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
      const editId = form.dataset.editId;
      await request(editId ? API + '/floors/' + encodeURIComponent(editId) : API + '/buildings/' + encodeURIComponent(buildingId) + '/floors', {
        method: editId ? 'PATCH' : 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmFloorModal'); form.reset(); form.dataset.editId = ''; el('pmFloorTitle').textContent = 'Add Floor'; await selectProject(selectedProject.id);
      notify(editId ? 'Floor updated.' : 'Floor saved.', 'success');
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
        verification_status: el('pmUnitVerification').value,
        configuration_code: el('pmUnitCode').value.trim() || null,
        series_label: el('pmUnitSeries').value.trim() || null,
        planned_unit_count: el('pmUnitPlannedCount').value === '' ? null : Number(el('pmUnitPlannedCount').value),
        room_layout: el('pmUnitRoomLayout').value.trim() ? JSON.parse(el('pmUnitRoomLayout').value) : null,
        building_id: el('pmUnitBuilding').value ? Number(el('pmUnitBuilding').value) : null,
        floor_id: el('pmUnitFloor').value ? Number(el('pmUnitFloor').value) : null,
        source_text: el('pmUnitSource').value.trim() || null
      };
      const editId = form.dataset.editId;
      await request(editId ? API + '/unit-configurations/' + encodeURIComponent(editId) : API + '/projects/' + encodeURIComponent(selectedProject.id) + '/unit-configurations', {
        method: editId ? 'PATCH' : 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      closeModal('pmUnitModal'); form.reset(); form.dataset.editId = ''; el('pmUnitTitle').textContent = 'Add Exact Unit Configuration'; await selectProject(selectedProject.id);
      notify(editId ? 'Unit configuration updated.' : 'Unit configuration saved.', 'success');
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
      const addFloor = event.target.closest('[data-add-floor]');
      if (addFloor) {
        el('pmFloorForm').reset();
        el('pmFloorForm').dataset.editId = '';
        el('pmFloorTitle').textContent = 'Add Floor';
        el('pmFloorBuildingId').value = addFloor.getAttribute('data-add-floor');
        showModal('pmFloorModal');
        return;
      }
      if (!canManage()) return;
      const editBuilding = event.target.closest('[data-edit-building]');
      if (editBuilding) {
        const item = buildings.find(function (b) { return String(b.id) === editBuilding.getAttribute('data-edit-building'); });
        if (!item) return;
        el('pmBuildingForm').dataset.editId = item.id;
        populateBuildingParents(item.id);
        el('pmBuildingTitle').textContent = 'Edit Building / Wing';
        el('pmBuildingName').value = item.building_name || '';
        el('pmBuildingCode').value = item.building_code || '';
        el('pmBuildingType').value = item.building_type || 'tower';
        el('pmParentBuilding').value = item.parent_building_id || '';
        toggleParentBuilding();
        el('pmBuildingFloors').value = item.total_floor_count == null ? '' : item.total_floor_count;
        el('pmBuildingStatus').value = item.construction_status || 'unknown';
        el('pmBuildingVerification').value = item.verification_status || 'unverified';
        showModal('pmBuildingModal');
        return;
      }
      const editFloor = event.target.closest('[data-edit-floor]');
      if (editFloor) {
        const buildingId = editFloor.getAttribute('data-building-id');
        const item = (floorsByBuilding[buildingId] || []).find(function (f) { return String(f.id) === editFloor.getAttribute('data-edit-floor'); });
        if (!item) return;
        el('pmFloorForm').dataset.editId = item.id;
        el('pmFloorTitle').textContent = 'Edit Floor';
        el('pmFloorBuildingId').value = buildingId;
        el('pmFloorNumber').value = item.floor_number == null ? '' : item.floor_number;
        el('pmFloorLabel').value = item.floor_label || '';
        el('pmFloorType').value = item.floor_type || 'habitable';
        el('pmFloorHabitable').checked = Boolean(item.is_habitable);
        showModal('pmFloorModal');
        return;
      }
      const editUnit = event.target.closest('[data-edit-unit]');
      if (editUnit) {
        const item = configurations.find(function (c) { return String(c.id) === editUnit.getAttribute('data-edit-unit'); });
        if (!item) return;
        populateUnitParents();
        el('pmUnitForm').dataset.editId = item.id;
        el('pmUnitTitle').textContent = 'Edit Unit Configuration';
        el('pmUnitName').value = item.configuration_name || '';
        el('pmUnitCode').value = item.configuration_code || '';
        el('pmUnitSeries').value = item.series_label || '';
        el('pmUnitPlannedCount').value = item.planned_unit_count == null ? '' : item.planned_unit_count;
        const savedLayout = typeof item.room_layout === 'string' ? JSON.parse(item.room_layout) : item.room_layout;
        el('pmUnitRoomLayout').value = savedLayout ? JSON.stringify(savedLayout, null, 2) : '';
        el('pmUnitBedrooms').value = item.bedroom_count == null ? '' : item.bedroom_count;
        el('pmUnitArea').value = item.carpet_area_min == null ? '' : item.carpet_area_min;
        el('pmUnitPrice').value = item.price_min == null ? '' : item.price_min;
        el('pmUnitAvailability').value = item.availability_status || 'unknown';
        el('pmUnitVerification').value = item.verification_status || 'unverified';
        el('pmUnitBuilding').value = item.building_id || '';
        populateUnitFloors();
        el('pmUnitFloor').value = item.floor_id || '';
        el('pmUnitSource').value = item.source_text || '';
        showModal('pmUnitModal');
      }
    });
    el('pmUnitBuilding').addEventListener('change', populateUnitFloors);
    el('pmBuildingType').addEventListener('change', toggleParentBuilding);
    document.querySelectorAll('.pm-modal').forEach(function (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) closeModal(modal.id);
      });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        const open = document.querySelector('.pm-modal.open');
        if (open) closeModal(open.id);
      }
    });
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