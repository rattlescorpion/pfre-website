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
      projects: '/api/post-project',
      contacts: '/api/contacts',
      addProperty: '/api/add-property',
      postProject: '/api/post-project',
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
      // Authentication is provided by the same-origin signed session cookie.
      // Never ship a fallback admin password or trust a client-supplied password.
      const payload = { property: propertyData };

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
      try {
        const response = await fetch(API_CONFIG.endpoints.projects, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP error ${response.status}`);
        const result = await response.json();
        if (result && result.success === true && Array.isArray(result.projects) && result.projects.length > 0) {
          localStorage.setItem(API_CONFIG.storageKeys.projects, JSON.stringify(result.projects));
          return result.projects;
        }
        throw new Error('Project API returned no active records; checking the JSON backup.');
      } catch (apiError) {
        console.warn('Project API unavailable; trying the JSON backup:', apiError.message);
      }

      try {
        const response = await fetch('/data/projects.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP error ${response.status}`);
        const backup = await response.json();
        if (Array.isArray(backup) && backup.length > 0) {
          localStorage.setItem(API_CONFIG.storageKeys.projects, JSON.stringify(backup));
          return backup;
        }
        throw new Error('Project backup is empty or invalid.');
      } catch (backupError) {
        console.warn('Project JSON backup unavailable; using the last local cache:', backupError.message);
        return JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.projects) || '[]');
      }
    },

    async getProjectBySlug(slug) {
      const list = await this.getProjects();
      return list.find(item => item.slug === slug || item.id === slug) || null;
    },

    async addProject(projectData, adminPassword = '') {
      // Authentication is provided by the same-origin signed session cookie.
      const payload = { project: projectData };

      try {
        const response = await fetch(API_CONFIG.endpoints.postProject, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeader()
          },
          body: JSON.stringify(payload)
        });

        const result = await response.json().catch(() => ({}));
        if (response.ok && result.success) {
          return { success: true, data: result.project };
        }
        throw new Error(result.error || 'Server rejected project creation');
      } catch (err) {
        console.error('Project creation was not confirmed by the server:', err.message);
        return { success: false, offline: true, data: null, error: 'The project was not saved. Reconnect and retry.' };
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
        console.error('Contact save was not confirmed by the server:', err.message);
        return { success: false, data: null, offline: true, error: 'The contact was not saved. Reconnect and retry.' };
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
        console.error('Contact deletion was not confirmed by the server:', err.message);
        return { success: false, offline: true, error: 'The contact was not deleted. Reconnect and retry.' };
      }
    },

    /**
     * Leads & Public Enquiries
     */
    async submitInquiry(inquiryData) {
      const params = new URLSearchParams(window.location.search);
      const attribution = {
        utm_source: params.get('utm_source'),
        utm_medium: params.get('utm_medium'),
        utm_campaign: params.get('utm_campaign'),
        utm_content: params.get('utm_content'),
        utm_term: params.get('utm_term'),
        gclid: params.get('gclid'),
        fbclid: params.get('fbclid')
      };
      const attributionText = Object.entries(attribution)
        .filter(([key, value]) => value && String(value).trim())
        .map(([key, value]) => key + ': ' + String(value).trim().slice(0, 200))
        .join(' | ');
      const notes = [
        inquiryData.message ? String(inquiryData.message).trim() : '',
        'Marketing attribution: ' + (attributionText || 'No UTM or ad click ID found'),
        'Landing page: ' + window.location.pathname,
        'Referrer: ' + String(document.referrer || 'Direct / unknown').slice(0, 500)
      ].filter(Boolean).join('\n');
      const intentMap = { sell: 'sell', lease: 'lease', loan: 'loan' };
      const lead = {
        name: String(inquiryData.name || '').trim(),
        phone: String(inquiryData.phone || '').trim(),
        email: String(inquiryData.email || '').trim(),
        intent: intentMap[inquiryData.intent] || inquiryData.intent || 'buy',
        locality: String(inquiryData.locality || 'Malad West').trim(),
        budget: String(inquiryData.budget || '').trim(),
        notes,
        source: 'website_form'
      };
      const response = await fetch(API_CONFIG.endpoints.leads, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ lead, honeypot: '' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success !== true) {
        throw new Error(result.error || 'The enquiry could not be saved. Please retry or call PFRE directly.');
      }
      // Only record a successful submission locally after the server confirms it.
      const localEnquiries = JSON.parse(localStorage.getItem(API_CONFIG.storageKeys.enquiries) || '[]');
      localEnquiries.unshift({ ...lead, id: result.lead?.id || '', createdAt: new Date().toISOString() });
      localStorage.setItem(API_CONFIG.storageKeys.enquiries, JSON.stringify(localEnquiries.slice(0, 100)));
      return { success: true, data: result.lead || lead, synced: true };
    }
  };

  window.pfreApi = pfreApi;
})(window);