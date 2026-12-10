import api from './api';

export const jobApplicantService = {
  /** { [jobId]: number of applications sent through AspirePath } */
  async counts() {
    const response = await api.get('/admin/jobs/applicant-counts');
    return response.data || {};
  },

  async list(jobId, params, signal) {
    const response = await api.get(`/admin/jobs/${jobId}/applicants`, { params, signal });
    return response.data;
  },

  async setStatus(applicationId, status) {
    const response = await api.patch(`/admin/job-applications/${applicationId}`, { status });
    return response.data;
  },

  async exportCsv(jobId, params = {}) {
    return api.get(`/admin/jobs/${jobId}/applicants/export`, { params, responseType: 'blob' });
  },

  async announcement(jobId, eligibleOnly, signal) {
    const response = await api.get(`/admin/jobs/${jobId}/announcement`, {
      params: { eligible_only: eligibleOnly }, signal,
    });
    return response.data;
  },

  async announce(jobId, { inApp, email, eligibleOnly }) {
    const response = await api.post(`/admin/jobs/${jobId}/announcement`, {
      in_app: inApp, email, eligible_only: eligibleOnly,
    });
    return response.data;
  },
};
