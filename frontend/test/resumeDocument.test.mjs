import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addBullet,
  addItem,
  addSkills,
  blocksToText,
  buildBlocks,
  displayLink,
  hasPdfUnsupportedText,
  emptyResume,
  LIMITS,
  mergeImport,
  moveBullet,
  moveItem,
  moveSection,
  normalizeResume,
  removeBullet,
  removeItem,
  removeSkill,
  resolveTemplate,
  SECTION_KEYS,
  toPayload,
  updateBullet,
  updateItem,
} from '../src/utils/resumeDocument.js';

// Same sample and expected text as backend/tests/unit/test_resume_builder.py.
// If either side changes how a resume is laid out, one of the suites fails.
const SAMPLE = {
  template_id: 'classic',
  personal_info: {
    full_name: 'Asha Rao',
    headline: 'Computer Science Student',
    email: 'asha@example.com',
    phone: '+91 98765 43210',
    location: 'Hyderabad',
    linkedin: 'https://www.linkedin.com/in/asharao/',
    github: 'github.com/asharao',
    portfolio: '',
  },
  summary: 'Final year student   building web apps.',
  education: [{
    institution: 'JNTU Hyderabad',
    degree: 'B.Tech in Computer Science',
    location: 'Hyderabad',
    start_date: '2022',
    end_date: '2026',
    gpa: '8.7',
    highlights: 'Data Structures, DBMS',
  }],
  experience: [{
    role: 'Software Intern',
    company: 'Acme Labs',
    location: 'Remote',
    start_date: 'May 2025',
    end_date: '',
    current: true,
    bullets: ['Built a REST API in FastAPI.', '  ', 'Cut page load time by 30%.'],
  }],
  projects: [{
    name: 'Campus Connect',
    tech_stack: 'React, FastAPI',
    link: 'https://github.com/asharao/campus',
    bullets: ['Shipped to 500 students.'],
  }],
  skills: ['Python', 'React', 'PostgreSQL', 'Git'],
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', date: '2025', link: '' }],
  section_order: ['summary', 'experience', 'education', 'projects', 'skills', 'certifications'],
};

const SAMPLE_TEXT = `Asha Rao
Computer Science Student
asha@example.com | +91 98765 43210 | Hyderabad | linkedin.com/in/asharao | github.com/asharao
SUMMARY
Final year student building web apps.
EXPERIENCE
Software Intern, Acme Labs
Remote | May 2025 - Present
- Built a REST API in FastAPI.
- Cut page load time by 30%.
EDUCATION
B.Tech in Computer Science, JNTU Hyderabad
Hyderabad | 2022 - 2026 | GPA: 8.7
Data Structures, DBMS
PROJECTS
Campus Connect
React, FastAPI | github.com/asharao/campus
- Shipped to 500 students.
SKILLS
Programming Languages: Python
Frontend: React
Databases: PostgreSQL
Tools: Git
CERTIFICATIONS
AWS Cloud Practitioner, Amazon Web Services
2025`;

test('preview text matches the server renderer for the shared sample', () => {
  assert.equal(blocksToText(buildBlocks(SAMPLE)), SAMPLE_TEXT);
});

test('empty sections are left out and order follows section_order', () => {
  const blocks = buildBlocks({ ...SAMPLE, summary: '  ', certifications: [], section_order: ['skills'] });
  const headings = blocks.filter((b) => b.kind === 'heading').map((b) => b.text);
  assert.deepEqual(headings, ['Skills', 'Education', 'Experience', 'Projects']);
});

test('blank resume renders no blocks', () => {
  assert.deepEqual(buildBlocks(emptyResume()), []);
});

test('entries with only a subtitle promote it to the title', () => {
  const blocks = buildBlocks({ education: [{ institution: 'IIT Madras' }] });
  assert.deepEqual(blocks[1], { kind: 'entry', title: 'IIT Madras', subtitle: '', meta: '' });
});

test('legacy template ids and skill shapes are accepted', () => {
  assert.equal(resolveTemplate('modern-minimal'), 'modern');
  assert.equal(resolveTemplate('template-4'), 'technical');
  assert.equal(resolveTemplate('compact'), 'technical');
  assert.equal(resolveTemplate('nope'), 'classic');
  const r = normalizeResume({ skills: { Languages: ['Python', 'Go'], Tools: 'Git' } });
  assert.deepEqual(r.skills, ['Python', 'Go', 'Git']);
  assert.deepEqual(normalizeResume({ skills: 'a, b ,,c' }).skills, ['a', 'b', 'c']);
});

test('only Other Skills renders without a label', () => {
  const blocks = buildBlocks({ skills: ['Juggling', 'Origami'] });
  assert.deepEqual(blocks.at(-1), { kind: 'skills', label: '', text: 'Juggling, Origami' });
  assert.equal(blocksToText(blocks), 'SKILLS\nJuggling, Origami');
});

test('displayLink strips scheme, www and trailing slash', () => {
  assert.equal(displayLink('HTTPS://www.example.com/me/'), 'example.com/me');
  assert.equal(displayLink('  '), '');
});

test('normalizeResume fills every section and keeps item ids', () => {
  const r = normalizeResume({ experience: [{ id: 'x1', role: 'Dev', bullets: 'a\nb' }], section_order: ['skills', 'bad'] });
  assert.equal(r.experience[0].id, 'x1');
  assert.deepEqual(r.experience[0].bullets, ['a', 'b']);
  assert.equal(r.experience[0].current, false);
  assert.deepEqual(r.section_order, [
    'skills', 'summary', 'education', 'experience', 'internships', 'projects', 'certifications', 'achievements',
  ]);
  for (const key of SECTION_KEYS.filter((k) => k !== 'summary' && k !== 'skills')) assert.ok(Array.isArray(r[key]));
});

test('toPayload clips to server limits and drops blank skills', () => {
  const long = 'x'.repeat(5000);
  const r = normalizeResume({
    title: '   ',
    summary: long,
    skills: [' Python ', '', 'y'.repeat(80)],
    experience: [{ role: long, bullets: Array.from({ length: 20 }, () => long) }],
    education: Array.from({ length: 15 }, () => ({ institution: 'A', gpa: long })),
  });
  const p = toPayload(r);
  assert.equal(p.title, 'Untitled resume');
  assert.equal(p.summary.length, LIMITS.summary);
  assert.deepEqual(p.skills, ['Python', 'y'.repeat(60)]);
  assert.equal(p.experience[0].role.length, 200);
  assert.equal(p.experience[0].bullets.length, LIMITS.bullets);
  assert.equal(p.experience[0].bullets[0].length, LIMITS.bullet);
  assert.equal(p.education.length, LIMITS.education);
  assert.equal(p.education[0].gpa.length, 20);
  assert.equal('id' in p, false);
  assert.equal('latest_ats_score' in p, false);
});

test('item helpers add, update, move and remove without mutating', () => {
  const start = emptyResume();
  let r = addItem(start, 'experience');
  r = addItem(r, 'experience');
  r = updateItem(r, 'experience', 0, { role: 'First' });
  r = updateItem(r, 'experience', 1, { role: 'Second' });
  assert.equal(start.experience.length, 0);
  r = moveItem(r, 'experience', 1, -1);
  assert.deepEqual(r.experience.map((e) => e.role), ['Second', 'First']);
  assert.equal(moveItem(r, 'experience', 0, -1).experience, r.experience, 'moving past the top is a no op');
  r = removeItem(r, 'experience', 0);
  assert.deepEqual(r.experience.map((e) => e.role), ['First']);
});

test('item helpers respect section caps', () => {
  let r = emptyResume();
  for (let i = 0; i < LIMITS.education + 3; i += 1) r = addItem(r, 'education');
  assert.equal(r.education.length, LIMITS.education);
});

test('bullet helpers', () => {
  let r = addItem(emptyResume(), 'projects');
  r = updateBullet(r, 'projects', 0, 0, 'one');
  r = addBullet(r, 'projects', 0);
  r = updateBullet(r, 'projects', 0, 1, 'two');
  r = moveBullet(r, 'projects', 0, 1, -1);
  assert.deepEqual(r.projects[0].bullets, ['two', 'one']);
  r = removeBullet(r, 'projects', 0, 0);
  assert.deepEqual(r.projects[0].bullets, ['one']);
  for (let i = 0; i < 20; i += 1) r = addBullet(r, 'projects', 0);
  assert.equal(r.projects[0].bullets.length, LIMITS.bullets);
});

test('moveSection reorders and ignores moves past the ends', () => {
  let r = emptyResume();
  r = moveSection(r, 'projects', -1);
  assert.deepEqual(r.section_order.slice(3, 5), ['projects', 'internships']);
  assert.deepEqual(moveSection(r, 'summary', -1).section_order, r.section_order);
});

test('addSkills splits on commas and skips duplicates', () => {
  let r = addSkills(emptyResume(), 'Python, react , ,Python');
  r = addSkills(r, 'PYTHON, SQL');
  assert.deepEqual(r.skills, ['Python', 'react', 'SQL']);
  assert.deepEqual(removeSkill(r, 1).skills, ['Python', 'SQL']);
});

test('mergeImport fills only empty fields and skips duplicate projects', () => {
  const base = normalizeResume({
    personal_info: { full_name: 'Typed Name', email: '' },
    summary: '',
    projects: [{ name: 'Campus Connect', bullets: ['mine'] }],
    skills: ['Python'],
  });
  const data = {
    personal_info: { full_name: 'Profile Name', email: 'a@b.co', github: 'github.com/a' },
    summary: 'From profile.',
    education: [{ institution: 'JNTU', degree: 'B.Tech', end_date: '2026' }],
    skills: ['python', 'SQL'],
    projects: [
      { id: 'p1', name: 'Campus Connect', tech_stack: 'React', link: '', bullets: ['dup'] },
      { id: 'p2', name: 'Chat App', tech_stack: 'Node', link: 'github.com/a/chat', bullets: ['Built chat.', ''] },
      { id: 'p3', name: 'Not picked', tech_stack: '', link: '', bullets: [] },
    ],
  };
  const r = mergeImport(base, data, {
    personal: true, summary: true, education: true, skills: true, projectIds: ['p1', 'p2'],
  });
  assert.equal(r.personal_info.full_name, 'Typed Name');
  assert.equal(r.personal_info.email, 'a@b.co');
  assert.equal(r.personal_info.github, 'github.com/a');
  assert.equal(r.summary, 'From profile.');
  assert.equal(r.education[0].institution, 'JNTU');
  assert.deepEqual(r.skills, ['Python', 'SQL']);
  assert.deepEqual(r.projects.map((p) => p.name), ['Campus Connect', 'Chat App']);
  assert.deepEqual(r.projects[0].bullets, ['mine']);
  assert.deepEqual(r.projects[1].bullets, ['Built chat.']);
  assert.equal(base.projects.length, 1, 'input is not mutated');
});

test('mergeImport with nothing chosen changes nothing', () => {
  const base = normalizeResume({ summary: '' });
  const r = mergeImport(base, { summary: 'x', personal_info: { full_name: 'y' } }, {});
  assert.equal(r.summary, '');
  assert.equal(r.personal_info.full_name, '');
});

test('text the PDF fonts cannot draw is spotted, Western text is not', () => {
  const base = emptyResume();
  assert.equal(hasPdfUnsupportedText({ ...base, summary: 'Café • R&D “ok” ₹500 ā' }), false);
  assert.equal(hasPdfUnsupportedText({ ...base, summary: 'Shipped it \u{1F680}' }), true);
  assert.equal(hasPdfUnsupportedText({ ...base, personal_info: { ...base.personal_info, full_name: 'अन Sharma' } }), true);
});

test('internships and achievements render like the server', async () => {
  const { buildBlocks, blocksToText } = await import('../src/utils/resumeDocument.js');
  const text = blocksToText(buildBlocks({
    personal_info: { full_name: 'Asha Rao' },
    internships: [{ role: 'Backend Intern', company: 'Acme', start_date: 'May 2025', current: true, bullets: ['Built a queue worker', ''] }],
    achievements: [{ title: 'Smart India Hackathon finalist', date: '2025', details: 'Top 5 of 300 teams' }],
    section_order: ['achievements', 'internships'],
  }));
  // Same lines as test_internships_and_achievements_render_in_order in the backend.
  assert.deepEqual(text.split(String.fromCharCode(10)), [
    'Asha Rao',
    'ACHIEVEMENTS',
    'Smart India Hackathon finalist',
    '2025',
    'Top 5 of 300 teams',
    'INTERNSHIPS',
    'Backend Intern, Acme',
    'May 2025 - Present',
    '- Built a queue worker',
  ]);
});

test('switching format keeps content and only moves an untouched section order', async () => {
  const { emptyResume, addItem, updateItem, switchTemplate, moveSection, templateSectionOrder, toPayload } = await import('../src/utils/resumeDocument.js');
  let r = emptyResume({ template_id: 'classic' });
  r = updateItem(addItem(r, 'internships'), 'internships', 0, { role: 'Intern' });
  const technical = switchTemplate(r, 'technical');
  assert.equal(technical.template_id, 'technical');
  assert.deepEqual(technical.section_order, templateSectionOrder('technical'));
  assert.equal(technical.section_order[1], 'skills');
  assert.equal(technical.internships[0].role, 'Intern');
  const back = switchTemplate(technical, 'modern');
  assert.deepEqual(back.section_order, templateSectionOrder('modern'));
  const custom = moveSection(r, 'achievements', -1);
  assert.deepEqual(switchTemplate(custom, 'technical').section_order, custom.section_order);
  assert.equal(toPayload(technical).internships[0].role, 'Intern');
  assert.deepEqual(toPayload(technical).achievements, []);
});
