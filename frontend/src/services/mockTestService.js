import api from './api';

export const mockTestService = {
  async list(params = {}) {
    return (await api.get('/campus/mock-tests', { params })).data;
  },
  async create(body) {
    return (await api.post('/campus/mock-tests', body)).data;
  },
  async publish(id) {
    return (await api.post(`/campus/mock-tests/${id}/publish`)).data;
  },
  async participants(id, params = {}) {
    return (await api.get(`/campus/mock-tests/${id}/participants`, { params })).data;
  },
  async reviewParticipant(id, userId, body) {
    return (await api.put(`/campus/mock-tests/${id}/participants/${userId}/review`, body)).data;
  },
  async publishAll(id) {
    return (await api.post(`/campus/mock-tests/${id}/publish-all`)).data;
  },
  async importResults(id, body) {
    return (await api.post(`/campus/mock-tests/${id}/results/import`, body)).data;
  },
  async exportResults(id) {
    const res = await api.get(`/campus/mock-tests/${id}/export`, { responseType: 'blob' });
    return res.data;
  },
  async myTests(driveId = null) {
    return (await api.get('/campus/my/mock-tests', { params: driveId ? { drive_id: driveId } : {} })).data;
  },
  async accept(id) {
    return (await api.post(`/campus/my/mock-tests/${id}/accept`)).data;
  },
};
