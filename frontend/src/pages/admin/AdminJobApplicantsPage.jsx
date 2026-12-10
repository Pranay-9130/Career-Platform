import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import Badge from '@/components/common/Badge';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import JobAnnouncementCard from '@/components/admin/JobAnnouncementCard';
import { jobApplicantService } from '@/services/jobApplicantService';
import {
  APPLICANT_PAGE_SIZE,
  APPLICANT_STATUSES,
  applicantQueryParams,
  applicantStatusTone,
  statusChangeQuestion,
} from '@/utils/jobApplicants';
import { exportFileName } from '@/utils/adminUsers';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : '');
const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
};

export default function AdminJobApplicantsPage() {
  const { jobId } = useParams();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [filters, setFilters] = useState({ status: 'all', search: '' });
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      setData(await jobApplicantService.list(jobId, applicantQueryParams(filters, page), signal));
    } catch (err) {
      if (signal?.aborted) return;
      setError(err?.response?.status === 404 ? 'This job no longer exists.' : errorText(err, 'Could not load applicants.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [jobId, filters, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => (prev.search === searchInput ? prev : { ...prev, search: searchInput }));
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const setStatusFilter = (status) => {
    setFilters((prev) => ({ ...prev, status }));
    setPage(0);
  };

  const changeStatus = async (applicant, status) => {
    if (status === applicant.status) return;
    if (!(await confirm(statusChangeQuestion(applicant, status)))) return;
    setBusyId(applicant.id);
    setError('');
    try {
      await jobApplicantService.setStatus(applicant.id, status);
      await load();
    } catch (err) {
      setError(errorText(err, 'Could not change the status.'));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      // The export follows the status tab; search only narrows the table on screen.
      const response = await jobApplicantService.exportCsv(jobId, filters.status === 'all' ? {} : { status: filters.status });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(response.headers?.['content-disposition'], 'applicants.csv');
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not export applicants.');
    } finally {
      setExporting(false);
    }
  };

  const job = data?.job;
  const counts = data?.status_counts || {};
  const allCount = APPLICANT_STATUSES.reduce((sum, s) => sum + (counts[s] || 0), 0);
  const total = data?.total || 0;
  const lastPage = Math.max(0, Math.ceil(total / APPLICANT_PAGE_SIZE) - 1);
  const tabs = [{ value: 'all', label: 'All', count: allCount }, ...APPLICANT_STATUSES.map((s) => ({ value: s, label: s, count: counts[s] || 0 }))];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div>
        <Link to="/admin/jobs" className="inline-flex items-center gap-1 text-sm font-medium text-brand-primary hover:underline">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> All jobs
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {job ? `${job.title} at ${job.company_name}` : 'Applicants'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Students who applied through AspirePath. Changing a status sends them a notification.
          </p>
          {job ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <Badge variant={job.is_active ? 'approved' : 'neutral'} size="sm">{job.is_active ? 'Published' : 'Unpublished'}</Badge>
              {job.deadline ? <span>Apply by {formatDate(job.deadline)}</span> : null}
              {job.eligible_batches?.length ? <span>Batches: {job.eligible_batches.join(', ')}</span> : null}
            </div>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={() => load()}>Refresh</Button>
          <Button variant="outline" size="sm" leftIcon={Download} isLoading={exporting} disabled={!allCount} onClick={exportCsv}>
            Export CSV
          </Button>
        </div>
      </div>

      <JobAnnouncementCard jobId={jobId} />

      {job && job.application_method !== 'INTERNAL' ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Students apply for this job on another site, so only applications sent through AspirePath show here.
        </p>
      ) : null}

      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button key={tab.value} type="button" aria-pressed={filters.status === tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                filters.status === tab.value
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-primary'
              }`}>
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
        <div className="md:ml-auto">
          <label htmlFor="applicant-search" className="sr-only">Search applicants</label>
          <input id="applicant-search" type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name or email" maxLength={100}
            className="w-full md:w-64 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700" />
        </div>
      </div>

      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3">Student</th>
              <th scope="col" className="px-4 py-3">University</th>
              <th scope="col" className="px-4 py-3">Batch</th>
              <th scope="col" className="px-4 py-3">Applied on</th>
              <th scope="col" className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
            {!data?.items?.length ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  {loading ? 'Loading applicants...' : filters.search || filters.status !== 'all'
                    ? 'No applicants match.' : 'No one has applied through AspirePath yet.'}
                </td>
              </tr>
            ) : data.items.map((applicant) => (
              <tr key={applicant.id}>
                <td className="px-4 py-3">
                  {applicant.username ? (
                    <Link to={`/u/${applicant.username}`} target="_blank" rel="noopener noreferrer"
                      className="font-medium text-slate-900 hover:text-brand-primary hover:underline">{applicant.full_name}</Link>
                  ) : (
                    <span className="font-medium text-slate-900">{applicant.full_name}</span>
                  )}
                  <p className="text-xs text-slate-500">{applicant.email}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">{applicant.university || ''}</td>
                <td className="px-4 py-3 text-slate-600">{applicant.graduation_year || ''}</td>
                <td className="px-4 py-3 text-slate-600">{formatDate(applicant.applied_date)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={applicantStatusTone(applicant.status)} size="sm">{applicant.status}</Badge>
                    <label htmlFor={`status-${applicant.id}`} className="sr-only">Change status for {applicant.full_name}</label>
                    <select id={`status-${applicant.id}`} value={applicant.status} disabled={busyId === applicant.id}
                      onChange={(e) => changeStatus(applicant, e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                      {APPLICANT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > APPLICANT_PAGE_SIZE ? (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>Page {page + 1} of {lastPage + 1}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      ) : null}

      {confirmDialog}
    </div>
  );
}
