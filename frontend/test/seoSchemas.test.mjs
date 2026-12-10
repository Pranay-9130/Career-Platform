import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWebsiteSchema,
  getOrganizationSchema,
  getBreadcrumbListSchema,
  getJobPostingSchema,
  getProjectCreativeWorkSchema,
  getSoftwareApplicationSchema,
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
