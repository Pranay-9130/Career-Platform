import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Brain,
  FileText,
  FileCheck2,
  BookOpen,
  Briefcase,
  GraduationCap,
  FolderGit2,
  LayoutTemplate,
  Landmark,
  Store,
  Calculator,
  MapPin,
} from 'lucide-react';
import { jobService } from '@/services/jobService';
import { projectService } from '@/services/projectService';
import { placementPrepService } from '@/services/placementPrepService';
import Skeleton from '@/components/common/Skeleton';
import CompanyLogo from '@/components/common/CompanyLogo';

// Everything AspirePath has, reachable from the dashboard. On phones the
// tools are an app style icon grid and the lists scroll sideways.
const TOOLS = [
  { name: 'Career Discovery', path: '/career-discovery', icon: Compass },
  { name: 'Skill Intelligence', path: '/skill-intelligence', icon: Brain },
  { name: 'Resume Builder', path: '/resume-builder', icon: FileText },
  { name: 'ATS Check', path: '/ats-analyzer', icon: FileCheck2 },
  { name: 'Placement Prep', path: '/placement-preparation', icon: BookOpen },
  { name: 'Jobs', path: '/jobs', icon: Briefcase },
  { name: 'Internships', path: '/jobs?job_type=Internship', icon: GraduationCap },
  { name: 'Projects', path: '/projects', icon: FolderGit2 },
  { name: 'Templates', path: '/templates', icon: LayoutTemplate },
  { name: 'Campus', path: '/campus-placements', icon: Landmark },
  { name: 'Marketplace', path: '/marketplace', icon: Store },
  { name: 'College Kit', path: '/college-survival-kit', icon: Calculator },
];

const toList = (data, key) => [data, data?.items, data?.[key], data?.results].find(Array.isArray) ?? [];

function useList(load) {
  const [state, setState] = useState({ items: [], loading: true, failed: false });
  useEffect(() => {
    let live = true;
    load()
      .then((items) => live && setState({ items, loading: false, failed: false }))
      .catch(() => live && setState({ items: [], loading: false, failed: true }));
    return () => {
      live = false;
    };
    // load is a stable module level function
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}

const loadInternships = () =>
  jobService.getJobs({ job_type: 'Internship', limit: 8, include_facets: false }).then((d) => toList(d, 'jobs'));
const loadJobs = () =>
  jobService.getJobs({ limit: 8, include_facets: false }).then((d) => toList(d, 'jobs'));
const loadPrep = () => placementPrepService.getRoles().then((d) => toList(d, 'roles').slice(0, 8));
const loadProjects = () => projectService.getProjects({ limit: 8 }).then((d) => toList(d, 'projects'));

function Row({ id, title, link, state, empty, children }) {
  return (
    <section aria-labelledby={id}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-lg font-display font-bold text-slate-900">
          {title}
        </h2>
        <Link to={link.to} className="flex-none text-sm font-semibold text-brand-primary hover:underline underline-offset-2">
          {link.label}
        </Link>
      </div>
      {state.loading ? (
        <div className="mt-3 flex gap-3 overflow-hidden">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-64 flex-none rounded-card" />
          ))}
        </div>
      ) : state.items.length === 0 ? (
        <p className="mt-3 rounded-card border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          {state.failed ? 'Could not load right now. Pull down or tap Refresh to try again.' : empty}
        </p>
      ) : (
        <ul className="-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 [scrollbar-width:thin]">
          {children}
        </ul>
      )}
    </section>
  );
}

const cardClass =
  'flex h-full w-64 flex-col rounded-card border border-slate-200 bg-white p-4 transition-colors hover:border-brand-light focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary';

function JobTile({ job }) {
  const place = job.work_mode && job.work_mode !== 'On-site' ? job.work_mode : job.location;
  return (
    <li className="flex-none snap-start">
      <Link to={`/jobs/${job.id}`} className={cardClass}>
        <span className="flex items-center gap-3">
          <span className="flex h-10 w-10 flex-none items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
            <CompanyLogo src={job.company_logo_url} name={job.company_name} className="h-full w-full object-contain" loading="lazy" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-900">{job.title}</span>
            <span className="block truncate text-xs text-slate-500">{job.company_name}</span>
          </span>
        </span>
        <span className="mt-auto flex items-center gap-1 pt-3 text-xs text-slate-600">
          <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
          <span className="truncate">{place || 'India'}</span>
          {job.stipend_or_salary && <span className="ml-auto truncate font-medium text-slate-800">{job.stipend_or_salary}</span>}
        </span>
      </Link>
    </li>
  );
}

export function DashboardTools() {
  return (
    <section aria-labelledby="all-tools-heading">
        <h2 id="all-tools-heading" className="text-lg font-display font-bold text-slate-900">
          Everything in AspirePath
        </h2>
        <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-3">
          {TOOLS.map(({ name, path, icon: Icon }) => (
            <li key={name}>
              <Link
                to={path}
                className="flex h-full flex-col items-center gap-1.5 rounded-xl p-2 text-center text-[11px] font-medium leading-tight text-slate-700 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:text-xs"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-brand-primary">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
  );
}

export default function DashboardExplore() {
  const internships = useList(loadInternships);
  const jobs = useList(loadJobs);
  const prep = useList(loadPrep);
  const projects = useList(loadProjects);

  return (
    <div className="space-y-10">
      <Row
        id="internships-heading"
        title="Internships"
        link={{ to: '/jobs?job_type=Internship', label: 'See all' }}
        state={internships}
        empty="No internships open right now. New ones are added every week."
      >
        {internships.items.map((job) => (
          <JobTile key={job.id} job={job} />
        ))}
      </Row>

      <Row
        id="jobs-heading"
        title="Latest jobs"
        link={{ to: '/jobs', label: 'See all' }}
        state={jobs}
        empty="No jobs open right now. New ones are added every week."
      >
        {jobs.items.map((job) => (
          <JobTile key={job.id} job={job} />
        ))}
      </Row>

      <Row
        id="prep-heading"
        title="Placement prep courses"
        link={{ to: '/placement-preparation', label: 'See all' }}
        state={prep}
        empty="Prep guides are being added."
      >
        {prep.items.map((role) => (
          <li key={role.slug} className="flex-none snap-start">
            <Link to={`/placement-preparation/${role.slug}`} className={cardClass}>
              <BookOpen className="h-5 w-5 text-brand-primary" aria-hidden="true" />
              <span className="mt-2 block truncate text-sm font-semibold text-slate-900">{role.name}</span>
              <span className="mt-1 line-clamp-2 text-xs text-slate-500">
                {role.description || 'Topics, questions and PDF guides for this role.'}
              </span>
              <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-semibold text-brand-primary">
                Start preparing <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </Row>

      <Row
        id="projects-heading"
        title="New projects"
        link={{ to: '/projects', label: 'See all' }}
        state={projects}
        empty="No projects yet. Add yours to be the first."
      >
        {projects.items.map((project) => (
          <li key={project.id || project.slug} className="flex-none snap-start">
            <Link to={`/projects/${project.slug}`} className={cardClass}>
              <FolderGit2 className="h-5 w-5 text-brand-primary" aria-hidden="true" />
              <span className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900">{project.title}</span>
              <span className="mt-auto truncate pt-3 text-xs text-slate-500">
                {[project.domain, project.difficulty].filter(Boolean).join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </Row>
    </div>
  );
}
