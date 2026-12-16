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

  async requestChange(payload) {
    const response = await api.post('/institutions/me/student/change', payload);
    return response.data;
  },

  async resendChangeCode() {
    const response = await api.post('/institutions/me/student/change/resend');
    return response.data;
  },

  async verifyChangeCode(code) {
    const response = await api.post('/institutions/me/student/change/verify', { code });
    return response.data;
  },

  async cancelChange() {
    const response = await api.delete('/institutions/me/student/change');
    return response.data;
  },

  async addRecoveryEmail(email) {
    const response = await api.post('/institutions/me/recovery-email', { email });
    return response.data;
  },

  async resendRecoveryCode() {
    const response = await api.post('/institutions/me/recovery-email/resend');
    return response.data;
  },

  async verifyRecoveryCode(code) {
    const response = await api.post('/institutions/me/recovery-email/verify', { code });
    return response.data;
  },

  // ------------------------------------------------------------ add a college

  async myCollegeRequest() {
    const response = await api.get('/institutions/requests/me');
    return response.data;
  },

  async requestCollege(payload) {
    const response = await api.post('/institutions/requests', payload);
    return response.data;
  },

  async resendCollegeRequestCode(id) {
    const response = await api.post(`/institutions/requests/${id}/resend`);
    return response.data;
  },

  async verifyCollegeRequest(id, code) {
    const response = await api.post(`/institutions/requests/${id}/verify`, { code });
    return response.data;
  },

  async cancelCollegeRequest(id) {
    const response = await api.delete(`/institutions/requests/${id}`);
    return response.data;
  },

  async adminCollegeRequests(params = {}) {
    const response = await api.get('/admin/institutions/requests', { params });
    return response.data;
  },

  async adminDecideCollegeRequest(id, action, reason, collegeName) {
    const response = await api.post(`/admin/institutions/requests/${id}/decision`, {
      action, reason: reason || null, college_name: collegeName || null,
    });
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

  async adminHistory(kind, id) {
    const response = await api.get(`/admin/institutions/${kind}/${id}/history`);
    return response.data;
  },

  async adminDecide(kind, id, action, reason) {
    const response = await api.post(`/admin/institutions/${kind}/${id}/decision`, { action, reason: reason || null });
    return response.data;
  },
};
