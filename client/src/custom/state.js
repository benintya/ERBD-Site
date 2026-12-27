// Fields and sections developers add to the forms. Developers edit a draft (waits in the floating panel);
// everyone else sees what's applied.
import { computed, ref, watch } from 'vue';
import { config, isDeveloper } from '../store.js';
import { stage, unstage, pendingOf, diffCount, cancelTick } from '../devChanges.js';
import { emptyCustomForm, slugTag, missingCustom } from '@shared/custom.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const applied = () => config.customForm || emptyCustomForm();
export const draft = ref(clone(applied()));
watch(() => config.customForm, () => { if (!pendingOf('customForm')) draft.value = clone(applied()); });
watch(cancelTick, () => { draft.value = clone(applied()); });
watch(draft, (d) => {
  const n = diffCount(applied(), d);
  if (n) stage({ key: 'customForm', kind: 'customForm', label: 'Added form fields & sections', count: n, payload: { form: clone(d) } });
  else unstage('customForm');
}, { deep: true });

export const shown = computed(() => (isDeveloper.value ? draft.value : applied()));
export const fieldsIn = (doc, sec) => shown.value.fields.filter((f) => f.doc === doc && f.section === sec);
export const sectionsOf = (doc) => shown.value.sections.filter((s) => s.doc === doc);
const rid = (p) => `${p}${Math.random().toString(36).slice(2, 8)}`;

export function addField(doc, section) {
  const used = new Set(draft.value.fields.filter((f) => f.doc === doc).map((f) => f.tag));
  let n = 1; while (used.has(`x_field_${n}`)) n++;
  const f = { id: rid('cf_'), doc, section, label: `New field ${n}`, type: 'text', required: false, options: [], tag: `x_field_${n}`, hint: '' };
  draft.value.fields.push(f);
  return f;
}
/** Renaming a field renames its blank too, until it's been applied (then the template already uses it). */
export function renameField(f, label) {
  const wasApplied = applied().fields.some((x) => x.id === f.id);
  f.label = label;
  if (!wasApplied) f.tag = slugTag(label) || f.tag;
}
export const removeField = (f) => { draft.value.fields = draft.value.fields.filter((x) => x.id !== f.id); };
export function addSection(doc) {
  const s = { id: rid('cs_'), doc, title: 'New section' };
  draft.value.sections.push(s);
  addField(doc, s.id);
}
export function removeSection(s) {
  draft.value.sections = draft.value.sections.filter((x) => x.id !== s.id);
  draft.value.fields = draft.value.fields.filter((f) => f.section !== s.id);
}
/** Required added fields left empty, as "custom.x_tag" (for the red marks). */
export const customMissing = (doc, values, hidden = []) => missingCustom(applied(), doc, values || {}, hidden).map((t) => `custom.${t}`);
