// Finds <input>, <select> and <textarea> elements that screen readers cannot
// name: no aria-label, no <label htmlFor> pointing at their id, and not inside
// a <label>. Uses the Babel parser that ships with @vitejs/plugin-react.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { parse } = require('@babel/parser');

const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'file']);

export function unlabeledControls(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const labelTargets = new Set();
  const controls = [];

  (function visit(node, insideLabel) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'JSXElement') {
      const name = node.openingElement.name.name;
      const attrs = {};
      for (const a of node.openingElement.attributes) {
        if (a.type !== 'JSXAttribute') {
          attrs.spread = true;
          continue;
        }
        const v = a.value;
        attrs[a.name.name] = !v ? true : v.type === 'StringLiteral' ? v.value : src.slice(v.expression.start, v.expression.end);
      }
      if (name === 'label' && attrs.htmlFor) labelTargets.add(attrs.htmlFor);
      if (['input', 'select', 'textarea'].includes(name)) {
        controls.push({ name, attrs, insideLabel, line: node.loc.start.line });
      }
      const nowInside = insideLabel || name === 'label';
      node.children.forEach((c) => visit(c, nowInside));
      node.openingElement.attributes.forEach((a) => visit(a, insideLabel));
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((x) => visit(x, insideLabel));
      else if (v && typeof v.type === 'string') visit(v, insideLabel);
    }
  })(ast.program, false);

  return controls
    .filter(({ attrs, insideLabel }) => {
      if (SKIP_TYPES.has(attrs.type) || attrs.spread || insideLabel) return false;
      if (attrs['aria-label'] || attrs['aria-labelledby']) return false;
      return !(attrs.id && labelTargets.has(attrs.id));
    })
    .map(({ name, line }) => `${name} at line ${line}`);
}
