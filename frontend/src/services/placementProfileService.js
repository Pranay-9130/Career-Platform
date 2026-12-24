import api from './api';

/** Student placement profile (wizard) and the campus review calls for placement staff. */
export const placementProfileService = {
  async getMine() {
    const response = await api.get('/placement-profile/me');
    return response.data;
  },

  async getState() {
    const response = await api.get('/placement-profile/me/state');
    return response.data;
  },

  async previewUpload(file) {
    const body = new FormData();
    body.append('file', file);
    return (await api.post('/placement-profile/me/resume-preview/upload', body)).data;
  },

  async previewSaved(id) {
    return (await api.post(`/placement-profile/me/resume-preview/saved/${id}`)).data;
  },

  async importResume(values, previewToken) {
    return (await api.post('/placement-profile/me/resume-import', { values, preview_token: previewToken })).data;
  },

  async saveEssential(values, { submit = false, note = null } = {}) {
    const response = await api.put('/placement-profile/me/essential', {
      values,
      submit: Boolean(submit),
      note: note || null,
    });
    return response.data;
  },

  async saveStep(step, values, note) {
    const response = await api.put(`/placement-profile/me/steps/${step}`, { values, note: note || null });
    return response.data;
  },

  async cancelChange(id) {
    const response = await api.delete(`/placement-profile/me/changes/${id}`);
    return response.data;
  },
};
