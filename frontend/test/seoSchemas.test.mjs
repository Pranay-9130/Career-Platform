import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWebsiteSchema,
  getOrganizationSchema,
  getBreadcrumbListSchema,
  getJobPostingSchema,
  getProjectCreativeWorkSchema,
  getSoftwareApplicationSchema,
  parseSalary,
} from '../src/utils/seoSchemas.js';

const job = {
  id: 'job-1',
  title: 'Backend Intern',
  company_name: 'Acme Labs',
  job_type: 'Internship',
  location: 'Bengaluru',
  created_at: '2026-11-20T10:00:00Z',
  deadline: '2026-12-31T00:00:00Z',
};

test('site level schemas point at the production domain', () => {
  assert.equal(getWebsiteSchema().url, 'https://aspirepath.vercel.app');
  assert.match(getWebsiteSchema().potentialAction.target.urlTemplate, /\/projects\?search=\{search_term_string\}$/);
  assert.equal(getOrganizationSchema()['@type'], 'Organization');
});

test('breadcrumbs are numbered from one and link to full URLs', () => {
  const crumbs = getBreadcrumbListSchema([{ name: 'Home' }, { name: 'Jobs', path: '/jobs' }]);
  assert.deepEqual(
    crumbs.itemListElement.map((c) => [c.position, c.item]),
    [
      [1, 'https://aspirepath.vercel.app'],
      [2, 'https://aspirepath.vercel.app/jobs'],
    ]
  );
});

test('job posting maps dates and internship type', () => {
  const schema = getJobPostingSchema(job);
  assert.equal(schema.datePosted, '2026-11-20T10:00:00.000Z');
  assert.equal(schema.validThrough, '2026-12-31T00:00:00.000Z');
  assert.equal(schema.employmentType, 'INTERN');
  assert.equal(getJobPostingSchema(null), null);
});

test('bad dates fall back instead of throwing', () => {
  assert.doesNotThrow(() => getJobPostingSchema({ ...job, deadline: 'next friday', created_at: 'n/a' }));
  const schema = getJobPostingSchema({ ...job, deadline: 'next friday', created_at: 'n/a' });
  assert.ok(Date.parse(schema.validThrough) > Date.now());
  assert.ok(!Number.isNaN(Date.parse(schema.datePosted)));

  const project = getProjectCreativeWorkSchema({ title: 'Queue', slug: 'queue', created_at: 'yesterday-ish' });
  assert.ok(!Number.isNaN(Date.parse(project.dateCreated)));
});

test('project schema joins tech stack lists and builds the page URL', () => {
  const schema = getProjectCreativeWorkSchema({
    title: 'Task Queue',
    slug: 'task-queue',
    tech_stack: ['Python', 'Redis'],
    owner: { full_name: 'Asha Rao' },
  });
  assert.equal(schema.url, 'https://aspirepath.vercel.app/projects/task-queue');
  assert.equal(schema.programmingLanguage, 'Python, Redis');
  assert.equal(schema.author.name, 'Asha Rao');
  assert.equal(getProjectCreativeWorkSchema(undefined), null);
});

test('web application schema is free', () => {
  const schema = getSoftwareApplicationSchema('ATS Analyzer', 'Check a resume', '/features/ats-analyzer');
  assert.equal(schema.url, 'https://aspirepath.vercel.app/features/ats-analyzer');
  assert.equal(schema.offers.price, '0');
});

test('job location is the real city with no invented US address', () => {
  const schema = getJobPostingSchema(job);
  assert.deepEqual(schema.jobLocation.address, { '@type': 'PostalAddress', addressLocality: 'Bengaluru' });
  const remote = getJobPostingSchema({ ...job, location: '', work_mode: 'Remote' });
  assert.equal(remote.jobLocation, undefined);
  assert.equal(remote.jobLocationType, 'TELECOMMUTE');
  assert.equal(remote.applicantLocationRequirements, undefined);
  assert.doesNotMatch(JSON.stringify(schema), /San Francisco|United States|"CA"/);
});

test('rupee stipends become monthly INR amounts', () => {
  assert.deepEqual(parseSalary('₹45,000/mo'), {
    '@type': 'MonetaryAmount',
    currency: 'INR',
    value: { '@type': 'QuantitativeValue', value: 45000, unitText: 'MONTH' },
  });
});

test('salary ranges and LPA are read as yearly INR ranges', () => {
  assert.deepEqual(parseSalary('₹12,00,000 - ₹15,00,000/yr').value, {
    '@type': 'QuantitativeValue',
    minValue: 1200000,
    maxValue: 1500000,
    unitText: 'YEAR',
  });
  assert.deepEqual(parseSalary('8 - 12 LPA').value, {
    '@type': 'QuantitativeValue',
    minValue: 800000,
    maxValue: 1200000,
    unitText: 'YEAR',
  });
  assert.equal(parseSalary('$140,000/yr').currency, 'USD');
});

test('unpaid or vague pay leaves the salary out', () => {
  assert.equal(parseSalary(''), null);
  assert.equal(parseSalary('Unpaid'), null);
  assert.equal(parseSalary('Competitive'), null);
  assert.equal(getJobPostingSchema({ ...job, stipend_or_salary: 'Negotiable' }).baseSalary, undefined);
  assert.equal(getJobPostingSchema({ ...job, stipend_or_salary: '₹30,000/month' }).baseSalary.value.value, 30000);
});
