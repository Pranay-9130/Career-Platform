import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import Badge from '@/components/common/Badge';
import Skeleton from '@/components/common/Skeleton';
import api from '@/services/api';
import { activityRows, roleLabel } from '@/utils/adminUsers';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : 'Never');

const PROJECT_BADGES = {
  Published: 'approved',
  Submitted: 'underReview',
  'Changes Requested': 'changesRequested',
  Rejected: 'rejected',
  Unpublished: 'neutral',
  Draft: 'draft',
};

function ProfileLink({ href, label }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline">
      {label} <ExternalLink className="w-3 h-3" aria-hidden="true" />
    </a>
  );
}

/** Read-only view of one account: profile basics and activity counts, never content. */
export default function UserDetailModal({ userId, onClose }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async (signal) => {
    setError('');
    setDetail(null);
    try {
      const response = await api.get(`/admin/users/${userId}`, { signal });
      setDetail(response.data);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err?.response?.status === 404 ? 'This account no longer exists.' : 'Could not load this account.');
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [userId, load]);

  const profile = detail?.profile;
  const education = [profile?.degree, profile?.university].filter(Boolean).join(', ');

  return (
    <Modal
      isOpen={Boolean(userId)}
      onClose={onClose}
      size="lg"
      title={detail ? detail.full_name : 'Account'}
      description={detail ? detail.email : undefined}
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}
    >
      {error ? (
        <div className="space-y-3">
          <p className="text-sm text-red-600">{error}</p>
          <Button size="sm" variant="outline" onClick={() => load()}>Try again</Button>
        </div>
      ) : !detail ? (
        <div className="space-y-3" role="status" aria-label="Loading account">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="primary" size="sm">{roleLabel(detail.role)}</Badge>
            <Badge variant={detail.is_active ? 'approved' : 'rejected'} size="sm">
              {detail.is_active ? 'Active' : 'Disabled'}
            </Badge>
            {!detail.is_verified ? <Badge variant="underReview" size="sm">Email not verified</Badge> : null}
            <span className="text-slate-500">Joined {formatDate(detail.created_at)}</span>
            <span className="text-slate-500">Last active {formatDate(detail.last_seen_at)}</span>
          </div>

          <section aria-labelledby="user-profile-heading" className="space-y-2">
            <h4 id="user-profile-heading" className="text-sm font-semibold text-slate-900">Profile</h4>
            {profile ? (
              <div className="space-y-1.5 text-sm text-slate-700">
                {profile.headline ? <p>{profile.headline}</p> : null}
                <p>{education || 'No education added'}{profile.graduation_year ? ` (batch ${profile.graduation_year})` : ''}</p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {profile.username ? (
                    <Link to={`/u/${profile.username}`} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary hover:underline">
                      Public profile <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </Link>
                  ) : null}
                  <ProfileLink href={profile.github_url} label="GitHub" />
                  <ProfileLink href={profile.linkedin_url} label="LinkedIn" />
                  <ProfileLink href={profile.portfolio_url} label="Portfolio" />
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">This person has not filled in a profile yet.</p>
            )}
          </section>

          <section aria-labelledby="user-activity-heading" className="space-y-2">
            <h4 id="user-activity-heading" className="text-sm font-semibold text-slate-900">Activity</h4>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {activityRows(detail.activity).map((row) => (
                <div key={row.label} className="flex justify-between gap-3 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className="text-right font-medium text-slate-900">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="user-projects-heading" className="space-y-2">
            <h4 id="user-projects-heading" className="text-sm font-semibold text-slate-900">Recent projects</h4>
            {detail.recent_projects.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {detail.recent_projects.map((project) => (
                  <li key={project.slug} className="flex items-center justify-between gap-3 py-2">
                    {project.status === 'Published' ? (
                      <Link to={`/projects/${project.slug}`} target="_blank" rel="noopener noreferrer"
                        className="font-medium text-slate-900 hover:text-brand-primary truncate">{project.title}</Link>
                    ) : (
                      <span className="font-medium text-slate-900 truncate">{project.title}</span>
                    )}
                    <Badge variant={PROJECT_BADGES[project.status] || 'neutral'} size="sm">{project.status}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No projects yet.</p>
            )}
          </section>

          <section aria-labelledby="user-applications-heading" className="space-y-2">
            <h4 id="user-applications-heading" className="text-sm font-semibold text-slate-900">Recent job applications</h4>
            {detail.recent_applications.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {detail.recent_applications.map((application, index) => (
                  <li key={`${application.company_name}-${application.applied_date}-${index}`}
                    className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="font-medium text-slate-900">{application.position_title}</span>
                      <span className="text-slate-500"> at {application.company_name}</span>
                      {application.internal ? <span className="ml-2 text-xs text-brand-primary">Through AspirePath</span> : null}
                    </span>
                    <span className="shrink-0 text-xs text-slate-600">
                      {application.status}, {formatDate(application.applied_date)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No job applications yet.</p>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
