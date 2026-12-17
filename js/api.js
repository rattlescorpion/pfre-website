/**
 * js/api.js
 * Property Finder Real Estate - Mumbai
 * Unified Client API Service Layer
 */

(function (window) {
  'use strict';

  const API_CONFIG = {
    endpoints: {
      properties: '/api/properties',
      projects: '/api/project-publications',
      contacts: '/api/contacts',
      addProperty: '/api/add-property',
      postProject: '/api/project-publications',
      leads: '/api/leads'
    },
    storageKeys: {
      properties: 'cms_properties',
      projects: 'cms_projects',
      contacts: 'pfre_phonebook_contacts',
      enquiries: 'pfre_enquiries',
      crmLeads: 'pfre_crm_leads',
      session: 'pfre_session',
      authToken: 'pfre_auth_token'
    }
  };

  function getAuthHeader() {
    const token = sessionStorage.getItem(API_CONFIG.storageKeys.authToken) || '';
    const session = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.session) || '{}');
    const bearer = token || session.token || '';
    return bearer ? { Authorization: `Bearer ${bearer}` } : {};
  }

  const pfreApi = {
    /**
     * Properties
     */
    async getProperties() {
      try {
        const response = await fetch('/api/properties', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP error ${response.status}`);

        const result = await response.json();
        if (result && result.success === true && Array.isArray(result.properties)) {
          localStorage.setItem(API_CONFIG.storageKeys.properties, JSON.stringify(result.properties));
          return result.properties;
        }
        throw new Error('Property API returned an invalid response');
      } catch (apiError) {
        console.warn('Property API unavailable; trying the JSON backup:', apiError.message);
      }

      try {
        const response = await fetch('/data/properties.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP error ${response.status}`);

        const backup = await response.json();
        if (Array.isArray(backup)) {
          localStorage.setItem(API_CONFIG.storageKeys.properties, JSON.stringify(backup));
          return backup;
        }
        throw new Error('Property backup must contain an array');
      } catch (backupError) {
        console.warn('Property backup unavailable; using the last local cache:', backupError.message);
        return JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.properties) || '[]');
      }
    },

    async getPropertyById(id) {
      const list = await this.getProperties();
      return list.find(item => item.id === id) || null;
    },

    async addProperty(propertyData, adminPassword = '') {
      const payload = {
        adminPassword: adminPassword || sessionStorage.getItem(API_CONFIG.storageKeys.authToken) || 'pfre2026',
        property: propertyData
      };

      try {
        const response = await fetch(API_CONFIG.endpoints.addProperty, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeader()
          },
          body: JSON.stringify(payload)
        });

        const result = await response.json().catch(() => ({}));
        if (response.ok && result.success) {
          return { success: true, data: result.property };
        }
        throw new Error(result.error || 'Server rejected property creation');
      } catch (err) {
        console.error('Property creation failed; the server did not confirm the save:', err.message);
        return {
          success: false,
          offline: true,
          data: null,
          error: 'The property was not confirmed as saved on the server. Please reconnect and try again.'
        };
      }
    },

    /**
     * Projects
     */
    async getProjects() {
      let useStaticFallback = false;
      try {
        const response = await fetch(API_CONFIG.endpoints.projects, {
          cache: 'no-store',
          headers: { 'Accept': 'application/json' }
        });
        if (response.status === 503) {
          useStaticFallback = true; // Publication migration is not enabled yet.
        } else if (!response.ok) {
          throw new Error(`Project catalogue request failed with HTTP ${response.status}`);
        } else {
          const result = await response.json();
          if (!result || result.success !== true || !Array.isArray(result.projects)) {
            throw new Error('Project catalogue returned an invalid response.');
          }
          // An empty published feed is authoritative; never re-show stale drafts.
          return result.projects;
        }
      } catch (error) {
        if (!useStaticFallback && error instanceof TypeError) {
          useStaticFallback = true; // Network unavailable; static curated catalogue remains safe.
        } else if (!useStaticFallback) {
          throw error;
        }
      }

      if (useStaticFallback) {
        const fallback = await fetch('/data/projects.json', { cache: 'no-store' });
        if (!fallback.ok) throw new Error('The static project catalogue is unavailable.');
        const list = await fallback.json();
        if (!Array.isArray(list)) throw new Error('The static project catalogue has an invalid format.');
        return list;
      }
      return [];
    },

    async getProjectBySlug(slug) {
      const list = await this.getProjects();
      return list.find(item => item.slug === slug || item.id === slug) || null;
    },

    async addProject(projectData) {
      const projectId = projectData && projectData.projectId;
      const publicData = projectData && projectData.publicData;
      if (typeof projectId !== 'string' || !/^prj-[A-Za-z0-9-]{10,80}$/.test(projectId) ||
          !publicData || typeof publicData !== 'object' || Array.isArray(publicData)) {
        return {
          success: false,
          error: 'Create the Project 360° master record first, then submit its projectId and publicData for publication.'
        };
      }

      try {
        const response = await fetch(API_CONFIG.endpoints.postProject, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            ...getAuthHeader()
          },
          body: JSON.stringify({ projectId, publicData })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true) {
          throw new Error(result.message || result.error || 'Server rejected project publication.');
        }
        return { success: true, data: result.publication };
      } catch (err) {
        console.error('Project publication was not confirmed by the server:', err.message);
        return {
          success: false,
          offline: false,
          data: null,
          error: 'Project publication was not saved. Reconnect and retry after checking the server response.'
        };
      }
    },

    /**
     * Contacts Directory
     */
    async getContacts() {
      try {
        const response = await fetch(API_CONFIG.endpoints.contacts, {
          headers: getAuthHeader(),
          cache: 'no-cache'
        });
        if (response.ok) {
          const result = await response.json();
          if (result.success && Array.isArray(result.contacts)) {
            localStorage.setItem(API_CONFIG.storageKeys.contacts, JSON.stringify(result.contacts));
            return result.contacts;
          }
        }
      } catch (err) {
        console.warn('Contacts endpoint offline, serving local cache:', err.message);
      }
      return JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.contacts) || '[]');
    },

    async saveContact(contactData) {
      const isUpdate = Boolean(contactData.id && contactData.updatedAt);
      const method = isUpdate ? 'PUT' : 'POST';

      try {
        const response = await fetch(API_CONFIG.endpoints.contacts, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeader()
          },
          body: JSON.stringify({
            adminPassword: sessionStorage.getItem(API_CONFIG.storageKeys.authToken) || 'pfre2026',
            contact: contactData
          })
        });

        const result = await response.json().catch(() => ({}));
        if (response.ok && result.success) {
          return { success: true, data: result.contact };
        }
        throw new Error(result.error || 'Server failed to save contact');
      } catch (err) {
        console.warn('Contacts API offline, updating local cache:', err.message);
        const list = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.contacts) || '[]');
        const idx = list.findIndex(c => c.id === contactData.id);
        if (idx !== -1) {
          list[idx] = { ...list[idx], ...contactData };
        } else {
          list.unshift(contactData);
        }
        localStorage.setItem(API_CONFIG.storageKeys.contacts, JSON.stringify(list));
        return { success: true, data: contactData, offline: true };
      }
    },

    async deleteContact(id) {
      try {
        const response = await fetch(API_CONFIG.endpoints.contacts, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeader()
          },
          body: JSON.stringify({
            adminPassword: sessionStorage.getItem(API_CONFIG.storageKeys.authToken) || 'pfre2026',
            id
          })
        });

        const result = await response.json().catch(() => ({}));
        if (response.ok && result.success) {
          return { success: true };
        }
        throw new Error(result.error || 'Delete rejected by server');
      } catch (err) {
        console.warn('Delete contact API offline, updating local cache:', err.message);
        let list = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.contacts) || '[]');
        list = list.filter(c => c.id !== id);
        localStorage.setItem(API_CONFIG.storageKeys.contacts, JSON.stringify(list));
        return { success: true, offline: true };
      }
    },

    /**
     * Leads & Public Enquiries
     */
    async submitInquiry(inquiryData) {
      const payload = {
        id: 'lead-' + Date.now().toString(36),
        name: inquiryData.name || '',
        phone: inquiryData.phone || '',
        email: inquiryData.email || '',
        source: inquiryData.source || 'website_form',
        intent: inquiryData.intent || 'buy',
        locality: inquiryData.locality || 'Malad West',
        budget: inquiryData.budget || '',
        message: inquiryData.message || '',
        ts: Date.now(),
        createdAt: new Date().toISOString()
      };

      const localEnquiries = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.enquiries) || '[]');
      localEnquiries.unshift(payload);
      localStorage.setItem(API_CONFIG.storageKeys.enquiries, JSON.stringify(localEnquiries));

      const crmLeads = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.crmLeads) || '[]');
      const alreadyLogged = crmLeads.some(l => l.phone === payload.phone && payload.phone !== '');
      if (!alreadyLogged) {
        crmLeads.unshift({
          ...payload,
          stage: 'new',
          priority: 'hot',
          activities: [
            {
              type: 'lead_received',
              note: `Web form submitted from ${payload.source}`,
              ts: payload.createdAt
            }
          ]
        });
        localStorage.setItem(API_CONFIG.storageKeys.crmLeads, JSON.stringify(crmLeads));
      }

      try {
        const response = await fetch(API_CONFIG.endpoints.leads, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (response.ok) {
          return { success: true, data: payload, synced: true };
        }
      } catch (err) {
        console.log('Lead queued locally for CRM auto-sync:', err.message);
      }

      return { success: true, data: payload, synced: false };
    }
  };

  window.pfreApi = pfreApi;
})(window);