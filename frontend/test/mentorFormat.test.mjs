import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inlineParts, mentorBlocks } from '../src/utils/mentorFormat.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('inlineParts splits bold and drops stray stars', () => {
  assert.deepEqual(inlineParts('Learn **React** now'), [{ text: 'Learn ' }, { text: 'React', bold: true }, { text: ' now' }]);
  assert.deepEqual(inlineParts('a * b **c'), [{ text: 'a  b c' }]);
});

test('mentorBlocks builds paragraphs and bullet lists', () => {
  const blocks = mentorBlocks('Start with SQL.\n\n- **Why:** jobs\n* **How:** practice\n• Third\n\nNext step: go.');
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'p');
  assert.equal(blocks[1].type, 'list');
  assert.equal(blocks[1].items.length, 3);
  assert.deepEqual(blocks[1].items[0][0], { text: 'Why:', bold: true });
  assert.equal(blocks[2].parts[0].text, 'Next step: go.');
});

test('headings become bold and dashes become commas', () => {
  const blocks = mentorBlocks('## Stage 4\nYou are close — keep going');
  assert.deepEqual(blocks[0].parts[0], { text: 'Stage 4', bold: true });
  assert.ok(!JSON.stringify(blocks).includes('—'));
});

test('HTML stays plain text and empty input gives no blocks', () => {
  const blocks = mentorBlocks('<img src=x onerror=alert(1)>');
  assert.equal(blocks[0].parts[0].text, '<img src=x onerror=alert(1)>');
  assert.deepEqual(mentorBlocks(''), []);
  assert.deepEqual(mentorBlocks(null), []);
});

test('chat panel renders replies safely without a model tag', () => {
  const page = read('src/pages/student/SkillIntelligencePage.jsx');
  const message = read('src/components/skillIntelligence/MentorMessage.jsx');
  assert.match(page, /<MentorMessage text=\{msg\.content\} \/>/);
  assert.doesNotMatch(page, /\{msg\.source\}/);
  assert.doesNotMatch(page, /Reviewing your skill gaps/);
  assert.match(page, /The mentor is typing/);
  assert.doesNotMatch(message, /dangerouslySetInnerHTML/);
});
