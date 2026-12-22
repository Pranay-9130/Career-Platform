import api from './api';
import { waitForApi } from './apiWarmup';

// Every change below waits for the free API host to wake first. Without it a form sent to a
// sleeping server timed out after 30 seconds and never reached it.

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
    await waitForApi();
    const response = await api.post('/institutions/me/student', payload);
    return response.data;
  },

  async resendStudentCode() {
    await waitForApi();
    const response = await api.post('/institutions/me/student/resend');
    return response.data;
  },

  async verifyStudentCode(code) {
    await waitForApi();
    const response = await api.post('/institutions/me/student/verify', { code });
    return response.data;
  },

  async requestFaculty(payload) {
    await waitForApi();
    const response = await api.post('/institutions/me/faculty', payload);
    return response.data;
  },

  async resendFacultyCode(id) {
    await waitForApi();
    const response = await api.post(`/institutions/me/faculty/${id}/resend`);
    return response.data;
  },

  async verifyFacultyCode(id, code) {
    await waitForApi();
    const response = await api.post(`/institutions/me/faculty/${id}/verify`, { code });
    return response.data;
  },

  async requestChange(payload) {
    await waitForApi();
    const response = await api.post('/institutions/me/student/change', payload);
    return response.data;
  },

  async resendChangeCode() {
    await waitForApi();
    const response = await api.post('/institutions/me/student/change/resend');
    return response.data;
  },

  async verifyChangeCode(code) {
    await waitForApi();
    const response = await api.post('/institutions/me/student/change/verify', { code });
    return response.data;
  },

  async cancelChange() {
    await waitForApi();
    const response = await api.delete('/institutions/me/student/change');
    return response.data;
  },

  async addRecoveryEmail(email) {
    await waitForApi();
    const response = await api.post('/institutions/me/recovery-email', { email });
    return response.data;
  },

  async resendRecoveryCode() {
    await waitForApi();
    const response = await api.post('/institutions/me/recovery-email/resend');
    return response.data;
  },

  async verifyRecoveryCode(code) {
    await waitForApi();
    const response = await api.post('/institutions/me/recovery-email/verify', { code });
    return response.data;
  },

  // ------------------------------------------------------------ add a college

  async myCollegeRequest() {
    const response = await api.get('/institutions/requests/me');
    return response.data;
  },

  async requestCollege(payload) {
    await waitForApi();
    const response = await api.post('/institutions/requests', payload);
    return response.data;
  },

  async resendCollegeRequestCode(id) {
    await waitForApi();
    const response = await api.post(`/institutions/requests/${id}/resend`);
    return response.data;
  },

  async verifyCollegeRequest(id, code) {
    await waitForApi();
    const response = await api.post(`/institutions/requests/${id}/verify`, { code });
    return response.data;
  },

  async facultyStudentLinks(params = {}) {
    const response = await api.get('/institutions/faculty/student-links', { params });
    return response.data;
  },

  async facultyDecideStudentLink(id, action, reason = null) {
    await waitForApi();
    const response = await api.post(`/institutions/faculty/student-links/${id}/decision`, { action, reason });
    return response.data;
  },

  async facultyBulkDecideStudentLinks(body) {
    await waitForApi();
    const response = await api.post('/institutions/faculty/student-links/bulk-decision', body);
    return response.data;
  },

  async cancelCollegeRequest(id) {
    await waitForApi();
    const response = await api.delete(`/institutions/requests/${id}`);
    return response.data;
  },

  async adminCollegeRequests(params = {}) {
    const response = await api.get('/admin/institutions/requests', { params });
    return response.data;
  },

  async adminDecideCollegeRequest(id, action, reason, collegeName) {
    await waitForApi();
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
    await waitForApi();
    const response = await api.post('/admin/institutions', payload);
    return response.data;
  },

  async adminUpdate(id, payload) {
    await waitForApi();
    const response = await api.patch(`/admin/institutions/${id}`, payload);
    return response.data;
  },

  async adminAddDomain(id, payload) {
    await waitForApi();
    const response = await api.post(`/admin/institutions/${id}/domains`, payload);
    return response.data;
  },

  async adminRemoveDomain(id, domainId) {
    await waitForApi();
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
    await waitForApi();
    const response = await api.post(`/admin/institutions/${kind}/${id}/decision`, { action, reason: reason || null });
    return response.data;
  },
};
