// Turns a mentor reply into plain blocks for React. Only **bold** and "- " bullets are understood;
// everything else, HTML included, stays text. No HTML string is ever built.

const BULLET = /^\s*(?:[-*•·])\s+/;
const HEADING = /^\s*#{1,6}\s*/;

/** "a **b** c" -> [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' c' }] ; unpaired stars are dropped. */
export function inlineParts(text) {
  const source = String(text ?? '');
  const parts = [];
  const re = /\*\*([^*]+?)\*\*/g;
  let last = 0;
  let match;
  while ((match = re.exec(source))) {
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    parts.push({ text: match[1], bold: true });
    last = re.lastIndex;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts
    .map((part) => (part.bold ? part : { text: part.text.replace(/\*+/g, '') }))
    .filter((part) => part.text);
}

/** Blocks: { type: 'p', parts } or { type: 'list', items: [parts, ...] }. */
export function mentorBlocks(text) {
  const blocks = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', parts: inlineParts(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: 'list', items: list });
    list = null;
  };
  String(text ?? '').replace(/\r\n/g, '\n').split('\n').forEach((raw) => {
    const line = raw.replace(HEADING, '').replace(/\s*[–—]\s*/g, ', ').trim();
    if (!line) {
      flushPara();
      flushList();
      return;
    }
    if (BULLET.test(raw)) {
      flushPara();
      list = list || [];
      list.push(inlineParts(raw.replace(BULLET, '').trim()));
      return;
    }
    flushList();
    para.push(HEADING.test(raw) && !line.startsWith('**') ? `**${line}**` : line);
  });
  flushPara();
  flushList();
  return blocks.filter((block) => (block.type === 'p' ? block.parts.length : block.items.length));
}
