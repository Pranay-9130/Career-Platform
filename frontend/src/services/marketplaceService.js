import api from './api';

// Project marketplace: browse, list, claim, download, and admin review.
export const marketplaceService = {
  async getSettings() {
    const response = await api.get('/marketplace/settings');
    return response.data;
  },

  async browse({ category, listingType, q, limit = 24, offset = 0 } = {}) {
    const params = { limit, offset };
    if (category) params.category = category;
    if (listingType) params.listing_type = listingType;
    if (q && q.trim()) params.q = q.trim();
    const response = await api.get('/marketplace', { params });
    return response.data;
  },

  async getListing(projectId) {
    const response = await api.get(`/marketplace/${projectId}`);
    return response.data;
  },

  async getLibrary() {
    const response = await api.get('/marketplace/library');
    return response.data;
  },

  async getMyListings() {
    const response = await api.get('/marketplace/listings/my');
    return response.data;
  },

  async saveListing(projectId, payload) {
    const response = await api.put(`/marketplace/listings/${projectId}`, payload);
    return response.data;
  },

  async delist(projectId) {
    const response = await api.delete(`/marketplace/listings/${projectId}`);
    return response.data;
  },

  async claim(projectId) {
    const response = await api.post(`/marketplace/${projectId}/claim`);
    return response.data;
  },

  async buy(projectId) {
    const response = await api.post(`/marketplace/${projectId}/buy`);
    return response.data;
  },

  async getDownloadLink(projectId) {
    const response = await api.post(`/marketplace/${projectId}/download-link`);
    return response.data;
  },

  async getReviewQueue(status = 'in_review') {
    const response = await api.get('/admin/marketplace/queue', { params: { status } });
    return response.data;
  },

  async review(listingId, action, note) {
    const response = await api.post(`/admin/marketplace/${listingId}/review`, { action, note: note || null });
    return response.data;
  },

  async getAdminSettings() {
    const response = await api.get('/admin/marketplace/settings');
    return response.data;
  },

  async updateAdminSettings(changes) {
    const response = await api.put('/admin/marketplace/settings', changes);
    return response.data;
  },
};

export default marketplaceService;
