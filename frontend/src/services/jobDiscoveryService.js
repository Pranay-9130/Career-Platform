import api from './api';
import { waitForApi } from './apiWarmup';

/** Admin job discovery: fetch from Jooble and Youth4work, review, publish. */
export const jobDiscoveryService = {
  async usage() {
    await waitForApi();
    return (await api.get('/admin/job-discovery/usage')).data;
  },
  async fetch(payload) {
    await waitForApi();
    return (await api.post('/admin/job-discovery/fetch', payload, { timeout: 45000 })).data;
  },
  async list(params) {
    await waitForApi();
    return (await api.get('/admin/job-discovery', { params })).data;
  },
  async edit(id, payload) {
    await waitForApi();
    return (await api.patch(`/admin/job-discovery/${id}`, payload)).data;
  },
  async decide(id, action, payload = {}) {
    await waitForApi();
    return (await api.post(`/admin/job-discovery/${id}/${action}`, payload, { timeout: 30000 })).data;
  },
};
