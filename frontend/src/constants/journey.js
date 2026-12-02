/**
 * Single source of truth for the student journey and the tool list.
 * Home, About, Dashboard, the student sidebar and every tool page read from here,
 * so students always see the same steps with the same names.
 *
 * Keep this file free of React imports so it can be unit tested with node --test.
 * Icons are mapped by `id` inside the components that render them.
 */

export const JOURNEY_STEPS = [
  {
    id: 'discover',
    number: 1,
    stage: 'Discover',
    title: 'Find your career path',
    description: 'Answer a few questions and get a roadmap made for you.',
    route: '/career-discovery',
    infoRoute: '/career-discovery',
    cta: 'Take the career quiz',
  },
  {
    id: 'learn',
    number: 2,
    stage: 'Learn',
    title: 'Check your skills',
    description: 'Pick a job role and see which skills you still need.',
    route: '/skill-intelligence',
    infoRoute: '/features/skill-intelligence',
    cta: 'Check my skills',
  },
  {
    id: 'build',
    number: 3,
    stage: 'Build',
    title: 'Show your projects',
    description: 'Add your projects so recruiters can see what you built.',
    route: '/projects/submit',
    infoRoute: '/projects',
    cta: 'Add a project',
  },
  {
    id: 'prepare',
    number: 4,
    stage: 'Prepare',
    title: 'Get your resume and interviews ready',
    description: 'Check your resume score and practise common interview questions.',
    route: '/ats-analyzer',
    infoRoute: '/features/ats-analyzer',
    cta: 'Check my resume',
  },
  {
    id: 'apply',
    number: 5,
    stage: 'Apply',
    title: 'Apply for jobs',
    description: 'Find internships and fresher jobs, then track every application.',
    route: '/jobs',
    infoRoute: '/jobs',
    cta: 'Find jobs',
  },
];

/** Every tool, in the order students meet them. `step` links a tool to a journey step. */
export const TOOLS = [
  {
    id: 'career-quiz',
    step: 'discover',
    name: 'Career Discovery',
    description: 'Answer a few questions and get a personal roadmap.',
    route: '/career-discovery',
    infoRoute: '/career-discovery',
    cta: 'Take the quiz',
  },
  {
    id: 'skill-check',
    step: 'learn',
    name: 'Skill Intelligence',
    description: 'Pick a job role and see which skills you still need.',
    route: '/skill-intelligence',
    infoRoute: '/features/skill-intelligence',
    cta: 'Check my skills',
  },
  {
    id: 'projects',
    step: 'build',
    name: 'Projects',
    description: 'Show your projects or explore what other students built.',
    route: '/projects',
    infoRoute: '/projects',
    cta: 'Browse projects',
  },
  {
    id: 'ats-check',
    step: 'prepare',
    name: 'ATS Resume Analyzer',
    description: 'Upload your resume and get clear tips to improve it.',
    route: '/ats-analyzer',
    infoRoute: '/features/ats-analyzer',
    cta: 'Check my resume',
  },
  {
    id: 'placement-prep',
    step: 'prepare',
    name: 'Placement Preparation',
    description: 'Practise common interview questions for your role.',
    route: '/placement-preparation',
    infoRoute: '/features/placement-preparation',
    cta: 'Start practising',
  },
  {
    id: 'templates',
    step: 'prepare',
    name: 'Resume Templates',
    description: 'Download a clean resume format and fill it in.',
    route: '/templates',
    infoRoute: '/templates',
    cta: 'See templates',
  },
  {
    id: 'jobs',
    step: 'apply',
    name: 'Jobs',
    description: 'Internships and fresher jobs with clear eligibility.',
    route: '/jobs',
    infoRoute: '/jobs',
    cta: 'Find jobs',
  },
];

/** Utility that sits outside the journey. */
export const COLLEGE_TOOLS = {
  id: 'college-tools',
  name: 'College Survival Kit',
  description: 'Attendance, CGPA, placement eligibility, marks and salary calculators.',
  route: '/college-survival-kit',
  infoRoute: '/features/college-survival-kit',
  cta: 'Open the kit',
};

export function getStep(id) {
  return JOURNEY_STEPS.find((step) => step.id === id) || null;
}

/**
 * Works out which journey steps are done from data the dashboard already loads.
 * Every flag is optional; unknown means not done.
 */
export function getCompletedSteps({
  discoveryCompleted = false,
  skillCheckDone = false,
  projectCount = 0,
  atsScanned = false,
  applicationCount = 0,
} = {}) {
  return {
    discover: Boolean(discoveryCompleted),
    learn: Boolean(skillCheckDone),
    build: Number(projectCount) > 0,
    prepare: Boolean(atsScanned),
    apply: Number(applicationCount) > 0,
  };
}

/** The first step that is not done yet. When everything is done, keep pointing at jobs. */
export function getNextStep(completed = {}) {
  return JOURNEY_STEPS.find((step) => !completed[step.id]) || getStep('apply');
}

/** Link to use for a step: the app route when signed in, the explainer when signed out. */
export function getStepLink(step, isAuthenticated) {
  if (!step) return '/';
  return isAuthenticated ? step.route : step.infoRoute;
}
