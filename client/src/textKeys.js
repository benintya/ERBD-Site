// Word-like keys for writing in a textarea: Tab indents (a tab at the start of a paragraph = first-line indent),
// Enter continues a numbered or bulleted list ("1. " → "2. "), and Enter on an empty item ends the list.
function insert(el, text, from = el.selectionStart, to = el.selectionEnd) {
  el.focus();
  el.setSelectionRange(from, to);
  // execCommand keeps undo working and fires "input" (so v-model updates); setRangeText is the fallback
  if (!text || !document.execCommand || !document.execCommand('insertText', false, text)) {
    el.setRangeText(text, from, to, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // Chrome can leave the caret before a trailing line break: put it right after what was inserted
  el.setSelectionRange(from + text.length, from + text.length);
}
export function textKeys(e) {
  const el = e.target;
  if (!(el instanceof HTMLTextAreaElement) || e.isComposing) return;
  if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); insert(el, '\t'); return; }
  if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = el.value, at = el.selectionStart;
  if (at !== el.selectionEnd) return;
  const lineStart = v.lastIndexOf('\n', at - 1) + 1;
  const line = v.slice(lineStart, at);
  const num = line.match(/^(\s*)(\d+)([.)])\s+(.*)$/), bullet = line.match(/^(\s*)([-•*])\s+(.*)$/);
  const m = num || bullet;
  if (!m) return;
  e.preventDefault();
  const rest = num ? num[4] : bullet[3];
  if (!rest.trim()) { insert(el, '', lineStart, at); return; } // empty item: end the list
  insert(el, `\n${m[1]}${num ? `${Number(num[2]) + 1}${num[3]} ` : `${bullet[2]} `}`);
}
