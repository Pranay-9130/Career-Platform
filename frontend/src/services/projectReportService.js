import api from './api';

export const projectReportService = {
  async report(slug, payload) {
    const response = await api.post(`/projects/${encodeURIComponent(slug)}/report`, payload);
    return response.data;
  },

  async list(status = 'open', { limit = 50, offset = 0 } = {}) {
    const response = await api.get('/admin/project-reports', { params: { status, limit, offset } });
    return response.data;
  },

  async resolve(reportId, action, note) {
    const payload = note && note.trim() ? { action, note: note.trim() } : { action };
    const response = await api.post(`/admin/project-reports/${reportId}/resolve`, payload);
    return response.data;
  },
};
