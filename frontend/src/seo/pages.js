// One source of truth for the search metadata of every public page.
// Used at runtime by the pages (through <SEO>) and at build time by
// scripts/prerender-seo.mjs, which writes a static HTML shell per page and
// the page sitemap. Keep titles under 60 characters including the
// " | AspirePath" suffix and descriptions between 110 and 160 characters.

export const SITE_URL = 'https://aspirespath.com';
export const SITE_NAME = 'AspirePath';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-preview.png`;
export const DEFAULT_OG_IMAGE_ALT = 'AspirePath: free career tools, student projects and jobs for students';

export const PAGE_SEO = {
  '/': {
    title: 'AspirePath | Free Career Tools for College Students',
    description:
      'Free career tools for students: ATS resume check, resume templates, skill gap analysis, interview prep, student projects and fresher jobs in one place.',
    heading: 'From your first project to your first job',
    priority: '1.0',
    changefreq: 'daily',
  },
  '/projects': {
    title: 'Student Projects with Source Code',
    description:
      'Browse student-built projects with source code. Filter by tech stack, domain and difficulty to find ideas for your final year project or portfolio.',
    heading: 'Student projects with source code',
    priority: '0.9',
    changefreq: 'daily',
  },
  '/jobs': {
    title: 'Fresher Jobs and Internships for Students',
    description:
      'Find fresher jobs and tech internships for students. Search entry-level developer roles by skill, location and work mode, and track your applications.',
    heading: 'Fresher jobs and internships',
    priority: '0.9',
    changefreq: 'daily',
  },
  '/templates': {
    title: 'Free ATS-Friendly Resume Templates',
    description:
      'Pick a free ATS-friendly resume template made for students and freshers, fill it in online and download a clean PDF that recruiters can read.',
    heading: 'ATS-friendly resume templates',
    priority: '0.8',
    changefreq: 'weekly',
  },
  '/features/ats-analyzer': {
    title: 'Free ATS Resume Checker for Students',
    description:
      'Upload your resume and get an ATS score, missing keywords and clear tips to improve it against a real job description. Free for students.',
    heading: 'ATS resume checker',
    priority: '0.8',
    changefreq: 'monthly',
  },
  '/features/skill-intelligence': {
    title: 'Skill Gap Analysis for Your Dream Job',
    description:
      'Pick a job role and see which skills you already have, which ones you are missing, and a step by step plan of what to learn next.',
    heading: 'Skill gap analysis',
    priority: '0.7',
    changefreq: 'monthly',
  },
  '/features/placement-preparation': {
    title: 'Placement Preparation and Interview Questions',
    description:
      'Practise common technical interview questions by role and topic, and download free PDF guides to prepare for campus placements offline.',
    heading: 'Placement preparation',
    priority: '0.7',
    changefreq: 'monthly',
  },
  '/features/college-survival-kit': {
    title: 'College Survival Kit: Student Calculators',
    description:
      'Free calculators for college students: attendance, CGPA and SGPA, placement eligibility, CTC to in-hand salary, and marks to percentage.',
    heading: 'College survival kit',
    priority: '0.6',
    changefreq: 'monthly',
  },
  '/college-survival-kit': {
    title: 'Free Calculators for College Students',
    description:
      'Attendance, CGPA and SGPA, placement eligibility, in-hand salary and marks percentage calculators for college students. Free, no sign up needed.',
    heading: 'College survival kit calculators',
    priority: '0.6',
    changefreq: 'monthly',
  },
  '/college-survival-kit/attendance': {
    title: 'Attendance Calculator: 75% Safe Leaves',
    description:
      'Work out how many classes you can skip and still stay above 75% or 85% attendance, or how many you must attend to get back above it.',
    heading: 'Attendance calculator',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/college-survival-kit/cgpa': {
    title: 'CGPA and SGPA Calculator with Credits',
    description:
      'Calculate your semester SGPA with course credits, find your overall CGPA, and see the grades you need to reach a target CGPA.',
    heading: 'CGPA and SGPA calculator',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/college-survival-kit/placement-eligibility': {
    title: 'Placement Eligibility Checker',
    description:
      'Check whether your academic scores meet the usual campus placement criteria of product companies, fintech firms and mass recruiters. Free and instant.',
    heading: 'Placement eligibility checker',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/college-survival-kit/salary': {
    title: 'CTC to In-Hand Salary Calculator (India)',
    description:
      'Turn a campus placement CTC offer into your real monthly in-hand salary, with PF and tax deductions broken down line by line. Free, no sign up.',
    heading: 'CTC to in-hand salary calculator',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/college-survival-kit/marks': {
    title: 'Marks to Percentage Calculator',
    description:
      'Convert marks to percentage, combine several subjects into an aggregate, and find the end semester score you need to pass or reach a target.',
    heading: 'Marks to percentage calculator',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/submission-guidelines': {
    title: 'Project Submission Guidelines',
    description:
      'What a student project needs before it is published on AspirePath: a clean source archive, a setup README, no secrets and original work.',
    heading: 'Project submission guidelines',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/download-app': {
    title: 'Get the AspirePath App for Android and iPhone',
    description:
      'Install the free AspirePath app in one tap. Same account, Google sign in and features as the website, always up to date. Works on Android, iPhone and computers.',
    heading: 'AspirePath on your phone',
    priority: '0.5',
    changefreq: 'monthly',
  },
  '/about': {
    title: 'About AspirePath: Mission and How It Works',
    description:
      'AspirePath brings career guidance, skill checks, resume checks, interview prep, student projects and jobs together in five simple steps.',
    heading: 'About AspirePath',
    priority: '0.6',
    changefreq: 'monthly',
  },
  '/contact': {
    title: 'Contact AspirePath Support',
    description:
      'Questions about submitting a project, your ATS resume score, job listings or partnering with us? Contact the AspirePath team and we will reply.',
    heading: 'Contact us',
    priority: '0.6',
    changefreq: 'monthly',
  },
  '/terms': {
    title: 'Terms of Service',
    description:
      'The Terms of Service for AspirePath: user accounts, content you submit, intellectual property, acceptable use and placement disclaimers.',
    heading: 'Terms of Service',
    priority: '0.3',
    changefreq: 'yearly',
  },
  '/privacy': {
    title: 'Privacy Policy',
    description:
      'How AspirePath collects, uses and protects student data, uploaded resumes, career documents and public portfolio information.',
    heading: 'Privacy Policy',
    priority: '0.3',
    changefreq: 'yearly',
  },
};

// Public pages that should never appear in search results. They stay crawlable
// (not in robots.txt) so crawlers can read the noindex tag.
export const NOINDEX_PAGES = {
  '/login': { title: 'Log In', description: 'Log in to your AspirePath account.' },
  '/register': { title: 'Create a Free Account', description: 'Create a free AspirePath account.' },
  '/forgot-password': { title: 'Forgot Password', description: 'Reset your AspirePath password.' },
  '/design-system': { title: 'Design System', description: 'AspirePath design system showcase.' },
};

export function pageSeo(path) {
  return PAGE_SEO[path] || null;
}

export function absoluteUrl(path = '/') {
  if (!path || path === '/') return SITE_URL;
  if (/^https?:\/\//.test(path)) return path;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function formatTitle(title) {
  if (!title) return PAGE_SEO['/'].title;
  return title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
}
