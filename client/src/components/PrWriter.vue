<script setup>
// One press release draft (a tab): the release on our letterhead in national's format (or plain, for others' slots),
// opening → body (text and photos) → quotes, a live preview, and sending it to the slot.
import { computed, inject, markRaw, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { renderAsync } from 'docx-preview';
import { api } from '../api.js';
import { user, userForServer, useLocal } from '../store.js';
import { textKeys } from '../textKeys.js';
import { waUrl } from '@shared/blog.js';

const props = defineProps({ active: Boolean, draftKey: String });
const emit = defineEmits(['title']);
const pr = inject('pr');
const slots = pr.slots; const contact = pr.contact;
// the release
const idDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const blank = () => ({ slotId: '', title: 'AIESEC in UI ', city: 'Depok', releaseDay: today(), place: '', eventDay: '', lead: '', body: '', photoLink: '', summary: '',
  contactName: user.value.fullName || user.value.name || '', contactRole: user.value.func ? `Staff ${user.value.func}` : '', contactDept: 'Public Relations', contactPhone: user.value.whatsapp || '', contactEmail: '',
  deadline: '', email: '' });
const r = useLocal(props.draftKey || 'prDraft', blank());
// this tab's draft is the one the slot cards pick for
const claim = () => { if (props.active) pr.current.value = r.value; };
onMounted(claim); onActivated(claim); watch(() => props.active, claim);
watch(() => r.value.title, (t) => emit('title', String(t || '').trim() === 'AIESEC in UI' ? '' : String(t || '').trim()), { immediate: true });
// “The rest” as blocks: paragraphs and photos in any order. Photos live only in this page (not in the saved draft).
const images = ref({}); // key → { blob, url }
const toBlocks = (body) => String(body || '').split(/\n*\[\[image \d+\]\]\n*/i).reduce((a, t, i) => (i ? [...a, { t: 'img', key: '', caption: '' }, { t: 'text', v: t }] : [{ t: 'text', v: t }]), []);
if (!Array.isArray(r.value.blocks)) r.value.blocks = toBlocks(r.value.body);
r.value.blocks = r.value.blocks.filter((b) => b.t === 'text' || images.value[b.key]); // photos don't survive a reload
if (!r.value.blocks.length) r.value.blocks = [{ t: 'text', v: '' }];
const blocks = computed(() => r.value.blocks);
const photos = computed(() => blocks.value.filter((b) => b.t === 'img' && images.value[b.key]));
const clean = (t) => String(t || '').replace(/^\n+/, '').replace(/\s+$/, ''); // keeps a leading tab (first-line indent)
const bodyText = computed(() => { let n = 0; return blocks.value.map((b) => (b.t === 'img' ? (images.value[b.key] ? `[[image ${++n}]]` : '') : clean(b.v))).filter(Boolean).join('\n\n'); });
// quotes from stakeholders, after the body
if (!Array.isArray(r.value.quotes)) r.value.quotes = [{ text: '', who: '', role: '' }];
if (r.value.spaceAfter === undefined) r.value.spaceAfter = true;
const addQuote = () => r.value.quotes.push({ text: '', who: '', role: '' });
const quoteList = computed(() => r.value.quotes.filter((q) => q.text.trim()).map((q) => ({ text: q.text.trim().replace(/^[“"]|[”"]$/g, ''), who: q.who.trim(), role: q.role.trim() })));
const photoNo = (b) => photos.value.indexOf(b) + 1;
function mergeTexts() { // two paragraphs blocks next to each other (after removing a photo) become one
  const out = [];
  for (const b of r.value.blocks) { const prev = out[out.length - 1]; if (b.t === 'text' && prev?.t === 'text') prev.v = [prev.v.trim(), b.v.trim()].filter(Boolean).join('\n\n'); else out.push(b); }
  r.value.blocks = out.length ? out : [{ t: 'text', v: '' }];
}
function addText(i) { r.value.blocks.splice(i + 1, 0, { t: 'text', v: '' }); }
function removeBlock(i) {
  const b = r.value.blocks[i];
  if (b.t === 'img' && images.value[b.key]) { URL.revokeObjectURL(images.value[b.key].url); delete images.value[b.key]; }
  r.value.blocks.splice(i, 1); mergeTexts();
}
const slot = computed(() => slots.value.find((s) => s.id === r.value.slotId));
const national = computed(() => !slot.value || !!slot.value.national);
const release = computed(() => ({ type: slot.value?.type || 'Press Release', title: r.value.title.trim(), city: r.value.city, releaseDate: idDate(r.value.releaseDay),
  dateline: r.value.place && r.value.eventDay ? `${r.value.place}, ${idDate(r.value.eventDay)}` : '', lead: clean(r.value.lead), body: bodyText.value, quotes: quoteList.value, spaceAfter: r.value.spaceAfter !== false, photoLink: r.value.photoLink.trim(),
  summary: r.value.summary.trim(), contactName: r.value.contactName, contactRole: r.value.contactRole, contactDept: r.value.contactDept, contactPhone: r.value.contactPhone, contactEmail: r.value.contactEmail }));
const words = computed(() => `${r.value.lead} ${quoteList.value.map((q) => q.text).join(' ')} ${bodyText.value.replace(/\[\[image \d+\]\]/gi, '')}`.trim().split(/\s+/).filter(Boolean).length);
const quotes = computed(() => (`${r.value.lead}\n${bodyText.value}`.match(/[“"][^”"]{8,}[”"]/g) || []).length + quoteList.value.length);
const busy = ref(false); const msg = ref(null); const sent = ref(null); const copied = ref('');
// a photo after block i
let imgSeq = 0;
async function addImage(i, e) {
  const file = e.target.files?.[0]; e.target.value = '';
  if (!file || photos.value.length >= 4) return;
  const url = URL.createObjectURL(file);
  const img = await new Promise((res) => { const x = new Image(); x.onload = () => res(x); x.onerror = () => res(null); x.src = url; });
  if (!img) { msg.value = { ok: false, text: `Can’t read ${file.name}. Use JPG or PNG.` }; return; }
  const sc = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * sc), height: Math.round(img.height * sc) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
  const key = `p${Date.now()}_${++imgSeq}`;
  images.value[key] = markRaw({ blob, url });
  r.value.blocks.splice(i + 1, 0, { t: 'img', key, caption: '' });
}
const form = (extra) => {
  const fd = new FormData();
  fd.append('payload', JSON.stringify({ release: release.value, slotId: r.value.slotId, captions: photos.value.map((b) => b.caption), ...extra }));
  photos.value.forEach((b, i) => fd.append('images', images.value[b.key].blob, `photo${i + 1}.jpg`));
  return fd;
};
// live preview (the real document, made by the server, drawn here)
const pv = ref(null); const pvBusy = ref(false); const pvErr = ref(''); const pvOn = ref(true);
let pvTimer; let pvSeq = 0;
async function drawPreview() {
  if (!pvOn.value || !pv.value) return;
  const id = ++pvSeq; pvBusy.value = true;
  try {
    const res = await api('/press-release', { body: form({ mode: 'preview' }), json: false });
    const tmp = document.createElement('div');
    await renderAsync(await res.blob(), tmp, tmp, { className: 'docx', inWrapper: true, breakPages: true, renderHeaders: true, renderFooters: true, useBase64URL: true });
    if (id !== pvSeq || !pv.value) return;
    pv.value.replaceChildren(...tmp.childNodes); pvErr.value = ''; fitPv();
  } catch (e) { if (id === pvSeq) pvErr.value = e.message; } finally { if (id === pvSeq) pvBusy.value = false; }
}
watch(() => [JSON.stringify(release.value), r.value.slotId, photos.value.map((b) => b.caption).join('|'), pvOn.value, props.active], () => {
  clearTimeout(pvTimer); if (props.active) pvTimer = setTimeout(drawPreview, 700);
}, { immediate: true });
// the A4 page fills the preview's width, like the LoA preview
function fitPv() {
  const box = pv.value, wrap = box?.querySelector('.docx-wrapper'), sheet = wrap?.querySelector('section');
  if (!box || !wrap || !sheet) return;
  wrap.style.zoom = 1;
  const z = Math.min(1.2, (box.clientWidth - 16) / sheet.offsetWidth);
  wrap.style.zoom = String(Math.max(0.3, z));
}
let pvRo;
watch(pv, (el) => { pvRo?.disconnect(); if (el && typeof ResizeObserver !== 'undefined') { pvRo = new ResizeObserver(fitPv); pvRo.observe(el); } }, { immediate: true });
onBeforeUnmount(() => { clearTimeout(pvTimer); pvRo?.disconnect(); });
async function downloadDoc() {
  msg.value = null;
  try {
    const res = await api('/press-release', { body: form({ mode: 'download' }), json: false });
    const name = decodeURIComponent((res.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/)?.[1] || 'press-release.docx');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { msg.value = { ok: false, text: e.message }; }
}
async function sendIt() {
  msg.value = null; busy.value = true;
  try {
    const out = await api('/press-release', { body: form({ slotId: r.value.slotId, deadline: r.value.deadline, email: r.value.email, user: userForServer() }) });
    sent.value = out;
    msg.value = out.dev ? { ok: true, text: 'Development mode: nothing was saved or sent.' } : { ok: true, text: 'Saved as a Google Doc (editor access on).' + (out.tracker?.ok ? ' It’s in national’s Press Release Request tab as “Ready to Check”.' : out.tracker ? ` Couldn’t add it to national’s tab: ${out.tracker.error}` : '') };
    pr.reload();
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
async function copy(k, v) { await navigator.clipboard?.writeText(v); copied.value = k; setTimeout(() => { if (copied.value === k) copied.value = ''; }, 1500); }
const lineUrl = (id) => `https://line.me/R/ti/p/~${encodeURIComponent(String(id || '').replace(/^@/, ''))}`;
</script>

<template>
  <div class="pr-split" :class="{ nopv: !pvOn }">
    <div class="card" data-sec="pr-write">
      <div class="tr-head"><h2>Write the {{ slot?.type === 'Article' ? 'article' : 'press release' }}</h2>
        <button type="button" class="btn ghost small" id="prPvToggle" @click="pvOn = !pvOn">{{ pvOn ? 'Hide preview' : 'Show preview' }}</button></div>
      <p class="sub">{{ national ? 'National’s format on our letterhead. 5W+1H, 550–1,000 words, 1–2 quotes (in Indonesian; foreign speakers may stay in English, in italics), at least one photo.' : 'On our letterhead, as you write it.' }}</p>
      <div class="grid">
        <div class="full"><label>Title <span class="req">*</span> <span class="opt" v-if="national">({{ r.title.trim().length }}/75, starts with “AIESEC in UI”)</span></label><input v-model="r.title" id="prTitle" maxlength="90" placeholder="AIESEC in UI dan Manulife Indonesia Dorong Pemuda Bijak Finansial"></div>
        <div><label>City (release)</label><input v-model="r.city"></div>
        <div><label>Release date</label><input v-model="r.releaseDay" type="date"></div>
        <div><label>Where the event was <span class="req">*</span></label><input v-model="r.place" id="prPlace" placeholder="Tangerang Selatan"></div>
        <div><label>Event date <span class="req">*</span></label><input v-model="r.eventDay" type="date" id="prEventDay"></div>
        <div class="full"><label>Opening paragraph <span class="opt">(after “{{ release.dateline || 'Place, date' }} -”)</span></label> <textarea v-model="r.lead" id="prLead" rows="3" @keydown="textKeys" placeholder="What happened, who, when, where, why and how, in two or three sentences." /></div>
        <div class="full"><div class="pr-body-head"><label>Body <span class="req">*</span> <span class="opt">(paragraphs and photos, in any order; Tab indents, “1. ” starts a numbered list)</span></label>
            <button type="button" class="pr-tool" id="prSpacing" :aria-pressed="r.spaceAfter !== false" @click="r.spaceAfter = r.spaceAfter === false" :title="r.spaceAfter !== false ? 'Remove the space after each paragraph' : 'Add a space after each paragraph'">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 6h10M10 10h10M10 14h10M10 18h10" /><path v-if="r.spaceAfter !== false" d="M5 4v6M3 8l2 2 2-2M5 20v-6M3 16l2-2 2 2" /><path v-else d="M5 10V4M3 6l2-2 2 2M5 14v6M3 18l2 2 2-2" /></svg>
              {{ r.spaceAfter !== false ? 'Remove space after paragraph' : 'Add space after paragraph' }}</button></div>
          <div class="pr-blocks" id="prBlocks">
            <template v-for="(b, i) in blocks" :key="b.t === 'img' ? b.key : `t${i}`">
              <div v-if="b.t === 'text'" class="pr-block text">
                <textarea v-model="b.v" :id="i === 0 ? 'prBody' : undefined" class="pr-text" :class="{ tight: r.spaceAfter === false }" :rows="i === 0 ? 8 : 4" :placeholder="i === 0 ? 'What happened at the event, step by step…' : 'More text…'" @keydown="textKeys" />
                <button v-if="blocks.length > 1" type="button" class="x pr-bx" title="Remove this text" @click="removeBlock(i)">×</button></div>
              <div v-else class="pr-block img pr-photo">
                <img :src="images[b.key].url" :alt="`Photo ${photoNo(b)}`"><span class="pr-pno">Photo {{ photoNo(b) }}</span>
                <input v-model="b.caption" :placeholder="`Caption, e.g. Peserta ${r.place || 'acara'} berfoto bersama (optional)`">
                <button type="button" class="x" title="Remove this photo" @click="removeBlock(i)">×</button></div>
              <div class="pr-ins">
                <button v-if="b.t === 'img' || i === blocks.length - 1" type="button" class="pr-add-btn" @click="addText(i)">+ Text</button>
                <label class="pr-add-btn" :class="{ disabled: photos.length >= 4 }">+ Photo<input type="file" accept="image/*" class="sr-only pr-image" :id="i === 0 ? 'prImage' : undefined" :disabled="photos.length >= 4" @change="addImage(i, $event)"></label>
              </div>
            </template>
          </div>
 <div class="pr-quotes" id="prQuotes"><label>Quotes from stakeholders <span class="opt">(1–2, after the body; in Indonesian, a foreign speaker may stay in English)</span></label>
            <div v-for="(q, i) in r.quotes" :key="i" class="pr-quote">
              <span class="pr-qmark" aria-hidden="true">“</span>
              <textarea v-model="q.text" rows="2" class="pr-qtext" placeholder="Kami ingin pemuda ikut menjaga lingkungan sekitar mereka." @keydown="textKeys" />
              <input v-model="q.who" class="pr-qwho" placeholder="Who said it, e.g. Benintya Farrel">
              <input v-model="q.role" class="pr-qrole" placeholder="Their role, e.g. VP of External Relations AIESEC in UI">
              <button v-if="r.quotes.length > 1" type="button" class="x" title="Remove this quote" @click="r.quotes.splice(i, 1)">×</button>
            </div>
            <button v-if="r.quotes.length < 4" type="button" class="pr-add-btn" id="prAddQuote" @click="addQuote">+ Quote</button>
          </div>
          <span class="hint" id="prCount" :class="{ 'err-hint': national && words && (words < 550 || words > 1000) }">{{ words }} words · {{ quotes }} quote{{ quotes === 1 ? '' : 's' }} · {{ photos.length }}/4 photos</span></div>
        <template v-if="national">
        <div class="full"><label>Photo link <span class="req">*</span></label><input v-model="r.photoLink" id="prPhoto" placeholder="https://drive.google.com/… (editor access; each photo max 1 MB, 16:9, JPG or PNG)"></div>
        <div class="full"><label>Short description <span class="req">*</span> <span class="opt">({{ r.summary.length }}/120)</span></label><input v-model="r.summary" id="prSummary" maxlength="140" placeholder="Key points of the release, with its main keywords."></div>
        <div><label>Contact person <span class="req">*</span></label><input v-model="r.contactName" id="prContact"></div>
        <div><label>Their role</label><input v-model="r.contactRole" placeholder="Staff Public Relations"></div>
        <div><label>Phone <span class="req">*</span></label><input v-model="r.contactPhone" id="prPhone" placeholder="+62 8…"></div>
        <div><label>Email <span class="req">*</span></label><input v-model="r.contactEmail" id="prContactEmail"></div>
        </template>
      </div>
      <p v-if="!national" class="hint pr-plain">This slot isn’t national’s, so the release is just your text on our letterhead (no Deskripsi Singkat, Tentang Kami or contact section).</p>
      <h3 class="list-title" style="margin-top:16px">Request</h3>
      <div class="grid">
        <div><label>Request deadline <span class="req">*</span></label><input v-model="r.deadline" type="date" id="prDeadline"></div>
        <div><label>Your email <span class="req">*</span> <span class="opt">(for national’s tracker)</span></label><input v-model="r.email" id="prEmail" placeholder="you@aiesec.net"></div>
      </div>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="prMsg">{{ msg.text }}</div>
      <div class="actions pr-actions">
        <button type="button" class="btn ghost" id="prDownload" @click="downloadDoc">Download (.docx)</button>
        <button type="button" class="btn" id="prSend" :disabled="busy || !slot" @click="sendIt">{{ busy ? 'Sending…' : slot ? `Request the ${slot.media} slot` : 'Pick a slot first' }}</button>
      </div>
      <div v-if="sent && !sent.dev" class="pr-done" id="prDone">
        <div class="drive-row"><a :href="sent.docUrl" target="_blank" rel="noopener" class="linkish" id="prDocLink">Open the Google Doc ↗</a>
          <button type="button" class="btn ghost small" @click="copy('doc', sent.docUrl)">{{ copied === 'doc' ? 'Copied ✓' : 'Copy doc link' }}</button></div>
        <p v-for="w in sent.warnings" :key="w" class="hint err-hint">{{ w }}</p>
        <h3 class="list-title">{{ slot?.national ? `Contact national to confirm (Kak ${sent.to.name})` : `Contact the slot’s PIC (${sent.to.name})` }}</h3>
        <textarea v-model="sent.message" class="line-msg" rows="5" id="prLine" />
        <div class="actions">
          <button type="button" class="btn blue" id="prCopyLine" @click="copy('line', sent.message)">{{ copied === 'line' ? 'Copied ✓' : 'Copy message' }}</button>
          <a v-if="sent.to.line" :href="lineUrl(sent.to.line)" target="_blank" rel="noopener" class="btn ghost" id="prOpenLine">Open LINE ({{ sent.to.line }}) ↗</a>
          <a :href="waUrl(sent.to.wa, sent.message)" target="_blank" rel="noopener" class="btn ghost wa-btn" id="prOpenWa">{{ sent.to.wa ? 'Open WhatsApp ↗' : 'Share on WhatsApp ↗' }}</a>
        </div>
      </div>
    </div>

    <div v-if="pvOn" class="card pr-preview" id="prPreview"><div class="tr-head"><h2>Preview</h2><span class="hint">{{ pvBusy ? 'Updating…' : '' }}</span></div>
      <div v-if="pvErr" class="msg err">{{ pvErr }}</div><div ref="pv" class="pr-pv-page" /></div>
    </div>
</template>
