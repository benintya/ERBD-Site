<script setup>
// Fill in a custom request section: the fields its maker chose; uploads go to Drive. Then a ready message (LINE / WhatsApp).
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, userForServer, useLocal } from '../store.js';
import { textKeys } from '../textKeys.js';
import { UPLOAD_TYPES, sectionMissing } from '@shared/sections.js';
import { waUrl, lineUrl } from '@shared/blog.js';
const props = defineProps({ section: Object, requests: Array });
const emit = defineEmits(['edit', 'sent']);
const values = useLocal(`sec.${props.section.id}`, {});
const files = ref({}); // field id → [File]
watch(() => props.section.id, () => { files.value = {}; sent.value = null; prevSent.value = null; tried.value = false; });
const root = ref(null);
const lastSent = ref(null); // put back in the form with “Back to what I sent”
const prevSent = ref(null); // “Back to the confirmation”
function backToDraft() { prevSent.value = sent.value; values.value = lastSent.value.values; files.value = lastSent.value.files; sent.value = null; }
const tried = ref(false); const busy = ref(false); const msg = ref(null); const sent = ref(null); const copied = ref(false);
const miss = computed(() => sectionMissing(props.section, values.value, Object.fromEntries(Object.entries(files.value).map(([k, v]) => [k, v.map((x) => x.name)]))));
const bad = (f) => tried.value && miss.value.includes(f.label);
const LIMIT = 4 * 1024 * 1024; // what one request to the site can carry
const total = computed(() => Object.values(files.value).flat().reduce((a, x) => a + x.size, 0));
async function shrink(file) { // pictures are made smaller so more fit
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 600 * 1024) return file;
  const url = URL.createObjectURL(file);
  const img = await new Promise((r) => { const x = new Image(); x.onload = () => r(x); x.onerror = () => r(null); x.src = url; }); URL.revokeObjectURL(url);
  if (!img) return file;
  const sc = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * sc), height: Math.round(img.height * sc) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
}
async function pick(f, e) {
  const list = [...(e.target.files || [])]; e.target.value = '';
  const out = [];
  for (const x of list) { if (f.type === 'image' && !x.type.startsWith('image/')) { msg.value = { ok: false, text: `${x.name} isn’t a picture.` }; continue; } out.push(await shrink(x)); }
  files.value = { ...files.value, [f.id]: [...(files.value[f.id] || []), ...out].slice(0, 6) };
}
const dropFile = (f, i) => { const l = [...files.value[f.id]]; l.splice(i, 1); files.value = { ...files.value, [f.id]: l }; };
async function submit() {
  tried.value = true; msg.value = null;
  if (miss.value.length) { msg.value = { ok: false, text: `Fill in ${miss.value.join(', ')}.` }; await nextTick(); const el = root.value?.querySelector('.bad'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); (el?.matches('input, textarea, select') ? el : el?.querySelector('input, textarea, select'))?.focus({ preventScroll: true }); return; }
  if (total.value > LIMIT) { msg.value = { ok: false, text: 'The uploads are too big together (4 MB at most). Share a Drive link in a Link field instead.' }; return; }
  busy.value = true;
  try {
    const fd = new FormData(); fd.append('payload', JSON.stringify({ values: values.value, user: userForServer() }));
    for (const [k, l] of Object.entries(files.value)) for (const x of l) fd.append(`f_${k}`, x, x.name);
    const r = await api(`/sections/${props.section.id}/submit`, { body: fd });
    if (r.dev) { msg.value = { ok: true, text: 'Development mode: nothing was saved or sent.' }; return; }
    lastSent.value = { values: JSON.parse(JSON.stringify(values.value)), files: { ...files.value } }; sent.value = r; prevSent.value = null; values.value = {}; files.value = {}; tried.value = false; emit('sent');
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
async function copy() { await navigator.clipboard?.writeText(sent.value.message); copied.value = true; setTimeout(() => { copied.value = false; }, 1500); }
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
void user;
</script>
<template>
  <div ref="root" class="card sec-form" :id="`secForm_${section.area}`" :data-section="section.id">
    <template v-if="sent">
      <h2>Request added ✓</h2>
      <div class="actions"><a :href="sent.docUrl" target="_blank" rel="noopener" class="btn blue" id="secDocLink">Open the request doc ↗</a></div>
      <div class="msg warn" style="margin-top:14px"><b>Now tell {{ sent.to.name ? `Kak ${sent.to.name}` : 'the PIC' }}.</b> Here’s a message you can change before copying:</div>
      <textarea v-model="sent.message" class="line-msg" rows="7" id="secLine" />
      <div class="actions"><button type="button" class="btn" id="secCopy" @click="copy">{{ copied ? 'Copied ✓' : 'Copy message' }}</button>
        <a v-if="sent.to.line" :href="lineUrl(sent.to.line)" target="_blank" rel="noopener" class="btn ghost" id="secOpenLine">Open LINE ({{ sent.to.line }}) ↗</a>
        <a :href="waUrl(sent.to.wa, sent.message)" target="_blank" rel="noopener" class="btn ghost wa-btn" id="secOpenWa">{{ sent.to.wa ? 'Open WhatsApp ↗' : 'Share on WhatsApp ↗' }}</a>
        <button v-if="lastSent" type="button" class="btn ghost" id="secBack" @click="backToDraft">← Back to what I sent</button>
        <button type="button" class="btn ghost" id="secAnother" @click="sent = null">New request</button></div>
    </template>
    <template v-else>
      <div v-if="prevSent" class="back-draft"><button type="button" class="btn ghost small" id="secFwd" @click="sent = prevSent; prevSent = null">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
      <div class="tr-head"><h2>{{ section.name }}</h2><button type="button" class="btn ghost small" id="secEdit" @click="emit('edit')">Edit section</button></div>
      <p v-if="section.desc" class="sub">{{ section.desc }}</p>
      <div class="grid">
        <div v-for="f in section.fields" :key="f.id" :class="{ full: ['long', 'bullets', 'image', 'file'].includes(f.type) }" :data-field="f.id">
          <label>{{ f.label }} <span v-if="f.required" class="req">*</span> <span v-if="f.hint" class="opt">({{ f.hint }})</span></label>
          <textarea v-if="f.type === 'long' || f.type === 'bullets'" v-model="values[f.id]" :rows="f.type === 'long' ? 4 : 3" :class="{ bad: bad(f) }" :placeholder="f.type === 'bullets' ? 'One point per line' : ''" @keydown="textKeys" />
          <select v-else-if="f.type === 'choice'" v-model="values[f.id]" :class="{ bad: bad(f) }"><option :value="undefined" disabled>Choose</option><option v-for="o in f.options" :key="o">{{ o }}</option></select>
          <div v-else-if="UPLOAD_TYPES.includes(f.type)" class="sec-files" :class="{ bad: bad(f) }">
            <div v-for="(x, i) in files[f.id] || []" :key="i" class="sec-file"><span>{{ x.name }}</span><span class="hint">{{ kb(x.size) }}</span><button type="button" class="x" @click="dropFile(f, i)">×</button></div>
            <label class="pr-add-btn">+ {{ f.type === 'image' ? 'Image' : 'File' }}<input type="file" class="sr-only" multiple :accept="f.type === 'image' ? 'image/*' : undefined" @change="pick(f, $event)"></label>
          </div>
          <input v-else v-model="values[f.id]" :type="f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : f.type === 'link' ? 'url' : 'text'" :class="{ bad: bad(f) }" :placeholder="f.type === 'link' ? 'https://…' : ''">
        </div>
      </div>
      <p v-if="total" class="hint">Uploads: {{ kb(total) }} of 4 MB. They’re saved in Drive and linked in the doc.</p>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="secMsg">{{ msg.text }}</div>
      <div class="actions"><button type="button" class="btn" id="secSend" :disabled="busy" @click="submit">{{ busy ? 'Sending…' : 'Send request' }}</button></div>
    </template>
    <template v-if="requests?.length">
      <h3 class="list-title" style="margin-top:18px">Recent {{ section.name }} requests</h3>
      <div v-for="r in requests" :key="r.id" class="sec-req"><a :href="r.docUrl" target="_blank" rel="noopener">{{ r.title }}</a><span class="hint">{{ r.by }}{{ r.dept ? ` (${r.dept})` : '' }} · {{ when(r.at) }}</span>
        <p class="sec-notes">{{ r.notes }}</p></div>
    </template>
  </div>
</template>
