import api from './api';

/** College linking for students and faculty. Admin calls live under /admin/institutions. */
export const institutionService = {
  async listColleges() {
    const response = await api.get('/institutions');
    return response.data;
  },

  async getMine() {
    const response = await api.get('/institutions/me');
    return response.data;
  },

  async linkCollege(payload) {
    const response = await api.post('/institutions/me/student', payload);
    return response.data;
  },

  async resendStudentCode() {
    const response = await api.post('/institutions/me/student/resend');
    return response.data;
  },

  async verifyStudentCode(code) {
    const response = await api.post('/institutions/me/student/verify', { code });
    return response.data;
  },

  async requestFaculty(payload) {
    const response = await api.post('/institutions/me/faculty', payload);
    return response.data;
  },

  async resendFacultyCode(id) {
    const response = await api.post(`/institutions/me/faculty/${id}/resend`);
    return response.data;
  },

  async verifyFacultyCode(id, code) {
    const response = await api.post(`/institutions/me/faculty/${id}/verify`, { code });
    return response.data;
  },

  // ------------------------------------------------------------ admin

  async adminList() {
    const response = await api.get('/admin/institutions');
    return response.data;
  },

  async adminCreate(payload) {
    const response = await api.post('/admin/institutions', payload);
    return response.data;
  },

  async adminUpdate(id, payload) {
    const response = await api.patch(`/admin/institutions/${id}`, payload);
    return response.data;
  },

  async adminAddDomain(id, payload) {
    const response = await api.post(`/admin/institutions/${id}/domains`, payload);
    return response.data;
  },

  async adminRemoveDomain(id, domainId) {
    const response = await api.delete(`/admin/institutions/${id}/domains/${domainId}`);
    return response.data;
  },

  async adminLinks(kind, params = {}) {
    const response = await api.get(`/admin/institutions/${kind}`, { params });
    return response.data;
  },

  async adminDecide(kind, id, action, reason) {
    const response = await api.post(`/admin/institutions/${kind}/${id}/decision`, { action, reason: reason || null });
    return response.data;
  },
};
