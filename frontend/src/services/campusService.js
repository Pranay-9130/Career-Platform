import api from './api';

/** Campus drives: placement staff calls and the student view (2.0, P3). */
export const campusService = {
  async overview() {
    return (await api.get('/campus/overview')).data;
  },
  async students(params) {
    return (await api.get('/campus/students', { params })).data;
  },
  async drives(status) {
    return (await api.get('/campus/drives', { params: status ? { status } : {} })).data;
  },
  async drive(id) {
    return (await api.get(`/campus/drives/${id}`)).data;
  },
  async createDrive(body) {
    return (await api.post('/campus/drives', body)).data;
  },
  async updateDrive(id, body) {
    return (await api.put(`/campus/drives/${id}`, body)).data;
  },
  async preview(criteria, institutionId) {
    return (await api.post('/campus/drives/preview', { criteria, institution_id: institutionId || null })).data;
  },
  async copyDrive(id) {
    return (await api.post(`/campus/drives/${id}/copy`)).data;
  },
  async college() {
    return (await api.get('/campus/college')).data;
  },
  async action(id, action, body = undefined) {
    return (await api.post(`/campus/drives/${id}/${action}`, body)).data;
  },
  async overrideEligibility(id, body) {
    return (await api.post(`/campus/drives/${id}/override`, body)).data;
  },
  async setRoundResult(id, body) {
    return (await api.put(`/campus/drives/${id}/round-result`, body)).data;
  },
  async importRoundResults(id, body) {
    return (await api.post(`/campus/drives/${id}/round-results/import`, body)).data;
  },
  async driveStudents(id, list, search) {
    return (await api.get(`/campus/drives/${id}/students`, { params: { list, search: search || undefined } })).data;
  },
  async shortlist(id, userIds) {
    return (await api.post(`/campus/drives/${id}/shortlist`, { user_ids: userIds })).data;
  },
  async setOutcome(id, userId, outcome) {
    return (await api.put(`/campus/drives/${id}/outcome`, { user_id: userId, outcome: outcome || null })).data;
  },
  async exportList(id, list, userIds = []) {
    const params = new URLSearchParams({ list });
    userIds.forEach((userId) => params.append('user_id', userId));
    const response = await api.get(`/campus/drives/${id}/export?${params}`, { responseType: 'blob' });
    const match = /filename="([^"]+)"/.exec(response.headers?.['content-disposition'] || '');
    return { blob: response.data, filename: match ? match[1] : `drive-${list}.csv` };
  },
  async pilotMetrics() {
    return (await api.get('/campus/pilot-metrics')).data;
  },
  async compare(id, rollNumbers) {
    return (await api.post(`/campus/drives/${id}/compare`, { roll_numbers: rollNumbers })).data;
  },
  async studentProfile(id) {
    return (await api.get(`/campus/students/${id}/placement-profile`)).data;
  },
  async verify(id, fields) {
    return (await api.post(`/campus/students/${id}/verify`, { fields })).data;
  },
  async bulkDecideProfiles(body) {
    return (await api.post('/campus/students/bulk-decision', body)).data;
  },
  async academicChanges(status = 'pending') {
    return (await api.get('/campus/academic-changes', { params: { status } })).data;
  },
  async decideChange(id, action, reason) {
    return (await api.post(`/campus/academic-changes/${id}/decision`, { action, reason: reason || null })).data;
  },
  async summary() {
    return (await api.get('/campus/my/summary')).data;
  },
  async myDrives() {
    return (await api.get('/campus/my/drives', { params: { dashboard: true } })).data;
  },
  async interest(id) {
    return (await api.post(`/campus/my/drives/${id}/interest`)).data;
  },
  async withdraw(id) {
    return (await api.delete(`/campus/my/drives/${id}/interest`)).data;
  },
};
