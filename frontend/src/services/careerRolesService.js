import api from './api';

// Titles can hold characters such as # or +, so they are always encoded in the path.
const rolePath = (title) => `/admin/career-roles/${encodeURIComponent(title)}`;

/** Every call returns the whole catalog: { revision, roles, options }. */
export const careerRolesService = {
  async list(signal) {
    const response = await api.get('/admin/career-roles', { signal });
    return response.data;
  },

  async create(payload) {
    const response = await api.post('/admin/career-roles', payload);
    return response.data;
  },

  async update(title, payload) {
    const response = await api.put(rolePath(title), payload);
    return response.data;
  },

  async setHidden(title, hidden, revision) {
    const response = await api.post(`${rolePath(title)}/visibility`, { hidden, revision });
    return response.data;
  },

  async reset(title, revision) {
    const response = await api.post(`${rolePath(title)}/reset`, { revision });
    return response.data;
  },

  async remove(title, revision) {
    const response = await api.delete(rolePath(title), { params: { revision } });
    return response.data;
  },
};
