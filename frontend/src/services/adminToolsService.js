import api from './api';

// Admin action log and bulk email to students.
export const adminToolsService = {
  async getAuditLog({ action, limit = 50, offset = 0 } = {}) {
    const params = { limit, offset };
    if (action) params.action = action;
    const response = await api.get('/admin/audit-log', { params });
    return response.data;
  },

  async getAuditActions() {
    const response = await api.get('/admin/audit-log/actions');
    return response.data;
  },

  async previewEmailAudience(audience) {
    const response = await api.post('/admin/emails/preview', { audience });
    return response.data;
  },

  async sendEmail({ subject, body, audience }) {
    const response = await api.post('/admin/emails', { subject, body, audience });
    return response.data;
  },

  async getEmailCampaigns({ limit = 20, offset = 0 } = {}) {
    const response = await api.get('/admin/emails', { params: { limit, offset } });
    return response.data;
  },

  async getEmailCampaign(id) {
    const response = await api.get(`/admin/emails/${id}`);
    return response.data;
  },
};

// A student's choice to get announcement emails.
export const emailPreferencesService = {
  async get() {
    const response = await api.get('/users/me/email-preferences');
    return response.data;
  },

  async update(announcements) {
    const response = await api.put('/users/me/email-preferences', { announcements });
    return response.data;
  },
};

export default adminToolsService;
