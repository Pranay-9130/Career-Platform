import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import UserDetailModal from '@/components/admin/UserDetailModal';
import api from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import {
  USER_ROLES,
  exportFileName,
  pageCount,
  pageSummary,
  roleLabel,
  userQueryParams,
} from '@/utils/adminUsers';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : 'Never');
const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
};
const fieldClass = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700';

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [viewingId, setViewingId] = useState(null);
  const [filters, setFilters] = useState({ search: '', role: '', status: 'all' });
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/users', { params: userQueryParams(filters, page) });
      setData(response.data);
    } catch {
      setError('Could not load users.');
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Wait for typing to pause before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => (prev.search === searchInput ? prev : { ...prev, search: searchInput }));
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const setFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  };

  const update = async (account, changes) => {
    setBusyId(account.id);
    setError('');
    try {
      const response = await api.patch(`/admin/users/${account.id}`, changes);
      setData((prev) => ({ ...prev, items: prev.items.map((u) => (u.id === account.id ? response.data : u)) }));
    } catch (err) {
      setError(errorText(err, 'Could not update the account.'));
    } finally {
      setBusyId(null);
    }
  };

  const toggleActive = async (account) => {
    if (account.is_active) {
      const ok = await confirm({
        title: 'Disable this account?',
        message: `${account.email} is signed out everywhere and cannot sign in until you enable the account again.`,
        confirmLabel: 'Disable',
      });
      if (!ok) return;
    }
    await update(account, { is_active: !account.is_active });
  };

  const changeRole = async (account, role) => {
    if (role === account.role) return;
    const ok = await confirm({
      title: `Make this account ${roleLabel(role)}?`,
      message: role === 'ADMIN'
        ? `${account.email} gets full access to the admin portal, including every student's account.`
        : `${account.email} changes from ${roleLabel(account.role)} to ${roleLabel(role)}.`,
      confirmLabel: 'Change role',
      tone: role === 'ADMIN' ? 'danger' : 'primary',
    });
    if (!ok) return;
    await update(account, { role });
  };

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      const { limit, offset, ...params } = userQueryParams(filters, 0);
      const response = await api.get('/admin/users/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(response.headers?.['content-disposition']);
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not export users.');
    } finally {
      setExporting(false);
    }
  };

  const pages = pageCount(data.total);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">User accounts</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Click a name to see the profile and activity. Disable an account to sign it out everywhere and block sign-in.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
          <Button variant="outline" size="sm" leftIcon={Download} isLoading={exporting} onClick={exportCsv}>Export CSV</Button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-2">
        <label htmlFor="user-search" className="sr-only">Search users</label>
        <input id="user-search" type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search name or email" maxLength={100} className={`${fieldClass} flex-1`} />
        <label htmlFor="user-role" className="sr-only">Role</label>
        <select id="user-role" value={filters.role} onChange={(e) => setFilter('role', e.target.value)} className={fieldClass}>
          <option value="">All roles</option>
          {USER_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
        </select>
        <label htmlFor="user-status" className="sr-only">Status</label>
        <select id="user-status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className={fieldClass}>
          <option value="all">Any status</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">User</th>
              <th scope="col" className="px-4 py-3">Role</th>
              <th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">Joined</th>
              <th scope="col" className="px-4 py-3">Last seen</th>
              <th scope="col" className="px-4 py-3 text-right">Projects</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-slate-100 ${loading ? 'opacity-60' : ''}`}>
            {data.items.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">{loading ? 'Loading users...' : 'No users match.'}</td></tr>
            ) : data.items.map((account) => {
              const isMe = me?.id === account.id;
              const busy = busyId === account.id;
              return (
                <tr key={account.id}>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => setViewingId(account.id)} aria-haspopup="dialog"
                      className="text-left font-medium text-slate-900 hover:text-brand-primary hover:underline focus:outline-none focus:ring-2 focus:ring-brand-primary rounded">
                      {account.full_name}{isMe ? ' (you)' : ''}
                    </button>
                    <p className="text-xs text-slate-500">{account.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <label htmlFor={`role-${account.id}`} className="sr-only">Role for {account.email}</label>
                    <select id={`role-${account.id}`} value={account.role} disabled={busy || isMe}
                      onChange={(e) => changeRole(account, e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                      {USER_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={account.is_active ? 'text-emerald-700' : 'text-red-600'}>
                      {account.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(account.created_at)}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(account.last_seen_at)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{account.projects_count}</td>
                  <td className="px-4 py-3 text-right">
                    {isMe ? null : (
                      <Button size="sm" variant={account.is_active ? 'destructive' : 'outline'} isLoading={busy}
                        onClick={() => toggleActive(account)}>
                        {account.is_active ? 'Disable' : 'Enable'}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-600">
        <span>{pageSummary(page, data.items.length, data.total)}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>

      <UserDetailModal userId={viewingId} onClose={() => setViewingId(null)} />
      {confirmDialog}
    </div>
  );
}
