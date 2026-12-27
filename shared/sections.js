// Custom request sections: anyone can add a new kind of request next to IG Story / IG Feed (MKT Request) or
// Media appearance / Press release request (MedApp), with their own fields. Shared by the server and the browser.
export const SECTION_AREAS = { mkt: 'MKT Request', medapp: 'MedApp' };
export const FIELD_TYPES = [['text', 'Short text'], ['long', 'Paragraph'], ['bullets', 'Bullet points'], ['date', 'Date'], ['number', 'Number'],
  ['link', 'Link'], ['choice', 'Choice'], ['image', 'Image upload'], ['file', 'File upload']];
export const UPLOAD_TYPES = ['image', 'file'];
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, '').slice(0, n);
const id = () => Math.random().toString(36).slice(2, 10);

export function cleanSection(x) {
  const fields = (Array.isArray(x?.fields) ? x.fields : []).slice(0, 30).map((f) => ({
    id: str(f?.id, 12).replace(/[^\w-]/g, '') || id(), label: str(f?.label, 80).trim(), type: FIELD_TYPES.some(([k]) => k === f?.type) ? f.type : 'text',
    required: !!f?.required, hint: str(f?.hint, 160).trim(),
    options: f?.type === 'choice' ? (Array.isArray(f.options) ? f.options : String(f.options || '').split(/[,\n]/)).map((o) => str(o, 60).trim()).filter(Boolean).slice(0, 20) : [],
  })).filter((f) => f.label);
  return { id: str(x?.id, 12).replace(/[^\w-]/g, '') || id(), area: SECTION_AREAS[x?.area] ? x.area : 'mkt', name: str(x?.name, 40).trim(), desc: str(x?.desc, 400).trim(),
    to: { name: str(x?.to?.name, 40).trim(), line: str(x?.to?.line, 40).trim().replace(/^@/, ''), wa: str(x?.to?.wa, 20).replace(/[^\d+]/g, '') }, fields };
}
export function sectionError(s) {
  if (!s.name) return 'Give the section a name.';
  if (!s.fields.length) return 'Add at least one field.';
  const bad = s.fields.find((f) => f.type === 'choice' && !f.options.length);
  if (bad) return `Give the choices for “${bad.label}”.`;
  return '';
}
/** Labels of required fields that are still empty (files: the names of the uploaded ones, by field id). */
export function sectionMissing(s, values = {}, files = {}) {
  return s.fields.filter((f) => f.required && (UPLOAD_TYPES.includes(f.type) ? !(files[f.id] || []).length : !String(values[f.id] ?? '').trim())).map((f) => f.label);
}
export const isUrl = (v) => /^https?:\/\/\S+\.\S+/i.test(String(v || '').trim());
const bullets = (v) => String(v || '').split('\n').map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
/** One line per field, for the tracker notes and the message. links: field id → [{name, url}] of uploaded files. */
export function sectionNotes(s, values = {}, links = {}) {
  return s.fields.map((f) => {
    const v = UPLOAD_TYPES.includes(f.type) ? (links[f.id] || []).map((l) => l.url).join(' , ') : f.type === 'bullets' ? bullets(values[f.id]).map((b) => `• ${b}`).join(' ') : String(values[f.id] ?? '').trim();
    return v ? `${f.label}: ${v}` : '';
  }).filter(Boolean).join('\n');
}
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The request document (HTML, made into a Google Doc). */
export function sectionHtml(s, values = {}, links = {}, meta = {}) {
  const rows = s.fields.map((f) => {
    let v;
    if (UPLOAD_TYPES.includes(f.type)) v = (links[f.id] || []).map((l) => (f.type === 'image' && l.thumb ? `<p><img src="${esc(l.thumb)}" style="max-width:420px"></p>` : '') + `<p><a href="${esc(l.url)}">${esc(l.name)}</a></p>`).join('') || '—';
    else if (f.type === 'bullets') { const b = bullets(values[f.id]); v = b.length ? `<ul>${b.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '—'; }
    else if (f.type === 'link' && isUrl(values[f.id])) v = `<a href="${esc(values[f.id])}">${esc(values[f.id])}</a>`;
    else v = esc(String(values[f.id] ?? '').trim() || '—').replace(/\n/g, '<br>');
    return `<h3>${esc(f.label)}</h3>${/^</.test(v) ? v : `<p>${v}</p>`}`;
  }).join('\n');
  return `<html><head><meta charset="utf-8"><title>${esc(s.name)}</title><style>body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.45} h1{font-size:20pt} h3{font-size:12pt;margin:14pt 0 4pt;color:#037ef3}</style></head><body>
<p style="color:#037ef3;font-weight:bold">AIESEC in UI · ${esc(SECTION_AREAS[s.area])} · ${esc(s.name)}</p>
<h1>${esc(meta.title || s.name)}</h1>
<p>Requested by ${esc(meta.by || '—')}${meta.dept ? ` (${esc(meta.dept)})` : ''} on ${esc(meta.date || '')}</p>
${s.desc ? `<p><i>${esc(s.desc)}</i></p>` : ''}
${rows}
</body></html>`;
}
