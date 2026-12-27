<script setup>
import { config } from '../store.js';
// Live preview: fills the same FGL template the server uses (docxtemplater, in the browser) and draws the
// resulting .docx with docx-preview, so fonts, sizes, headings, tables and spacing are the real ones.
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { renderAsync } from 'docx-preview';
import { renderDocx, insertPhotos } from '@shared/docx.js';
import { decorate } from '../preview/marks.js';
import { registerWordFonts } from '../preview/fonts.js';

registerWordFonts();

const props = defineProps({
  template: { type: String, required: true }, // loa_monetary | loa_nonmonetary | mom
  build: { type: Function, required: true },  // () => template data (may throw)
  photos: { type: Array, default: () => [] }, // [{ bytes, ext, w, h }]
  deps: { default: null },                     // anything whose change should re-render
});

// docx-preview writes global CSS named after `className`; a unique name per preview keeps the LoA and MoM
// previews (both mounted) from overriding each other's fonts and list numbering.
let instances = 0;
const cls = `dx${++instances}${Math.random().toString(36).slice(2, 6)}`;
const templates = new Map();
// Keyed by the version in use, so a developer's new template shows up without a reload.
const getTemplate = (name) => {
  const v = config.templates?.[name] || 'builtin';
  const key = `${name}@${v}`;
  if (!templates.has(key)) {
    templates.set(key, fetch(`/api/templates/${name}?v=${encodeURIComponent(v)}`, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error(`Template ${name}: ${r.status}`); return r.arrayBuffer(); })
      .catch((e) => { templates.delete(key); throw e; }));
  }
  return templates.get(key);
};

const host = ref(null);   // scroll container
const page = ref(null);   // where the document goes
const zoom = ref(1);
const status = ref('Loading the template…');
const problem = ref('');
let seq = 0; let timer;

async function draw() {
  const id = ++seq;
  let data;
  try { data = props.build(); problem.value = ''; } catch (e) { problem.value = e.message; return; }
  try {
    const bytes = await getTemplate(props.template);
    let zip = renderDocx(bytes, data);
    if (props.photos.length) zip = insertPhotos(zip, props.photos);
    previewFixups(zip);
    const blob = zip.generate({ type: 'blob' });
    const tmp = document.createElement('div');
    await renderAsync(blob, tmp, tmp, {
      className: cls, inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, ignoreFonts: false,
      renderHeaders: true, renderFooters: true, experimental: true, useBase64URL: true,
    });
    if (id !== seq) return; // a newer render started
    decorate(tmp);
    const keep = host.value.scrollTop;
    page.value.replaceChildren(...tmp.childNodes);
    status.value = '';
    await nextTick();
    host.value.scrollTop = keep;
    fit();
    const mark = focusTarget(page.value);
    if (mark) {
      const top = mark.getBoundingClientRect().top - host.value.getBoundingClientRect().top + host.value.scrollTop - host.value.clientHeight / 3;
      host.value.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  } catch (e) { if (id === seq) problem.value = `Preview unavailable: ${e.message}`; }
}
/** Where to scroll: the field being edited if it's marked, else the page holding most of the section's marks
 *  (a section can also touch page 1, e.g. the note taker's name on the MoM cover). */
function focusTarget(root) {
  const active = root.querySelector('.pv-active');
  if (active) return active;
  const marks = [...root.querySelectorAll('.pv-focus')];
  if (marks.length < 2) return marks[0] || null;
  const pages = new Map();
  for (const m of marks) {
    const pg = m.closest('section') || root;
    pages.set(pg, [...(pages.get(pg) || []), m]);
  }
  return [...pages.values()].sort((a, b) => b.length - a.length)[0][0];
}
/** Layout tweaks for docx-preview only (never in the download): floating pictures with text wrapping
 *  (the MoM cover logo sits in the page corner with a negative offset) are drawn as "in front of text",
 *  which docx-preview places at the right spot instead of pushing the page content down. */
function previewFixups(zip) {
  const f = zip.file('word/document.xml');
  let xml = f.asText();
  xml = xml.replace(/<wp:anchor\b[\s\S]*?<\/wp:anchor>/g, (a) => a.replace(/<wp:wrap(?:Square|Tight|Through|TopAndBottom)\b[^>]*?(?:\/>|>[\s\S]*?<\/wp:wrap(?:Square|Tight|Through|TopAndBottom)>)/, '<wp:wrapNone/>'));
  zip.file('word/document.xml', xml);
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(draw, 350); };
watch(() => [props.template, props.photos, props.deps, config.templates?.[props.template]], schedule, { deep: true });

/* scale the A4 page to the panel width */
function fit() {
  const w = host.value?.clientWidth || 0;
  const sheet = page.value?.querySelector('section');
  const pw = sheet?.offsetWidth || 794;
  zoom.value = w ? Math.min(1, (w - 24) / pw) : 1;
}
let ro;
onMounted(() => { ro = new ResizeObserver(fit); ro.observe(host.value); draw(); });
onBeforeUnmount(() => { ro?.disconnect(); clearTimeout(timer); });
</script>

<template>
  <div class="pv">
    <div v-if="problem" class="pv-msg">{{ problem }}</div>
    <div ref="host" class="pv-host">
      <div v-if="status" class="pv-status">{{ status }}</div>
      <div ref="page" class="pv-page" :style="{ zoom }" />
    </div>
  </div>
</template>
