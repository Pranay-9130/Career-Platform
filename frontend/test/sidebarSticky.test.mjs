import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const layout of ['StudentLayout', 'AdminLayout']) {
  test(`${layout} desktop sidebar stays in view while the page scrolls`, () => {
    const src = fs.readFileSync(path.join(projectRoot, 'src', 'layouts', layout, 'index.jsx'), 'utf8');
    const aside = src.match(/<aside className="([^"]+)"/);
    assert.ok(aside, 'desktop <aside> must exist');
    const classes = aside[1].split(/\s+/);
    for (const cls of ['sticky', 'top-0', 'h-screen']) {
      assert.ok(classes.includes(cls), `aside needs ${cls}`);
    }
  });
}
