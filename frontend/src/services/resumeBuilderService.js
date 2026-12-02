import api from './api';

const BASE = '/resume-builder';

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export function filenameFromDisposition(disposition, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(disposition || '');
  return match && match[1] ? match[1] : fallback;
}

/** Short message for an API error, safe to show to a student. */
export function apiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) return 'Some fields are too long or invalid. Please check and try again.';
  if (err?.code === 'ECONNABORTED' || !err?.response) return 'Could not reach the server. Check your connection.';
  return fallback;
}

export const resumeBuilderService = {
  async list() {
    const { data } = await api.get(`${BASE}/resumes`);
    return data;
  },

  async get(id) {
    const { data } = await api.get(`${BASE}/resumes/${id}`);
    return data;
  },

  async create(payload = {}) {
    const { data } = await api.post(`${BASE}/resumes`, payload);
    return data;
  },

  async update(id, payload) {
    const { data } = await api.put(`${BASE}/resumes/${id}`, payload);
    return data;
  },

  async remove(id) {
    await api.delete(`${BASE}/resumes/${id}`);
  },

  async duplicate(id) {
    const { data } = await api.post(`${BASE}/resumes/${id}/duplicate`);
    return data;
  },

  async importData() {
    const { data } = await api.get(`${BASE}/import`);
    return data;
  },

  /** Downloads the resume as PDF or Word through the browser. */
  async download(id, format = 'pdf') {
    const response = await api.get(`${BASE}/resumes/${id}/export`, {
      params: { format },
      responseType: 'blob',
      timeout: 60000,
    });
    const filename = filenameFromDisposition(response.headers?.['content-disposition'], `Resume.${format}`);
    const blob = new Blob([response.data], { type: MIME[format] || 'application/octet-stream' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    return filename;
  },
};
