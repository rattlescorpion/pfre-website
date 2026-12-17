/**
 * js/config.js
 * Property Finder Real Estate - Mumbai
 * Global Application Configuration & Environment Settings
 */

(function (window) {
  'use strict';

  const PFRE_CONFIG = {
    BRAND: {
      name: 'Property Finder Real Estate',
      shortName: 'PFRE',
      tagline: 'Your Trusted Real Estate Partner in Mumbai',
      proprietor: 'Saurav Ganesh Chowdhury',
      established: '2018',

      // MahaRERA training credential. This is not an agent registration number.
      reraNumber: '',
      reraStatus: '20-hour training completed; certificate MRAT114639204 issued 4 November 2026; agent registration number not verified.',
      trainingCertificateNumber: 'MRAT114639204',
      trainingCertificateIssuedOn: '2026-11-04',
      trainingCertificateUrl: '/documents/maharera-training-completion-certificate.pdf',
      licenseType: 'MahaRERA Real Estate Agent Training Completion Certificate; not agent registration.',

      // Contact details
      phone: '+919326990050',
      displayPhone: '+919326990050',
      whatsapp: '+919326990050',
      email: 'propertyfinderre@gmail.com',

      // Official office address
      officeAddress: {
        line1: 'Shop No. 9, Ground Floor, Building No. 3',
        line2: 'Deepanjali Co-operative Housing Society Ltd.',
        line3: 'Baf-Hira Nagar, Lower Kharodi, Off. Marve Road',
        line4: 'Malad West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400095',
        country: 'India',

        // Preserved from the existing configuration.
        // Verify these coordinates before using them as the
        // precise location of the corrected office address.
        coordinates: {
          latitude: 19.1886,
          longitude: 72.8485
        }
      }
    },

    API: {
      BASE_URL: window.location.origin,
      TIMEOUT_MS: 10000,
      ENDPOINTS: {
        PROPERTIES: '/data/properties.json',
        PROJECTS: '/data/projects.json',
        CONTACTS: '/api/contacts',
        ADD_PROPERTY: '/api/add-property',
        POST_PROJECT: '/api/project-publications',
        LEADS: '/api/leads'
      }
    },

    FEATURES: {
      LIVE_AUTH: false,
      USE_POSTGRES: true,
      OFFLINE_MODE: true,
      ENABLE_SERVICE_WORKER: true,
      ANALYTICS: true,
      LEAD_DEDUPLICATION: true
    },

    LOCALITIES: [
      'Malad West',
      'Malad East',
      'Goregaon West',
      'Goregaon East',
      'Andheri West',
      'Andheri East',
      'Kandivali West',
      'Kandivali East',
      'Borivali West',
      'Borivali East',
      'Bandra West',
      'Bandra East'
    ],

    PROPERTY_TYPES: [
      '1 BHK',
      '2 BHK',
      '3 BHK',
      '4+ BHK',
      'Penthouse',
      'Commercial Office',
      'Retail Shop',
      'Industrial Gala'
    ],

    STORAGE_KEYS: {
      THEME: 'pfre_theme',
      SESSION: 'pfre_session',
      AUTH_TOKEN: 'pfre_auth_token',
      PROPERTIES: 'cms_properties',
      PROJECTS: 'cms_projects',
      CONTACTS: 'pfre_phonebook_contacts',
      CRM_LEADS: 'pfre_crm_leads',
      ENQUIRIES: 'pfre_enquiries',
      ACTIVITIES: 'pfre_crm_activities'
    },

    CURRENCY: {
      SYMBOL: '₹',
      CODE: 'INR',
      LOCALE: 'en-IN'
    }
  };

  window.PFRE_CONFIG = PFRE_CONFIG;
})(window);
