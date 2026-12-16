import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { Button, Modal, Textarea } from '@/components/common';
import api from '@/services/api';
import usePlatformSettings from '@/hooks/usePlatformSettings';
import { projectCategories } from '@/utils/platformSettings';

const PAGE_SIZE = 25;
const fieldClass = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700';
const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
};

export default function AdminProjectCatalogPage() {
  const PROJECT_CATEGORIES = projectCategories(usePlatformSettings());
  const [status, setStatus] = useState('Published');
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = { status, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
    if (featuredOnly) params.featured = true;
    if (query) params.search = query;
    try {
      const response = await api.get('/admin/project-catalog', { params });
      setData(response.data);
    } catch {
      setError('Could not load projects.');
    } finally {
      setLoading(false);
    }
  }, [status, featuredOnly, query, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const update = async (project, changes) => {
    setBusyId(project.id);
    setError('');
    try {
      const response = await api.patch(`/admin/project-catalog/${project.id}`, changes);
      setData((prev) => ({ ...prev, items: prev.items.map((p) => (p.id === project.id ? response.data : p)) }));
    } catch (err) {
      setError(errorText(err, 'Could not update the project.'));
    } finally {
      setBusyId(null);
    }
  };

  const confirmUnpublish = async () => {
    const project = pending;
    setPending(null);
    await update(project, { status: 'Unpublished', note });
    setNote('');
  };

  const lastPage = Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Live projects</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Feature projects on the showcase, change their category or take them down.</p>
        </div>
        <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
      </div>

      <div className="flex flex-col md:flex-row gap-2 md:items-center">
        <label htmlFor="catalog-search" className="sr-only">Search projects</label>
        <input id="catalog-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title" maxLength={100} className={`${fieldClass} flex-1`} />
        <label htmlFor="catalog-status" className="sr-only">Status</label>
        <select id="catalog-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className={fieldClass}>
          <option value="Published">Published</option>
          <option value="Unpublished">Unpublished</option>
          <option value="all">Both</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={featuredOnly} onChange={(e) => { setFeaturedOnly(e.target.checked); setPage(0); }} />
          Featured only
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {data.items.length === 0 ? (
        <p className="text-sm text-slate-500">{loading ? 'Loading projects...' : 'No projects match.'}</p>
      ) : (
        <ul className={`space-y-3 ${loading ? 'opacity-60' : ''}`}>
          {data.items.map((project) => {
            const busy = busyId === project.id;
            const live = project.status === 'Published';
            return (
              <li key={project.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <Link to={`/projects/${project.slug}`} className="text-sm font-semibold text-slate-900 hover:text-blue-700">
                    {project.title}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {project.owner_name || 'Unknown owner'} · {project.views_count} views · {project.stars_count} stars
                    {live ? '' : ' · Unpublished'}
                    {project.is_featured ? ' · Featured' : ''}
                  </p>
                </div>
                <label htmlFor={`category-${project.id}`} className="sr-only">Category for {project.title}</label>
                <select id={`category-${project.id}`} value={project.domain} disabled={busy}
                  onChange={(e) => update(project, { domain: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs max-w-[14rem]">
                  {PROJECT_CATEGORIES.includes(project.domain) ? null : <option value={project.domain}>{project.domain}</option>}
                  {PROJECT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <div className="flex gap-2">
                  {live ? (
                    <>
                      <Button size="sm" variant="outline" isLoading={busy}
                        onClick={() => update(project, { is_featured: !project.is_featured })}>
                        {project.is_featured ? 'Unfeature' : 'Feature'}
                      </Button>
                      <Button size="sm" variant="destructive" disabled={busy} onClick={() => setPending(project)}>Unpublish</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" isLoading={busy}
                      onClick={() => update(project, { status: 'Published' })}>Publish again</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-between text-sm text-slate-600">
        <span>{data.total} project{data.total === 1 ? '' : 's'}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>

      <Modal isOpen={Boolean(pending)} onClose={() => setPending(null)} title="Unpublish this project?"
        description={pending ? `${pending.title} will leave the showcase. The owner gets a notification.` : ''}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmUnpublish}>Unpublish</Button>
          </>
        )}>
        <Textarea label="Reason for the owner (optional)" name="unpublish-note" rows={3} maxLength={1000}
          value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
}
