<script setup>
// "MKT Request". IG Story: a posting request in MKT's tracker (tab 7), at least D-3, one date and time per story.
// IG Feed: a Content Brief (made here, previewed side by side, saved as a Google Doc) → tab 6, plus its posting
// request → tab 7. Each ends with a ready LINE message to MKT's team leader, which people can edit before copying.
import { computed, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { user, partners, loadPartners, config, mktFeed, useLocal } from '../store.js';
import WithPreview from '../components/WithPreview.vue';
import { waUrl } from '@shared/blog.js';
import SectionForm from '../components/SectionForm.vue';
import SectionBuilder from '../components/SectionBuilder.vue';
import { useSections } from '../sections.js';
import { emptyContentRequest, emptyPost, emptyPage, checkContentRequest, storyPosts, storyWhen, datesText, addDays, maskTime, briefData,
  STORY_LEAD, BRIEF_LEAD, FEED_LEAD, BRIEF_EXAMPLES, pageExample, DEFAULT_MKT_MESSAGES } from '@shared/content.js';
import { todayJakarta } from '@shared/partners.js';

const props = defineProps({ active: Boolean, draftKey: { type: String, default: 'mktDraft' } });
const emit = defineEmits(['title']);
const today = todayJakarta();
const q = useLocal(props.draftKey, emptyContentRequest());
watch(() => [q.value.partner, q.value.kind], ([p, k]) => emit('title', String(p || '').trim() ? `${String(p).trim()} (${k === 'feed' ? 'Feed' : 'Story'})` : ''), { immediate: true });
const tl = computed(() => config.mktMessages?.tl || DEFAULT_MKT_MESSAGES.tl);
const tlLine = computed(() => config.mktMessages?.tlLine || DEFAULT_MKT_MESSAGES.tlLine);
const tlWa = computed(() => config.mktMessages?.tlWa || '');
const lineTo = (id) => `https://line.me/R/ti/p/~${encodeURIComponent(String(id || '').replace(/^@/, ''))}`;

// opened from a partner: start from what they sent
let isOn = true; // only the draft tab on screen takes a request opened from a partner
onActivated(() => { isOn = true; });
onDeactivated(() => { isOn = false; });
function takePreset() {
  if (!isOn) return;
  let preset = null;
  try { preset = JSON.parse(sessionStorage.getItem('erbd.contentPreset') || 'null'); sessionStorage.removeItem('erbd.contentPreset'); } catch { /* ignore */ }
  if (!preset) return;
  const fresh = emptyContentRequest();
  q.value = { ...fresh, partner: preset.partner || '', partnerId: preset.partnerId || null, igs: preset.igs?.length ? [...preset.igs] : [''] };
  done.value = null; tried.value = false; err.value = '';
}
window.addEventListener('erbd:content-preset', takePreset);
onUnmounted(() => window.removeEventListener('erbd:content-preset', takePreset));

watch(() => q.value.partner, (n) => { // pick up the partner's Instagram accounts
  const p = partners.value.find((x) => x.name === n);
  if (!p) return;
  q.value.partnerId = p.id;
  const known = p.igAccounts?.length ? p.igAccounts : (p.igAccount ? [p.igAccount] : []);
  if (known.length && !q.value.igs.some((x) => x.replace('@', '').trim())) q.value.igs = [...known];
});

const sec = ref(''); // a custom section instead of IG Story / IG Feed
const kind = computed({ get: () => q.value.kind, set: (k) => { q.value.kind = k; tried.value = false; sec.value = ''; } });
const secs = useSections('mkt'); const building = ref(null);
watch(() => props.active, (a) => { if (a) secs.load(); }, { immediate: true });
const curSec = computed(() => secs.items.value.find((x) => x.id === sec.value));
function onBuilt(r) { building.value = null; secs.items.value = r.items; if (r.item) sec.value = r.item.id; }
function onRemoved(r) { building.value = null; secs.items.value = r.items; sec.value = ''; }
// IG Story: one row per story (date + time); "same day" / "same time" use the first row's for all
watch(() => q.value.story.count, (n) => {
  const c = Math.max(1, Math.min(10, Number(n) || 1));
  const posts = q.value.story.posts;
  while (posts.length < c) posts.push(emptyPost());
  posts.length = c;
});
const posts = computed(() => storyPosts(q.value.story));
const check = computed(() => checkContentRequest(q.value, today));
const tried = ref(false);
const busy = ref(false);
const err = ref('');
const done = ref(null);
const prevDone = ref(null); // after “Back to my request”: “Back to the confirmation” returns here without sending again
// the tab opens on IG Story, unless an IG Feed brief is half-written
const feedStarted = () => !!(q.value.brief.title || q.value.brief.info || q.value.brief.pages.some((p) => p.copy || p.visual));
watch(() => props.active, (a) => { if (!a) return; if (!done.value && q.value.kind === 'feed' && !feedStarted()) q.value.kind = 'story'; takePreset(); }, { immediate: true });
// the page widens for the preview only on the IG Feed tab
watch(() => props.active && q.value.kind === 'feed' && !done.value && !sec.value, (v) => { mktFeed.value = v; }, { immediate: true });
onActivated(() => { mktFeed.value = props.active && q.value.kind === 'feed' && !done.value && !sec.value; });
const message = ref('');
const copied = ref(false);
const minStory = addDays(today, STORY_LEAD);
const minFeed = today;

// time boxes: digits only, ":" after two, four digits at most
function onTime(obj, key, e) { const v = maskTime(e.target.value); obj[key] = v; e.target.value = v; }
function timeKey(e) {
  if (e.key.length === 1 && !/\d/.test(e.key) && !e.metaKey && !e.ctrlKey) e.preventDefault();
  if (/^\d$/.test(e.key) && e.target.value.replace(/\D/g, '').length >= 4 && e.target.selectionStart === e.target.selectionEnd) e.preventDefault();
}
// Instagram accounts: one per line, always starting with "@"
function igInput(i, v) { const t = v.replace(/^@+/, '').replace(/\s/g, ''); q.value.igs[i] = t ? `@${t}` : ''; }
function igKey(i, e) { if (e.key === 'Enter') { e.preventDefault(); q.value.igs.splice(i + 1, 0, ''); } }
// “How many posts” and the brief's pages go together: one page per post
function syncPages(n) {
  const pages = q.value.brief.pages;
  n = Math.max(1, Math.min(10, Math.round(Number(n) || 1)));
  while (pages.length < n) pages.push(emptyPage(pages.length + 1));
  while (pages.length > n) pages.pop();
}
watch(() => q.value.feed.count, syncPages);
function addPage() { q.value.feed.count = Math.min(10, q.value.brief.pages.length + 1); syncPages(q.value.feed.count); }
function removePage(i) {
  const pages = q.value.brief.pages;
  pages.splice(i, 1);
  pages.forEach((p, j) => { if (/^\d+$/.test(String(p.page).trim())) p.page = String(j + 1); }); // keep the numbers in order
  q.value.feed.count = pages.length;
}
const bad = (v) => tried.value && !String(v || '').trim();

// the brief preview
const buildBrief = () => briefData(q.value, { pic: user.value.name || 'PIC', dept: user.value.dept });
const briefDeps = computed(() => JSON.stringify([q.value.brief, q.value.feed.date, q.value.partner, user.value.name]));

async function submit(mode) {
  tried.value = true; err.value = '';
  if (check.value.errors.length) return;
  busy.value = true;
  const body = { request: q.value, user: { name: user.value.name, dept: user.value.dept }, mode };
  try {
    if (mode === 'download') {
      const r = await fetch('/api/content-request', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob());
      a.download = `[Content Brief] AIESEC in UI x ${q.value.partner}.docx`; a.click();
    } else {
      prevDone.value = null;
      done.value = await api('/content-request', { body });
      message.value = done.value.line;
      loadPartners();
    }
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
async function copyLine() { await navigator.clipboard?.writeText(message.value); copied.value = true; setTimeout(() => (copied.value = false), 1500); }
function another() { const k = q.value.kind; q.value = { ...emptyContentRequest(), kind: k }; done.value = null; tried.value = false; }
</script>

<template>
  <div id="contentRequest">
    <div v-if="done" class="card" id="crDone">
      <h2>Request added ✓</h2>
      <p v-if="done.kind === 'feed'">The Content Brief is in the content request tab ({{ done.section }}, row {{ done.designRow }}) and the post is in the medpar IGS &amp; feeds tab (row {{ done.rows.join(' & ') }}).</p>
      <p v-else>Added to the <b>{{ done.section }}</b> section of the medpar IGS &amp; feeds tab (row {{ done.rows.join(' & ') }}).</p>
      <div class="actions">
        <a v-if="done.briefUrl" :href="done.briefUrl" target="_blank" rel="noopener" class="btn blue" id="crOpenBrief">Open the Content Brief ↗</a>
        <a :href="done.sheetUrl" target="_blank" rel="noopener" class="btn blue" id="crOpenSheet">Open the tracker ↗</a>
      </div>
      <div class="msg warn" style="margin-top:14px"><b>Now tell Kak {{ done.tl || tl }} on LINE ({{ done.tlLine || tlLine }}) or WhatsApp.</b> Here’s a message you can change before copying:</div>
      <textarea v-model="message" class="line-msg" id="crLine" rows="5" />
      <div class="actions"><button type="button" class="btn" id="crCopyLine" @click="copyLine">{{ copied ? 'Copied ✓' : 'Copy message' }}</button>
        <a :href="lineTo(done.tlLine || tlLine)" target="_blank" rel="noopener" class="btn ghost" id="crOpenLine">Open LINE ↗</a>
        <a :href="waUrl(done.tlWa || tlWa, message)" target="_blank" rel="noopener" class="btn ghost wa-btn" id="crOpenWa">{{ (done.tlWa || tlWa) ? 'Open WhatsApp ↗' : 'Share on WhatsApp ↗' }}</a>
        <button type="button" class="btn ghost" id="crBack" title="See (and fix) what you sent" @click="prevDone = done; done = null">← Back to my request</button>
        <button type="button" class="btn ghost" id="crAnother" @click="another">New request</button></div>
    </div>

    <template v-else>
      <div class="card">
        <h2>Request IG content from MKT</h2>
        <p class="sub" v-if="curSec">{{ curSec.desc || `A ${curSec.name} request.` }}</p>
        <p class="sub" v-else-if="kind === 'story'">For a partner’s IG Story: it goes to MKT’s tracker. Ask at least {{ STORY_LEAD }} days ahead.</p>
        <p class="sub" v-else>For a partner’s IG Feed: make the Content Brief here; it goes to MKT with the post. Ask at least {{ BRIEF_LEAD }} days ahead ({{ FEED_LEAD }} is better).</p>
        <div class="seg cr-tabs" role="tablist">
          <button type="button" role="tab" id="crKindStory" :class="{ on: !curSec && kind === 'story' }" :aria-selected="kind === 'story'" @click="kind = 'story'">IG Story</button>
          <button type="button" role="tab" id="crKindFeed" :class="{ on: !curSec && kind === 'feed' }" :aria-selected="kind === 'feed'" @click="kind = 'feed'">IG Feed</button>
          <button v-for="x in secs.items.value" :key="x.id" type="button" role="tab" class="sec-seg" :data-section="x.id" :class="{ on: sec === x.id }" @click="sec = x.id">{{ x.name }}</button>
        </div>
        <button type="button" class="btn ghost small sec-new" id="crNewSection" title="Add a new kind of request, with your own fields" @click="building = { area: 'mkt' }">+ New section</button>
      </div>

      <SectionForm v-if="curSec" :key="curSec.id" :section="curSec" :requests="secs.requests.value.filter((r) => r.section === curSec.id)" @edit="building = { area: 'mkt', section: curSec }" @sent="secs.load()" />
      <!-- IG Story -->
      <div v-else-if="kind === 'story'" class="card cr-story">
        <div class="grid">
          <div><label>Partner <span class="req">*</span></label><input v-model="q.partner" list="crPartners" id="crPartner" :class="{ bad: tried && !q.partner }">
            <datalist id="crPartners"><option v-for="p in partners" :key="p.id" :value="p.name" /></datalist></div>
          <div><label>Instagram accounts to mention <span class="opt">(optional, “@”)</span></label>
            <ul class="ig-list" id="crIgs"><li v-for="(ig, i) in q.igs" :key="i">
              <input :value="ig" class="cr-ig" placeholder="@partner.id" @input="igInput(i, $event.target.value)" @keydown="igKey(i, $event)">
              <button v-if="q.igs.length > 1" type="button" class="x-btn" title="Remove" @click="q.igs.splice(i, 1)">×</button></li></ul>
            <button type="button" class="btn ghost small" id="crAddIg" @click="q.igs.push('')">+ Account</button></div>
        </div>
        <div class="grid4" style="margin-top:6px">
          <div><label>How many stories</label><input v-model.number="q.story.count" type="number" min="1" max="10" id="cr_story_count"></div>
          <div v-if="q.story.count > 1" class="s3 cr-same">
            <label class="check"><input v-model="q.story.sameDay" type="checkbox" id="crSameDay"> Same day</label>
            <label class="check"><input v-model="q.story.sameTime" type="checkbox" id="crSameTime"> Same time</label>
          </div>
        </div>
        <div class="cr-posts" id="crPosts">
          <div v-for="(p, i) in q.story.posts" :key="i" class="cr-post-card" :data-i="i">
            <h4 class="cr-post-n">{{ q.story.count > 1 ? `Story ${i + 1}` : 'The story' }}</h4>
            <div class="grid3 cr-post">
              <div><label>Date <span class="req">*</span></label>
                <input v-if="i === 0 || !q.story.sameDay" v-model="p.date" type="date" :min="minStory" class="cr_story_date">
                <div v-else class="readonly-field small">{{ posts[i].date || 'Same day' }}</div></div>
              <div><label>Time <span class="opt">(optional)</span></label>
                <input v-if="i === 0 || !q.story.sameTime" :value="p.time" inputmode="numeric" placeholder="19:00" maxlength="5" class="cr_story_time"
                  @input="onTime(p, 'time', $event)" @keydown="timeKey">
                <div v-else class="readonly-field small">{{ posts[i].time || 'Same time' }}</div></div>
            </div>
            <div class="grid3 cr-post-links">
              <div class="cr-linkcell"><label>Link to the content <span class="req">*</span></label><input v-model="p.contentLink" class="cr_story_link" placeholder="https://drive.google.com/…" :class="{ bad: tried && !(p.contentLink || '').trim() }">
                <p class="field-note cr-linknote">Make sure the link is accessible (anyone with the link can view).</p></div>
              <div><label>Link sticker <span class="opt">(optional)</span></label><input v-model="p.sticker" class="cr_story_sticker" placeholder="bit.ly/RegistrationPartner"></div>
              <div><label>More details <span class="opt">(optional)</span></label><input v-model="p.details" class="cr_story_details" placeholder="e.g. name the link “Register Here!”"></div>
            </div>
          </div>
          <div v-if="storyWhen(q.story)" class="hint">Shows as: {{ storyWhen(q.story) }}</div>
        </div>
        <div v-if="prevDone" class="back-draft"><button type="button" class="btn ghost small crFwd" @click="done = prevDone; prevDone = null">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
        <div v-if="tried && check.errors.length" class="msg err" id="crErrors"><div v-for="e in check.errors" :key="e">{{ e }}</div></div>
        <div v-if="err" class="msg err" id="crError">{{ err }}</div>
        <div class="actions" style="margin-top:14px">
          <button type="button" class="btn" id="crSubmit" :disabled="busy" @click="submit('submit')">{{ busy ? 'Sending…' : 'Send request to MKT' }}</button>
        </div>
      </div>

      <!-- IG Feed: the brief, side by side with the document -->
      <WithPreview v-else template="content_brief" :build="buildBrief" :deps="briefDeps">
        <div class="card" data-sec="feed">
          <h2>The post</h2>
          <div class="grid">
            <div><label>Partner <span class="req">*</span></label><input v-model="q.partner" list="crPartners" id="crPartner" :class="{ bad: tried && !q.partner }">
              <datalist id="crPartners"><option v-for="p in partners" :key="p.id" :value="p.name" /></datalist></div>
            <div><label>Instagram accounts to request collaboration <span class="opt">(optional)</span></label>
              <ul class="ig-list" id="crIgs"><li v-for="(ig, i) in q.igs" :key="i">
                <input :value="ig" class="cr-ig" placeholder="@partner.id" @input="igInput(i, $event.target.value)" @keydown="igKey(i, $event)">
                <button v-if="q.igs.length > 1" type="button" class="x-btn" title="Remove" @click="q.igs.splice(i, 1)">×</button></li></ul>
              <button type="button" class="btn ghost small" id="crAddIg" @click="q.igs.push('')">+ Account</button></div>
          </div>
          <div class="grid3 cr-when">
            <div><label>How many posts</label><input v-model.number="q.feed.count" type="number" min="1" max="10" id="cr_feed_count"></div>
            <div><label>Posting date <span class="req">*</span></label><input v-model="q.feed.date" type="date" :min="minFeed" id="cr_feed_date" :class="{ bad: tried && !q.feed.date }"></div>
            <div><label>Time <span class="opt">(optional)</span></label><input :value="q.feed.time" inputmode="numeric" placeholder="19:00" maxlength="5" id="cr_feed_time"
              @input="onTime(q.feed, 'time', $event)" @keydown="timeKey"></div>
          </div>
          <div v-if="q.feed.date" class="hint">Shows as: {{ datesText([q.feed.date], q.feed.time) }}{{ q.feed.count > 1 ? ` (${q.feed.count} posts)` : '' }}</div>
          <div v-if="check.feedNeedsKey" class="msg warn cr-feedwarn" id="feedUrgent">
            <b>Less than {{ BRIEF_LEAD }} days away.</b> MKT needs the brief at least {{ BRIEF_LEAD }} days before. Only if MKT has agreed to an urgent one:
            <div class="cr-key">
              <label class="check"><input v-model="q.urgent" type="checkbox" id="crUrgent"> I have contacted MKT Team and they agreed to work on my request under {{ BRIEF_LEAD }} days</label>
              <input v-if="q.urgent" v-model="q.mktKey" id="crMktKey" placeholder="Enter permission key" autocomplete="off" :class="{ bad: tried && !q.mktKey }">
            </div>
          </div>
          <div v-else-if="check.feedNeedsOk" class="msg warn cr-feedwarn" id="feedWarn">
            <b>Are you sure?</b> The IG Feed is less than {{ FEED_LEAD }} days away, and MKT’s design schedule can get quite busy. Make sure to coordinate with MKT first.
            <label class="check" style="margin-top:6px"><input v-model="q.mktOk" type="checkbox" id="crMktOk"> I’ve coordinated with MKT and they agreed</label>
          </div>
        </div>

        <div class="card" data-sec="brief">
          <h2>Content Brief</h2>
          <p class="sub">MKT designs from this. The grey text shows what a filled brief looks like.</p>
          <div class="grid">
            <div><label>Content title <span class="req">*</span></label><input v-model="q.brief.title" id="cbTitle" :placeholder="BRIEF_EXAMPLES.title" :class="{ bad: bad(q.brief.title) }"></div>
            <div><label>Product <span class="req">*</span></label><input v-model="q.brief.product" id="cbProduct" :placeholder="user.dept || BRIEF_EXAMPLES.product" :class="{ bad: bad(q.brief.product) }"></div>
            <div><label>Content type <span class="req">*</span></label><input v-model="q.brief.contentType" id="cbType" :placeholder="BRIEF_EXAMPLES.contentType" :class="{ bad: bad(q.brief.contentType) }"></div>
            <div><label>Content pillar <span class="req">*</span></label><input v-model="q.brief.pillar" id="cbPillar" :placeholder="BRIEF_EXAMPLES.pillar" :class="{ bad: bad(q.brief.pillar) }"></div>
            <div class="full"><label>Content information <span class="opt">(what it’s for, where it leads)</span></label><textarea v-model="q.brief.info" id="cbInfo" rows="3" :placeholder="BRIEF_EXAMPLES.info" /></div>
          </div>
          <h3 class="list-title" style="margin-top:16px">Pages</h3>
          <div class="cr-pages">
            <div v-for="(p, i) in q.brief.pages" :key="i" class="cr-page">
              <div class="cr-page-head"><input v-model="p.page" class="cr-page-n" :placeholder="String(i + 1)" aria-label="Page / duration">
                <button v-if="q.brief.pages.length > 1" type="button" class="x-btn" title="Remove page" @click="removePage(i)">×</button></div>
              <div class="grid3">
                <div><label>Copywriting <span class="req">*</span></label><textarea v-model="p.copy" rows="4" class="cb-copy" :placeholder="pageExample(i).copy" :class="{ bad: bad(p.copy) }" /></div>
                <div><label>Visual guide <span class="req">*</span></label><textarea v-model="p.visual" rows="4" class="cb-visual" :placeholder="pageExample(i).visual" :class="{ bad: bad(p.visual) }" /></div>
                <div><label>Notes <span class="opt">(optional)</span></label><textarea v-model="p.notes" rows="4" :placeholder="pageExample(i).notes" /></div>
              </div>
            </div>
            <button type="button" class="btn ghost small" id="cbAddPage" @click="addPage">+ Page</button>
          </div>
          <div class="grid" style="margin-top:14px">
            <div class="full"><label>Caption <span class="opt">(optional)</span></label><textarea v-model="q.brief.caption" id="cbCaption" rows="4" :placeholder="BRIEF_EXAMPLES.caption" /></div>
          </div>
          <div v-if="prevDone" class="back-draft"><button type="button" class="btn ghost small crFwd" @click="done = prevDone; prevDone = null">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
          <div v-if="tried && check.errors.length" class="msg err" id="crErrors"><div v-for="e in check.errors" :key="e">{{ e }}</div></div>
          <div v-if="err" class="msg err" id="crError">{{ err }}</div>
          <div class="actions" style="margin-top:14px">
            <button type="button" class="btn" id="crSubmit" :disabled="busy" @click="submit('submit')">{{ busy ? 'Sending…' : 'Send request to MKT' }}</button>
            <button type="button" class="btn ghost" id="crDownload" :disabled="busy" @click="submit('download')">Download brief only</button>
          </div>
        </div>
      </WithPreview>
    </template>
    <Teleport to="body"><SectionBuilder v-if="building" :area="building.area" :section="building.section" @close="building = null" @saved="onBuilt" @removed="onRemoved" /></Teleport>
  </div>
</template>
