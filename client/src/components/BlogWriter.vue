<script setup>
// One blog article draft (a tab), in the SEO guideline's shape: interactive title, meta description, keywords,
// an opening paragraph with the date, then subheadings, paragraphs, lists, quotes and captioned photos;
// categories, local chapter and a cover. Sent as a Google Doc to the day's blog PIC.
import { computed, inject, markRaw, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, userForServer, useLocal } from '../store.js';
import { textKeys } from '../textKeys.js';
import { BLOG_CATEGORIES, BLOG_CHAPTER, BLOCK_KINDS, blogHtml, checkBlog, keywordList, slugify, lineUrl, waUrl, scheduleText, DAY_NAMES } from '@shared/blog.js';

const props = defineProps({ active: Boolean, draftKey: String });
const emit = defineEmits(['title']);
const blog = inject('blog');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const blank = () => ({ title: '', meta: '', keywords: '', slug: '', city: 'Depok', day: today(), opening: '', author: user.value.fullName || user.value.name || '',
  categories: [], chapter: BLOG_CHAPTER, coverCaption: '', coverSource: '', blocks: [{ t: 'h2', v: '' }, { t: 'p', v: '' }] });
const a = useLocal(props.draftKey || 'blogDraft', blank());
if (!Array.isArray(a.value.blocks)) a.value.blocks = blank().blocks;
watch(() => a.value.title, (t) => emit('title', String(t || '').trim()), { immediate: true });
// photos live only in this page (not in the saved draft)
const images = ref({}); const cover = ref(null);
a.value.blocks = a.value.blocks.filter((b) => b.t !== 'img' || images.value[b.key]);
const photos = computed(() => a.value.blocks.filter((b) => b.t === 'img' && images.value[b.key]));
const article = computed(() => ({ ...a.value, cover: !!cover.value }));
const check = computed(() => checkBlog(article.value, photos.value.length + (cover.value ? 1 : 0)));
const kw = computed(() => keywordList(a.value));
watch(() => check.value.errors.length, (n) => { if (!n && msg.value && !msg.value.ok) msg.value = null; });
const autoSlug = computed(() => slugify(kw.value[0] || a.value.title));
let seq = 0;
async function shrink(file) {
  const url0 = URL.createObjectURL(file);
  const img = await new Promise((res) => { const x = new Image(); x.onload = () => res(x); x.onerror = () => res(null); x.src = url0; });
  URL.revokeObjectURL(url0);
  if (!img) return null;
  const sc = Math.min(1, 1600 / Math.max(img.width, img.height)); // small files load faster (the guideline asks for it)
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * sc), height: Math.round(img.height * sc) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.84));
  return markRaw({ blob, url: URL.createObjectURL(blob) });
}
const msg = ref(null);
async function setCover(e) { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const x = await shrink(f); if (!x) { msg.value = { ok: false, text: `Can’t read ${f.name}. Use JPG or PNG.` }; return; } if (cover.value) URL.revokeObjectURL(cover.value.url); cover.value = x; }
function addBlock(i, t) { a.value.blocks.splice(i + 1, 0, t === 'quote' ? { t, v: '', who: '' } : { t, v: '' }); }
async function addPhoto(i, e) {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f || photos.value.length >= 8) return;
  const x = await shrink(f); if (!x) { msg.value = { ok: false, text: `Can’t read ${f.name}. Use JPG or PNG.` }; return; }
  const key = `b${Date.now()}_${++seq}`; images.value[key] = x;
  a.value.blocks.splice(i + 1, 0, { t: 'img', key, caption: '', source: '', alt: '' });
}
function removeBlock(i) { const b = a.value.blocks[i]; if (b.t === 'img' && images.value[b.key]) { URL.revokeObjectURL(images.value[b.key].url); delete images.value[b.key]; } a.value.blocks.splice(i, 1); }
function moveBlock(i, d) { const j = i + d, l = a.value.blocks; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; }
function toggleCat(c) { const l = a.value.categories; const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); else if (l.length < 2) l.push(c); }
const otherCat = ref('');
function addOtherCat() { const c = otherCat.value.trim(); if (c && !a.value.categories.includes(c) && a.value.categories.length < 2) a.value.categories.push(c); otherCat.value = ''; }
onBeforeUnmount(() => { ro2?.disconnect(); Object.values(images.value).forEach((x) => URL.revokeObjectURL(x.url)); if (cover.value) URL.revokeObjectURL(cover.value.url); });
// live preview, the same HTML the Google Doc is made from
const pvOn = ref(true);
const preview = computed(() => {
  let n = 0; const urls = photos.value.map((b) => images.value[b.key].url);
  const html = blogHtml({ ...article.value, slug: a.value.slug || autoSlug.value, blocks: a.value.blocks.map((b) => (b.t === 'img' ? { ...b } : b)) }, (i) => (i === 0 ? cover.value?.url || '' : urls[i - 1] || ''));
  void n; return html.replace(/^[\s\S]*<body>/, '').replace(/<\/body>[\s\S]*$/, '');
});
// the preview as real A4 pages (210 × 297 mm, 2.5 cm margins, 11 pt text), not one endless page
const pvHost = ref(null); const pages = ref([]); const pw = ref(560);
async function paginate() {
  await nextTick(); const host = pvHost.value; if (!host) return;
  const W = Math.max(320, Math.min(640, host.clientWidth || 560)); pw.value = W;
  const pad = W * 0.12, innerW = W - 2 * pad, innerH = W * 1.4142 - 2 * pad;
  const m = document.createElement('div'); m.className = 'blog-pv a4';
  m.style.cssText = `position:absolute;left:-9999px;top:0;visibility:hidden;width:${innerW}px;font-size:${W * 0.0185}px`;
  m.innerHTML = preview.value; host.appendChild(m);
  const out = [[]]; let used = 0;
  for (const k of [...m.children]) {
    const cs = getComputedStyle(k); const hgt = k.getBoundingClientRect().height + parseFloat(cs.marginTop || 0) + parseFloat(cs.marginBottom || 0);
    if (used + hgt > innerH && out[out.length - 1].length) { out.push([]); used = 0; }
    out[out.length - 1].push(k.outerHTML); used += hgt;
  }
  m.remove(); pages.value = out.map((a) => a.join(''));
}
watch([preview, pvOn], paginate, { immediate: true });
let ro2 = null;
watch(pvHost, (el) => { ro2?.disconnect(); if (el && typeof ResizeObserver !== 'undefined') { ro2 = new ResizeObserver(() => paginate()); ro2.observe(el); } });
// send
const busy = ref(false); const sent = ref(null); const copied = ref(''); const tried = ref(false);
async function sendIt() {
  tried.value = true; msg.value = null;
  if (check.value.errors.length) { msg.value = { ok: false, text: check.value.errors[0] }; return; }
  busy.value = true;
  try {
    const fd = new FormData();
    fd.append('payload', JSON.stringify({ article: { ...article.value, slug: a.value.slug || autoSlug.value }, user: userForServer() }));
    if (cover.value) fd.append('images', cover.value.blob, 'cover.jpg');
    photos.value.forEach((b, i) => fd.append('images', images.value[b.key].blob, `photo${i + 1}.jpg`));
    const out = await api('/blog', { body: fd });
    sent.value = out;
    msg.value = out.dev ? { ok: true, text: 'Development mode: nothing was saved or sent.' } : { ok: true, text: 'Saved as a Google Doc (editor access on), with the photos in the same Drive folder.' };
    blog.reload();
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
async function copy(k, v) { await navigator.clipboard?.writeText(v); copied.value = k; setTimeout(() => { if (copied.value === k) copied.value = ''; }, 1500); }
const kindLabel = Object.fromEntries(BLOCK_KINDS);
</script>

<template>
  <div class="pr-split" :class="{ nopv: !pvOn }">
    <div class="card" data-sec="blog-write">
      <div class="tr-head"><h2>Write the blog article</h2>
        <button type="button" class="btn ghost small" id="blogPvToggle" @click="pvOn = !pvOn">{{ pvOn ? 'Hide preview' : 'Show preview' }}</button></div>
      <p class="sub">For the AIESEC blog (admin.aiesec.or.id → News), following national’s SEO guideline. National’s marketing team checks it, then it’s posted as a draft.</p>
      <div class="grid">
        <div class="full"><label>Title <span class="req">*</span> <span class="opt">(interactive: makes people want to click)</span></label><input v-model="a.title" id="blogTitle" maxlength="140" :class="{ bad: tried && !a.title.trim() }" placeholder="5 Ways Volunteering Abroad Builds Your Leadership"></div>
        <div class="full"><label>Meta description <span class="req">*</span> <span class="opt">(1–2 sentences shown under the title on Google · {{ a.meta.length }}/160)</span></label><textarea v-model="a.meta" id="blogMeta" rows="2" maxlength="300" :class="{ bad: tried && !a.meta.trim() }" placeholder="A short summary of the article, with its main keyword." /></div>
        <div><label>Keywords <span class="req">*</span></label><input v-model="a.keywords" id="blogKeywords" :class="{ bad: tried && !kw.length }" placeholder="volunteering abroad, leadership, AIESEC"><span class="field-note">The first is the main one; separate them with commas.</span></div>
        <div><label>URL (slug)</label><input v-model="a.slug" id="blogSlug" :placeholder="autoSlug || 'made from the main keyword'"></div>
        <div><label>City <span class="req">*</span></label><input v-model="a.city" id="blogCity" :class="{ bad: tried && !a.city }"></div>
        <div><label>Date <span class="req">*</span></label><input v-model="a.day" type="date" id="blogDay" :class="{ bad: tried && !a.day }"></div>
        <div class="full"><label>Opening paragraph <span class="req">*</span> <span class="opt">(starts “{{ a.city || 'City' }}, date -”; say why this article matters)</span></label>
          <textarea v-model="a.opening" id="blogOpening" rows="3" :class="{ bad: tried && !a.opening.trim() }" @keydown="textKeys" placeholder="What this article is about, and why it matters to the reader." /></div>
      </div>

      <h3 class="list-title">Content <span class="opt">(subheadings, paragraphs, lists, quotes and photos, in any order; [words](https://…) makes a link)</span></h3>
      <div class="blog-blocks" id="blogBlocks">
        <div v-for="(b, i) in a.blocks" :key="b.key || `b${i}`" class="blog-block" :class="`k-${b.t}`" :data-kind="b.t">
          <div class="blog-bhead"><span class="blog-kind">{{ kindLabel[b.t] }}</span>
            <button type="button" class="icon-btn" title="Move up" @click="moveBlock(i, -1)">↑</button><button type="button" class="icon-btn" title="Move down" @click="moveBlock(i, 1)">↓</button>
            <button type="button" class="icon-btn danger" title="Remove" @click="removeBlock(i)">×</button></div>
          <input v-if="b.t === 'h2' || b.t === 'h3'" v-model="b.v" class="blog-h" :class="b.t" :placeholder="b.t === 'h2' ? 'Subheading (use the keyword in one)' : 'Smaller heading'">
          <template v-else-if="b.t === 'quote'"><textarea v-model="b.v" rows="2" class="blog-q" placeholder="A quote, testimonial or important statement" /><input v-model="b.who" placeholder="Who said it (and their role)"></template>
          <div v-else-if="b.t === 'img'" class="blog-photo"><img :src="images[b.key].url" alt="">
            <div class="blog-pfields"><input v-model="b.caption" placeholder="Caption"><input v-model="b.source" placeholder="Source, e.g. Documentation AIESEC in UI"><input v-model="b.alt" placeholder="Alt text (with a keyword)"></div></div>
          <textarea v-else v-model="b.v" :rows="b.t === 'p' ? 4 : 3" :placeholder="b.t === 'p' ? 'Short paragraphs read best…' : 'One point per line'" @keydown="textKeys" />
          <div class="blog-ins">
            <button v-for="[k, l] in BLOCK_KINDS.filter(([k]) => k !== 'img')" :key="k" type="button" class="pr-add-btn" @click="addBlock(i, k)">+ {{ l.replace(/ \(.*\)/, '') }}</button>
            <label class="pr-add-btn" :class="{ disabled: photos.length >= 8 }">+ Photo<input type="file" accept="image/*" class="sr-only" :disabled="photos.length >= 8" @change="addPhoto(i, $event)"></label>
          </div>
        </div>
        <div v-if="!a.blocks.length" class="blog-ins"><button v-for="[k, l] in BLOCK_KINDS.filter(([k]) => k !== 'img')" :key="k" type="button" class="pr-add-btn" @click="addBlock(-1, k)">+ {{ l }}</button></div>
      </div>

      <h3 class="list-title">On the blog</h3>
      <label>Categories <span class="req">*</span> <span class="opt">(1 or 2)</span></label>
      <div class="blog-cats" id="blogCats">
        <button v-for="c in [...new Set([...BLOG_CATEGORIES, ...a.categories])]" :key="c" type="button" class="chip" :class="{ on: a.categories.includes(c) }" :disabled="!a.categories.includes(c) && a.categories.length >= 2" @click="toggleCat(c)">{{ c }}</button>
        <span class="blog-other"><input v-model="otherCat" placeholder="Other…" size="10" @keydown.enter.prevent="addOtherCat"></span>
      </div>
      <div class="grid">
        <div><label>Local chapter</label><input v-model="a.chapter" id="blogChapter"></div>
        <div><label>Author</label><input v-model="a.author" id="blogAuthor"></div>
        <div class="full"><label>Cover photo <span class="req">*</span></label>
          <div class="blog-cover"><img v-if="cover" :src="cover.url" alt=""><label class="btn ghost small">{{ cover ? 'Change cover' : 'Upload cover' }}<input type="file" accept="image/*" class="sr-only" id="blogCover" @change="setCover"></label>
            <input v-model="a.coverCaption" placeholder="Caption"><input v-model="a.coverSource" placeholder="Source"></div></div>
      </div>
      <p class="hint">Status on the blog: <b>Draft</b> (the PIC posts it after checking).</p>

      <div class="blog-checks" id="blogChecks">
        <p v-for="e in tried ? check.errors : []" :key="e" class="err-hint">✕ {{ e }}</p>
        <p v-for="w in check.warnings" :key="w" class="hint">• {{ w }}</p>
        <p v-if="!check.warnings.length && !check.errors.length" class="ok-hint">✓ Matches the SEO guideline.</p>
      </div>
      <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="blogMsg">{{ msg.text }}</div>
      <div class="actions pr-actions"><button type="button" class="btn" id="blogSend" :disabled="busy" @click="sendIt">{{ busy ? 'Sending…' : 'Request a blog article' }}</button></div>
      <div v-if="sent && !sent.dev" class="pr-done" id="blogDone">
        <div class="drive-row"><a :href="sent.docUrl" target="_blank" rel="noopener" class="linkish" id="blogDocLink">Open the Google Doc ↗</a>
          <button type="button" class="btn ghost small" @click="copy('doc', sent.docUrl)">{{ copied === 'doc' ? 'Copied ✓' : 'Copy doc link' }}</button></div>
        <h3 class="list-title">Contact the blog PIC (Kak {{ sent.to.name }})</h3>
        <p v-if="sent.to.later" class="hint">No one checks today, so it goes to {{ DAY_NAMES[sent.to.day] }}’s PIC ({{ sent.to.hours }}).</p>
        <p v-else-if="sent.to.hours" class="hint">On duty today, {{ sent.to.hours }}.</p>
        <textarea v-model="sent.message" class="line-msg" rows="5" id="blogLine" />
        <div class="actions">
          <button type="button" class="btn blue" id="blogCopyLine" @click="copy('line', sent.message)">{{ copied === 'line' ? 'Copied ✓' : 'Copy message' }}</button>
          <a v-if="sent.to.line" :href="lineUrl(sent.to.line)" target="_blank" rel="noopener" class="btn ghost" id="blogOpenLine">Open LINE ({{ sent.to.line }}) ↗</a>
          <a v-if="sent.to.wa" :href="waUrl(sent.to.wa, sent.message)" target="_blank" rel="noopener" class="btn ghost wa-btn" id="blogOpenWa">Open WhatsApp ↗</a>
        </div>
      </div>
    </div>
    <div v-if="pvOn" class="card pr-preview" id="blogPreview"><div class="tr-head"><h2>Preview</h2><span class="hint">as the Google Doc</span></div>
      <!-- eslint-disable-next-line vue/no-v-html -- built from escaped text by blogHtml -->
      <div ref="pvHost" class="a4-host" id="blogPages">
        <div v-for="(pg, i) in pages" :key="i" class="a4-page" :style="{ width: `${pw}px`, height: `${pw * 1.4142}px`, padding: `${pw * 0.12}px`, fontSize: `${pw * 0.0185}px` }">
          <!-- eslint-disable-next-line vue/no-v-html -- built from escaped text by blogHtml -->
          <div class="blog-pv a4" v-html="pg" />
          <span class="a4-no">{{ i + 1 }} / {{ pages.length }}</span>
        </div>
      </div></div>
  </div>
</template>
