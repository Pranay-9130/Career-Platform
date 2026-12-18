import React, { useState, useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Briefcase, FolderGit2, CalendarCheck2, GraduationCap, ShieldCheck, IndianRupee, Percent, Smartphone } from 'lucide-react';
import { Skeleton, LinkButton, EmptyState, AppLink } from '@/components/common';
import { ProjectCard, JobCard } from '@/components/cards';
import { Section, JourneyStrip, TOOL_ICONS } from '@/components/layout';
import { useAuth } from '@/context/AuthContext';
import useInstallApp from '@/hooks/useInstallApp';
import SEO from '@/components/common/SEO';
import { getWebsiteSchema, getOrganizationSchema } from '@/utils/seoSchemas';
import { getDashboardPath } from '@/utils/navigation';
import { projectService } from '@/services/projectService';
import { jobService } from '@/services/jobService';
import { TOOLS, COLLEGE_TOOLS } from '@/constants/journey';

const COLLEGE_CALCULATORS = [
  { name: 'Attendance', path: '/college-survival-kit/attendance', icon: CalendarCheck2 },
  { name: 'CGPA / SGPA', path: '/college-survival-kit/cgpa', icon: GraduationCap },
  { name: 'Placement eligibility', path: '/college-survival-kit/placement-eligibility', icon: ShieldCheck },
  { name: 'Salary in hand', path: '/college-survival-kit/salary', icon: IndianRupee },
  { name: 'Marks and percentage', path: '/college-survival-kit/marks', icon: Percent },
];

function CardGridSkeleton({ label, tall = false }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5" aria-label={label} aria-busy="true">
      {[1, 2, 3].map((i) => (
        <div key={i} className="bg-white rounded-card border border-slate-200 p-5 space-y-3">
          {tall ? <Skeleton className="h-40 w-full rounded-xl" /> : <Skeleton className="h-10 w-10 rounded-xl" />}
          <Skeleton className="h-4 w-3/4 rounded-md" />
          <Skeleton className="h-3.5 w-full rounded-md" />
          <Skeleton className="h-3.5 w-2/3 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { isAuthenticated, user } = useAuth();
  const { installed } = useInstallApp();

  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState(null);

  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState(null);

  // Same requests as before the redesign: latest 3 projects and latest 3 jobs.
  useEffect(() => {
    let isMounted = true;

    async function loadSection(request, key, setItems, setError, setLoading, errorMessage) {
      try {
        const data = await request();
        if (!isMounted) return;
        const items = [data, data?.items, data?.[key]].find(Array.isArray) ?? [];
        setItems(items.slice(0, 3));
      } catch (error) {
        if (!isMounted) return;
        console.warn(errorMessage, error);
        setError(errorMessage);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    void loadSection(() => projectService.getProjects({ limit: 3 }), 'projects', setProjects, setProjectsError,
      setProjectsLoading, 'Projects could not load right now.');
    void loadSection(() => jobService.getJobs({ limit: 3, include_facets: false }), 'jobs', setJobs, setJobsError,
      setJobsLoading, 'Jobs could not load right now.');

    return () => {
      isMounted = false;
    };
  }, []);

  const startPath = isAuthenticated ? getDashboardPath(user) : '/register';
  const startLabel = isAuthenticated ? 'Go to dashboard' : 'Get started free';

  // Signed-in people skip the marketing page and open on their dashboard.
  if (isAuthenticated) return <Navigate to={startPath} replace />;

  return (
    <div className="pb-20">
      <SEO
        page="/"
        schema={[getWebsiteSchema(), getOrganizationSchema()]}
      />

      {/* 1. Hero */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 pb-14 text-center">
        <h1 className="text-4xl sm:text-6xl font-display font-extrabold text-slate-900 tracking-tight leading-[1.1]">
          Build your skills.{' '}
          <span className="text-gradient-brand inline-block pb-1">Prepare for placements.</span>
        </h1>
        <p className="mt-5 text-base sm:text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Find your career path, check your skills, improve your resume and apply for jobs. Free for students.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <LinkButton to={startPath} size="lg" variant="gradient" rightIcon={ArrowRight} className="w-full sm:w-auto font-semibold">
            {startLabel}
          </LinkButton>
          {!installed && (
            <AppLink className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-button text-base font-semibold text-brand-primary border border-brand-primary bg-white hover:bg-brand-veryLight focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
              Get the app
            </AppLink>
          )}
        </div>
        <p className="mt-5 text-sm text-slate-500">
          <a href="#how-it-works" className="font-semibold text-slate-600 hover:text-brand-primary hover:underline underline-offset-2">
            See how it works
          </a>
          {!installed && (
            <>
              <span className="mx-2 text-slate-300" aria-hidden="true">|</span>
              <Link to="/download-app#install-steps" className="font-semibold text-slate-600 hover:text-brand-primary hover:underline underline-offset-2">
                How to install the app
              </Link>
            </>
          )}
        </p>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16 sm:space-y-20">
        {/* 2. How it works */}
        <Section id="how-it-works" title="How AspirePath works" subtitle="Five steps from college to your first job.">
          <JourneyStrip isAuthenticated={isAuthenticated} />
        </Section>

        {/* 3. Tools */}
        <Section id="tools" title="All tools" subtitle="Each tool does one job. Start with any of them.">
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TOOLS.map((tool) => {
              const Icon = TOOL_ICONS[tool.id];
              const href = isAuthenticated ? tool.route : tool.infoRoute;
              return (
                <li key={tool.id}>
                  <Link
                    to={href}
                    className="group flex h-full flex-col p-5 bg-white rounded-card border border-slate-200 hover:border-brand-light focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    {Icon ? <Icon className="w-6 h-6 text-brand-primary" aria-hidden="true" /> : null}
                    <span className="mt-3 text-base font-semibold text-slate-900">{tool.name}</span>
                    <span className="mt-1 text-sm text-slate-600 flex-1">{tool.description}</span>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary">
                      {tool.cta}
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>

        {/* 4. College Survival Kit */}
        <Section id="college-tools">
          <div className="p-6 sm:p-8 bg-white rounded-card border border-brand-border">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900">College Survival Kit</h2>
                <p className="mt-1 text-sm text-slate-600">Your college life, simplified. {COLLEGE_TOOLS.description}</p>
              </div>
              <LinkButton to="/college-survival-kit" variant="outline" rightIcon={ArrowRight} className="shrink-0">
                Explore College Survival Kit
              </LinkButton>
            </div>
            <ul className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3">
              {COLLEGE_CALCULATORS.map((calc) => (
                <li key={calc.path}>
                  <Link
                    to={calc.path}
                    className="flex items-center gap-2 p-3 h-full rounded-xl bg-brand-bg border border-slate-200 text-sm font-medium text-slate-800 hover:border-brand-light hover:text-brand-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <calc.icon className="w-4 h-4 text-brand-primary shrink-0" aria-hidden="true" />
                    {calc.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* 5. Latest jobs */}
        <Section id="latest-jobs" title="Latest jobs and internships" subtitle="For freshers and students, with clear eligibility." link={{ to: '/jobs', label: 'See all jobs' }}>
          {jobsLoading ? (
            <CardGridSkeleton label="Loading jobs" />
          ) : jobsError ? (
            <EmptyState icon={Briefcase} text={jobsError} action={{ to: '/jobs', label: 'Open jobs page' }} />
          ) : jobs.length === 0 ? (
            <EmptyState icon={Briefcase} title="No open jobs right now" text="New jobs are added often. Check back soon." action={{ to: '/jobs', label: 'Open jobs page' }} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {jobs.map((job) => (
                <JobCard key={job.id} {...job} />
              ))}
            </div>
          )}
        </Section>

        {/* 6. Latest projects */}
        <Section id="latest-projects" title="Student projects" subtitle="Real projects built and shared by students." link={{ to: '/projects', label: 'See all projects' }}>
          {projectsLoading ? (
            <CardGridSkeleton label="Loading projects" tall />
          ) : projectsError ? (
            <EmptyState icon={FolderGit2} text={projectsError} action={{ to: '/projects', label: 'Open projects page' }} />
          ) : projects.length === 0 ? (
            <EmptyState
              icon={FolderGit2}
              title="No projects yet"
              text="Be the first to share a project."
              action={{ to: isAuthenticated ? '/projects/submit' : '/login', label: 'Add a project' }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {projects.map((project) => (
                <ProjectCard key={project.id} {...project} />
              ))}
            </div>
          )}
        </Section>

        {/* 7. Closing call to action */}
        <section className="rounded-card bg-brand-primary px-6 py-12 sm:px-12 sm:py-14 text-center text-white">
          <h2 className="text-2xl sm:text-4xl font-display font-bold tracking-tight">Not sure where to start?</h2>
          <p className="mt-3 text-base sm:text-lg text-blue-50 max-w-xl mx-auto">
            Take the Career Discovery quiz. Answer a few questions and get a roadmap made for you.
          </p>
          <div className="mt-7">
            <LinkButton to="/career-discovery" size="lg" variant="white" rightIcon={ArrowRight} className="font-semibold">
              Take the career quiz
            </LinkButton>
          </div>
        </section>
      </div>
    </div>
  );
}
