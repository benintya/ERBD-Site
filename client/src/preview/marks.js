// Invisible markers put into the preview data, turned into coloured spans after the .docx is drawn.
// They use Unicode private-use characters, which never appear in real text and survive docxtemplater.
const KINDS = ['focus', 'ph', 'gold', 'silver', 'bronze', 'blank', 'active', 'platinum'];
export const M = Object.fromEntries(KINDS.map((k, i) => [k, [String.fromCharCode(0xE000 + i * 2), String.fromCharCode(0xE001 + i * 2)]]));
const OPEN = Object.fromEntries(KINDS.map((k) => [M[k][0], k]));
const CLOSE = Object.fromEntries(KINDS.map((k) => [M[k][1], k]));
const ANY = new RegExp(`[${KINDS.map((k) => M[k].join('')).join('')}]`);

export const wrap = (kind, s) => `${M[kind][0]}${s}${M[kind][1]}`;
/** A grey placeholder for a field that's still empty. */
export const ph = (label) => wrap('ph', `[${label}]`);

/** Wrap every string inside a value (string, array, object of strings). */
export function wrapDeep(v, kind) {
  if (typeof v === 'string') return v ? wrap(kind, v) : v;
  if (Array.isArray(v)) return v.map((x) => wrapDeep(x, kind));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wrapDeep(x, kind)]));
  return v;
}

/** Wrap given character ranges of a string: marks = [{ start, end, cls }] where cls is a marker kind. */
export function wrapRanges(text, marks) {
  let out = ''; let at = 0;
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (m.start < at) continue;
    out += text.slice(at, m.start) + wrap(m.cls, text.slice(m.start, m.end));
    at = m.end;
  }
  return out + text.slice(at);
}

/** Replace the markers in the rendered preview with <span class="pv-…">. Works across text nodes. */
export function decorate(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const active = [];
  for (const node of nodes) {
    const text = node.data;
    if (!active.length && !ANY.test(text)) continue;
    const frag = document.createDocumentFragment();
    let buf = '';
    const flush = () => {
      if (!buf) return;
      if (active.length) {
        const span = document.createElement('span');
        span.className = [...new Set(active)].map((k) => `pv-${k}`).join(' ');
        span.textContent = buf; frag.appendChild(span);
      } else frag.appendChild(document.createTextNode(buf));
      buf = '';
    };
    for (const ch of text) {
      if (OPEN[ch]) { flush(); active.push(OPEN[ch]); } else if (CLOSE[ch]) { flush(); const i = active.lastIndexOf(CLOSE[ch]); if (i >= 0) active.splice(i, 1); } else buf += ch;
    }
    flush();
    node.replaceWith(frag);
  }
}
