// Fields and sections developers add to the LoA / MoM forms (Settings → or "+ Add field" in each section).
// Each field fills a {x_…} blank that the developer puts in the uploaded template.
import { dateId, dateEn } from './logic.js';

export const FIELD_TYPES = [
  { id: 'text', label: 'Short text' }, { id: 'textarea', label: 'Long text' }, { id: 'date', label: 'Date' },
  { id: 'number', label: 'Number' }, { id: 'select', label: 'Dropdown' },
];
/** Built-in sections a field can join (data-sec of the form cards). */
export const SECTIONS = {
  loa: [['type', 'Agreement type'], ['partner', 'Second Party'], ['coord', 'Coordinator'], ['obl', 'Obligations'], ['plans', 'Plans'],
    ['money', 'Monetary'], ['period', 'Agreement period'], ['number', 'Letter number']],
  mom: [['meeting', 'Meeting'], ['attendance', 'Attendance'], ['agenda', 'Meeting process'], ['results', 'Meeting result']],
};
export const emptyCustomForm = () => ({ sections: [], fields: [] });
const s = (v) => String(v ?? '').trim();
export const slugTag = (label) => 'x_' + s(label).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);

/** Validate the developers' list: { form } or { error }. */
export function cleanCustomForm(input = {}) {
  const out = emptyCustomForm();
  const secIds = new Set();
  for (const x of (Array.isArray(input.sections) ? input.sections : []).slice(0, 20)) {
    const doc = x.doc === 'mom' ? 'mom' : 'loa';
    const title = s(x.title).slice(0, 60);
    if (!title) return { error: 'Every added section needs a title.' };
    const id = /^cs_[a-z0-9]{3,20}$/.test(x.id) ? x.id : `cs_${Math.random().toString(36).slice(2, 8)}`;
    secIds.add(id);
    out.sections.push({ id, doc, title });
  }
  const tags = new Set();
  for (const x of (Array.isArray(input.fields) ? input.fields : []).slice(0, 60)) {
    const doc = x.doc === 'mom' ? 'mom' : 'loa';
    const label = s(x.label).slice(0, 80);
    if (!label) return { error: 'Every added field needs a name.' };
    const builtIn = SECTIONS[doc].some(([id]) => id === x.section);
    if (!builtIn && !secIds.has(x.section)) return { error: `“${label}”: choose which section it belongs to.` };
    const type = FIELD_TYPES.some((t) => t.id === x.type) ? x.type : 'text';
    const tag = /^x_[a-z0-9_]{1,28}$/.test(x.tag) ? x.tag : slugTag(label);
    if (tag === 'x_') return { error: `“${label}”: use letters or numbers in the name.` };
    if (tags.has(`${doc}:${tag}`)) return { error: `Two ${doc.toUpperCase()} fields would use the blank {${tag}}. Rename one.` };
    tags.add(`${doc}:${tag}`);
    const options = type === 'select' ? [...new Set((Array.isArray(x.options) ? x.options : String(x.options || '').split(','))
      .map((o) => s(o).slice(0, 80)).filter(Boolean))].slice(0, 30) : [];
    if (type === 'select' && options.length < 2) return { error: `“${label}”: a dropdown needs at least 2 choices.` };
    const id = /^cf_[a-z0-9]{3,20}$/.test(x.id) ? x.id : `cf_${Math.random().toString(36).slice(2, 8)}`;
    out.fields.push({ id, doc, section: x.section, label, type, required: !!x.required, options, tag, hint: s(x.hint).slice(0, 140) });
  }
  return { form: out };
}

const fmtNum = (v) => { const n = Number(String(v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n.toLocaleString('id-ID') : s(v); };
/** Template data for the added fields: {x_tag} (and {x_tag_en} for dates in English). */
export function customData(form, doc, values = {}) {
  const d = {};
  for (const f of form?.fields || []) {
    if (f.doc !== doc) continue;
    const v = s(values[f.tag]);
    if (f.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) { d[f.tag] = dateId(v); d[`${f.tag}_en`] = dateEn(v); }
    else if (f.type === 'number' && v) d[f.tag] = fmtNum(v);
    else d[f.tag] = v;
  }
  return d;
}
/** Required added fields left empty (as "x_tag"). Fields in sections that aren't shown (e.g. Monetary on a Non-Monetary LoA) are skipped. */
export function missingCustom(form, doc, values = {}, hiddenSections = []) {
  return (form?.fields || []).filter((f) => f.doc === doc && f.required && !hiddenSections.includes(f.section) && !s(values[f.tag])).map((f) => f.tag);
}

/* ---------------- templates ---------------- */
/** All {tags} in a .docx (document, headers, footers), with docxtemplater's #/^/ markers removed. */
export function templateTags(zip) {
  const tags = new Set();
  for (const name of Object.keys(zip.files)) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) continue;
    const text = zip.file(name).asText().replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '');
    for (const m of text.matchAll(/\{([#/^]?)([^{}]{1,60})\}/g)) tags.add(m[2].trim());
  }
  return tags;
}
