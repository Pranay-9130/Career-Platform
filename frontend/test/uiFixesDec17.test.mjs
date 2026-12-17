import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function sourceFiles(dir = 'src') {
  const out = [];
  for (const name of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
    const path = `${dir}/${name}`;
    if (statSync(new URL(`../${path}`, import.meta.url)).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(jsx?|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

async function buildCss(classes) {
  const result = await postcss([
    tailwind({ ...config, content: [{ raw: `<div class="${classes}"></div>` }] }),
  ]).process('@tailwind utilities;', { from: undefined });
  return result.css;
}

test('classes the pages already use now produce CSS', async () => {
  const css = await buildCss(
    'w-18 h-18 sm:w-13 active:scale-98 backdrop-blur-xs grid-cols-cards py-px '
      + 'animate-in fade-in zoom-in-95 slide-in-from-left slide-in-from-bottom-3 duration-200',
  );
  for (const selector of ['.w-18', '.h-18', '.sm\\:w-13', '.active\\:scale-98', '.backdrop-blur-xs',
    '.grid-cols-cards', '.py-px', '.animate-in', '.fade-in', '.zoom-in-95',
    '.slide-in-from-left', '.slide-in-from-bottom-3']) {
    assert.ok(css.includes(selector), `missing ${selector}`);
  }
  assert.match(css, /@keyframes enter/);
  assert.match(css, /width: 4\.5rem/);
  assert.match(css, /grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, 16rem\), 1fr\)\)/);
  assert.match(css, /\.duration-200 \{[^}]*animation-duration: 200ms/);
});

test('tailwind config sets darkMode once', () => {
  const src = read('tailwind.config.js');
  assert.equal((src.match(/darkMode:/g) || []).length, 1);
});

test('no class names that Tailwind 3 cannot build', () => {
  const pkg = read('package.json');
  assert.doesNotMatch(pkg, /@tailwindcss\/typography/);
  for (const file of sourceFiles()) {
    const src = read(file);
    assert.doesNotMatch(src, /\bpy-0\.2\b/, `${file} uses py-0.2`);
    const classStrings = src.match(/className=(?:"[^"]*"|\{`[^`]*`\})/g) || [];
    for (const cls of classStrings) {
      assert.doesNotMatch(cls, /(^|[\s"`])prose(-[a-z]+)?(?=[\s"`])/, `${file} uses prose without the typography plugin`);
    }
  }
});

test('form fields get an id even without id or name, so labels stay linked', () => {
  for (const [file, prefix] of [
    ['src/components/common/Input.jsx', 'input'],
    ['src/components/common/Select.jsx', 'select'],
    ['src/components/common/Textarea.jsx', 'textarea'],
  ]) {
    const src = read(file);
    assert.match(src, /useId\(\)/, file);
    assert.match(src, new RegExp(`\`${prefix}-\\$\\{autoId\\}\``), file);
    assert.match(src, /aria-invalid=\{Boolean\(error\)\}/, file);
  }
});

test('every page label points at its field', () => {
  const controls = /<(input|select|textarea|Input|Select|Textarea)\b((?:[^>]|=>)*?)\/?>/s;
  const problems = [];
  for (const file of sourceFiles().filter((f) => f.endsWith('.jsx'))) {
    const src = read(file);
    for (const m of src.matchAll(/<label\b([^>]*)>(.*?)<\/label>/gs)) {
      const [, attrs, body] = m;
      if (/htmlFor/.test(attrs)) continue;
      if (/<(input|select|textarea|Input|Select|Textarea)\b/.test(body)) continue;
      const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 700);
      const c = rest.match(controls);
      if (!c || rest.slice(0, c.index).includes('<label')) continue;
      const cattrs = c[2];
      if (/\baria-label(ledby)?=/.test(cattrs)) continue;
      if (/\blabel=/.test(cattrs) && /^[A-Z]/.test(c[1])) continue;
      if (c[1] === 'input' && /type="(checkbox|radio|hidden|file)"/.test(cattrs)) continue;
      problems.push(`${file}: ${body.replace(/<[^>]+>|\{[^}]*\}/g, ' ').trim().slice(0, 40)}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('signed-in pages set the browser tab title from the navbar title', () => {
  const pageTitle = read('src/components/nav/PageTitle.jsx');
  assert.match(pageTitle, /document\.title = formatTitle\(title\)/);
  const seo = read('src/components/common/SEO.jsx');
  assert.match(seo, /useLocation\(\)/);
  assert.match(seo, /\bpathname\b[^\n]*\]\);/);
});

test('company logos fall back to initials when the image fails', () => {
  const logo = read('src/components/common/CompanyLogo.jsx');
  assert.match(logo, /onError=\{\(\) => setFailedSrc\(src\)\}/);
  assert.match(logo, /slice\(0, 2\)\.toUpperCase\(\)/);
  for (const file of ['src/components/cards/JobCard.jsx', 'src/pages/public/JobDetailPage.jsx',
    'src/pages/public/JobsPage.jsx', 'src/pages/student/SavedWorkspacePage.jsx']) {
    const src = read(file);
    assert.match(src, /<CompanyLogo\b/, file);
    assert.doesNotMatch(src, /<img\s+src=\{[^}]*company_logo_url\}/, file);
  }
});

test('card grids fit the space beside the sidebar instead of fixed 3 columns', () => {
  for (const file of ['src/pages/public/JobsPage.jsx', 'src/pages/public/ProjectsPage.jsx',
    'src/pages/student/PlacementPrepLandingPage.jsx', 'src/pages/student/PlacementPrepRolePage.jsx',
    'src/pages/student/SavedWorkspacePage.jsx']) {
    assert.match(read(file), /grid grid-cols-cards gap-/, file);
  }
});

test('project problem statements keep their line breaks', () => {
  const src = read('src/pages/public/ProjectDetailPage.jsx');
  assert.match(src, /<p className="whitespace-pre-line break-words">\{project\.problem_statement \|\| project\.short_description\}<\/p>/);
});

test('optional problem statement field is not marked required', () => {
  const src = read('src/pages/student/ProjectSubmissionPage.jsx');
  const field = src.slice(src.indexOf('id="project-problem-statement"'), src.indexOf("updateField('problem_statement'"));
  assert.ok(field.length > 0);
  const after = src.slice(src.indexOf("updateField('problem_statement'"), src.indexOf("updateField('problem_statement'") + 120);
  assert.doesNotMatch(field + after.split('/>')[0], /\brequired\b/);
});

test('tapping a guidelines checklist card toggles it once', () => {
  const src = read('src/pages/public/SubmissionGuidelinesPage.jsx');
  const card = src.slice(src.indexOf('<label\n                  key={item.id}'.replace(/\n/g, src.includes('\r\n') ? '\r\n' : '\n')));
  const label = card.slice(0, card.indexOf('>'));
  assert.doesNotMatch(label, /onClick/);
  assert.match(src, /onChange=\{\(\) => toggleCheck\(item\.id\)\}/);
  for (const file of sourceFiles().filter((f) => f.endsWith('.jsx'))) {
    for (const m of read(file).matchAll(/<label\b((?:[^>]|=>)*?)>(.*?)<\/label>/gs)) {
      assert.ok(!(/onClick/.test(m[1]) && /<input\b/.test(m[2])), `${file}: label onClick around an input toggles twice`);
    }
  }
});

test('show password buttons are 32px targets that never sit on the error icon', () => {
  const input = read('src/components/common/Input.jsx');
  assert.match(input, /trailingAction \? \(error \? 'pr-16' : 'pr-10'\)/);
  assert.match(input, /trailingAction \? 'right-9' : 'right-0 pr-3'/);
  for (const file of ['LoginPage', 'RegisterPage', 'ResetPasswordPage', 'ForgotPasswordPage']) {
    const src = read(`src/pages/auth/${file}.jsx`);
    const toggles = src.match(/'Show (confirm )?password'/g) || [];
    assert.ok(toggles.length > 0, file);
    assert.equal((src.match(/flex h-8 w-8 items-center justify-center rounded-lg/g) || []).length, toggles.length, file);
    assert.equal((src.match(/^\s*trailingAction$/gm) || []).length, toggles.length, file);
    assert.doesNotMatch(src, /absolute right-3 top-\[\d+px\] text-/, file);
  }
});

test('checkboxes keep their square shape beside long text', () => {
  assert.match(read('src/index.css'), /input\[type='checkbox'\],\s*input\[type='radio'\] \{\s*flex-shrink: 0;/);
});

test('sign-in checks use plain words', () => {
  for (const file of ['src/components/auth/ProtectedRoute.jsx', 'src/components/auth/RoleGuard.jsx']) {
    const src = read(file);
    assert.match(src, /Checking your sign-in\.\.\./, file);
    assert.match(src, /role="status"/, file);
    assert.doesNotMatch(src, /clearance|privileges/i, file);
  }
});

test('login and register show one logo, in the navbar', () => {
  for (const file of ['src/pages/auth/LoginPage.jsx', 'src/pages/auth/RegisterPage.jsx']) {
    assert.doesNotMatch(read(file), /logo\.(webp|png)/, file);
  }
});

test('every JSX component a file renders is imported or defined in it', () => {
  const problems = [];
  for (const file of sourceFiles().filter((f) => f.endsWith('.jsx'))) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const tags = new Set([...code.matchAll(/<([A-Z][\w.]*)[\s/>]/g)].map((m) => m[1].split('.')[0]));
    const defined = new Set(['React', 'Fragment']);
    for (const m of code.matchAll(/import\s+([\s\S]*?)\s+from\s+['"]/g)) {
      for (const id of m[1].replace(/\bas\b/g, ' ').match(/[A-Za-z_$][\w$]*/g) || []) defined.add(id);
    }
    for (const re of [/\b(?:function|class|const|let|var)\s+([A-Z][\w$]*)/g, /[{,]\s*[\w$]+\s*:\s*([A-Z][\w$]*)/g,
      /[{,(]\s*([A-Z][\w$]*)\s*[,}=]/g, /\(\s*([A-Z][\w$]*)\s*[,)]/g]) {
      for (const m of code.matchAll(re)) defined.add(m[1]);
    }
    const missing = [...tags].filter((t) => !defined.has(t));
    if (missing.length) problems.push(`${file}: ${missing.join(', ')}`);
  }
  assert.deepEqual(problems, []);
});
