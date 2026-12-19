import { nextTick } from 'vue';

/** Split a stored multi-line string into items (keeps at least one, empty, item). */
export const toItems = (s) => { const a = String(s ?? '').split('\n'); return a.length ? a : ['']; };
/** Remove a leading "1)", "2.", "-", "•" etc. from pasted lines. */
export const stripMarker = (s) => s.replace(/^\s*(?:\(?\d+[.)]|[-•*–])\s+/, '').trim();

/** Grow a textarea to fit its content (single-line look until it wraps). */
export function autogrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}
// Also re-measures when the width changes or the field becomes visible (a tab shown, a value filled in by code),
// so long points are never cut off.
export const vAutogrow = {
  mounted(el) {
    autogrow(el);
    el.addEventListener('input', () => autogrow(el));
    let w = 0;
    el._ro = new ResizeObserver(([e]) => { const nw = Math.round(e.contentRect.width); if (nw !== w) { w = nw; autogrow(el); } });
    el._ro.observe(el);
  },
  updated(el) { autogrow(el); },
  unmounted(el) { el._ro?.disconnect(); },
};

/** Split text into segments for highlighting: marks = [{ start, end, cls }] (non-overlapping wins by order). */
export function segments(text, marks) {
  const out = []; let at = 0;
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (m.start < at || m.end <= m.start) continue;
    if (m.start > at) out.push({ t: text.slice(at, m.start) });
    out.push({ t: text.slice(m.start, m.end), cls: m.cls });
    at = m.end;
  }
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}
/** Blanks left in example text, e.g. "# (angka)" or "[bulan tahun]". */
export function blankMarks(text) {
  const re = /#\s*\((?:angka|number)\)|\[(?:bulan|month|tanggal|date)[^\]]*\]/gi;
  return [...String(text).matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, cls: 'blank' }));
}

/** Focus the n-th element matching selector inside root, cursor at start or end. */
export async function focusAt(root, selector, n, atEnd = false) {
  await nextTick();
  const el = root?.querySelectorAll(selector)[n];
  if (!el) return;
  el.focus();
  const pos = atEnd ? el.value.length : 0;
  el.setSelectionRange?.(pos, pos);
}
