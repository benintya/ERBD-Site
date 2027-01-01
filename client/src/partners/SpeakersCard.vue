<script setup>
import MkRefresh from '../components/MkRefresh.vue';
// "Our {year} Speakers": ESSM's Speakers Database for this term (event date within it), with each speaker's survey
// score (point at it for the reasons) and the overall score. "+ Add new" sends a speaker's row to ESSM; their MoM
// briefing and speaker LoA (PDF) are kept in Drive only. Contacts are only those added here (never read from ESSM).
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { api } from '../api.js';
import { user, auth } from '../store.js';
import NoContacts from '../components/NoContacts.vue';
import { post, loadSpeakers, loadScores, draft, reminderSpeakers } from './postexp.js';
import FilterMenu from '../components/FilterMenu.vue';
import NpsBadge from './NpsBadge.vue';
import OverallNps from './OverallNps.vue';
import FileDrop from './FileDrop.vue';
import MessageDraft from './MessageDraft.vue';
const props = defineProps({ active: Boolean });
watch(() => props.active, (a) => { if (a && !post.speakers && !post.speakersBusy) loadSpeakers(); }, { immediate: true });
const q = ref(''); const sort = ref('latest'); const all = ref(false);
const year = computed(() => post.term?.year || new Date().getFullYear());
const inTerm = (x) => !x.date || !post.term || (x.date >= post.term.from && x.date <= post.term.to);
const scoreOf = (x) => post.scores?.speakers?.[x.id] || null;
const shown = computed(() => {
  const t = q.value.trim().toLowerCase();
  const list = (post.speakers || []).filter((x) => (all.value || inTerm(x)) && (!t || [x.name, x.role, x.event, x.institution, x.pic, x.expertise].join(' ').toLowerCase().includes(t)));
  const by = { latest: (a, b) => (b.date || '').localeCompare(a.date || '') || b.no - a.no, az: (a, b) => a.name.localeCompare(b.name),
    score: (a, b) => (scoreOf(b)?.score ?? -1) - (scoreOf(a)?.score ?? -1) || a.name.localeCompare(b.name) }[sort.value];
  return [...list].sort(by);
});
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
// a long name is cut with …; pointing at it shows the whole name in a bubble
const markCut = (e) => { const el = e.currentTarget; el.classList.toggle('cut', el.scrollWidth > el.clientWidth + 1); };
const fmtDay = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
async function refresh() { await Promise.all([loadSpeakers(true), loadScores(true)]); }

/* contacts (only the ones kept on the site) */
// The pop-up sits on top of the page (not inside the list, which scrolls and would cut it off), under the button, kept
// inside the screen; scrolling or resizing closes it.
const openContact = ref(''); const popAt = ref({});
const closePop = (e) => { if (openContact.value && !e.target.closest?.('.sp-contact')) openContact.value = ''; };
const shut = () => { openContact.value = ''; };
function toggleContact(x, e) {
  if (openContact.value === x.id) { openContact.value = ''; return; }
  const r = e.currentTarget.getBoundingClientRect(); const w = Math.min(250, window.innerWidth - 16);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  const below = window.innerHeight - r.bottom > 200;
  popAt.value = below ? { left: `${left}px`, top: `${r.bottom + 6}px`, width: `${w}px` } : { left: `${left}px`, top: 'auto', bottom: `${window.innerHeight - r.top + 6}px`, width: `${w}px` };
  openContact.value = x.id;
}
onMounted(() => { document.addEventListener('pointerdown', closePop); window.addEventListener('scroll', shut, true); window.addEventListener('resize', shut); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown', closePop); window.removeEventListener('scroll', shut, true); window.removeEventListener('resize', shut); });

/* add a speaker */
const blank = () => ({ name: '', event: '', date: '', institution: '', role: '', expertise: '', profile: '', whatsapp: '', email: '', pic: user.value.name || '', momUrl: '', loaUrl: '' });
const form = ref(null); const editing = ref(null); const tried = ref(false); const busy = ref(false); const err = ref(''); const done = ref(null);
const need = ['name', 'event', 'date', 'role', 'pic'];
const bad = (k) => tried.value && need.includes(k) && !String(form.value?.[k] || '').trim();
function openForm() { form.value = blank(); editing.value = null; tried.value = false; err.value = ''; done.value = null; }
function openEdit(x) {
  form.value = { name: x.name || '', event: x.event || '', date: x.date || '', institution: x.institution && x.institution !== '-' ? x.institution : '', role: x.role || '', expertise: x.expertise || '',
    profile: x.profile || '', whatsapp: x.whatsapp || '', email: x.email || '', pic: x.pic || '', momUrl: x.momUrl || '', loaUrl: x.loaUrl || '' };
  editing.value = x; tried.value = false; err.value = ''; done.value = null;
}
async function send() {
  tried.value = true; err.value = '';
  if (need.some((k) => !String(form.value[k] || '').trim())) { err.value = 'Fill in the fields marked *.'; return; }
  busy.value = true;
  try {
    done.value = editing.value
      ? { ...(await api(`/speakers/${encodeURIComponent(editing.value.id)}`, { method: 'PUT', body: { ...form.value, oldName: editing.value.name } })), edited: true }
      : await api('/speakers', { body: form.value });
    await loadSpeakers(true);
  }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
}

/* a profile link: LinkedIn / Instagram logo, else a plain link */
const profileUrl = (x) => { const u = String(x.profile || '').trim().split(/\s+/)[0]; return /^https?:\/\//.test(u) ? u : /^(www\.)?(linkedin|instagram)\.com/i.test(u) ? `https://${u}` : ''; };
const profileKind = (x) => { const u = profileUrl(x); return /linkedin\.com/i.test(u) ? 'linkedin' : /instagram\.com/i.test(u) ? 'instagram' : u ? 'web' : ''; };
const hasContact = (x) => !!(x.whatsapp || x.email);

/* the list scrolls on its own; a button takes you back up */
const listEl = ref(null); const scrolled = ref(false);
const spMore = ref(true);
const onScroll = () => { const el = listEl.value; scrolled.value = (el?.scrollTop || 0) > 120; spMore.value = !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 6; };
watch(() => post.speakers, () => nextTick(onScroll));
const toTop = () => listEl.value?.scrollTo({ top: 0, behavior: 'smooth' });
const overallTitle = computed(() => (post.scoresErr || post.scores?.errors?.length ? `Couldn’t read every survey tab: ${post.scoresErr || post.scores.errors.join(' · ')}` : 'No speaker survey answers yet'));

/* the speaker survey message */
const msg = ref(null);
const SP_SORTS = [['latest', 'Latest event'], ['az', 'A–Z'], ['score', 'NPS']];
/* bell: speakers whose event has passed and who haven't answered the speaker survey, grouped by PIC */
function remindSpeakers() {
  const t = today();
  const left = shown.value.filter((x) => x.date && x.date <= t && !scoreOf(x)).map((x) => ({ name: x.name, pic: x.pic }));
  msg.value = { title: 'Reminder: speaker survey', text: reminderSpeakers(left) || 'Every speaker so far has answered the survey. 🎉', group: true };
}
function survey(x) { const d = draft('speaker', { name: x.name.split(' ')[0], event: x.event, contact: { phone: x.whatsapp, email: x.email } });
  msg.value = { title: `Speaker survey: ${x.name}`, ...d, noLink: d.link ? '' : 'No speaker survey link yet: a developer sets it in Settings → After the partnership.' }; }
</script>

<template>
  <div class="card sp-card" id="speakersCard">
    <div class="sp-top">
      <div class="sp-head">
        <h2 class="wall-title">Our {{ year }} Speakers</h2>
        <OverallNps :avg="post.scores?.overall?.speaker ?? null" id="speakerOverall" :empty-title="overallTitle" />
      </div>
      <p v-if="post.scoresErr || post.scores?.errors?.length" class="hint score-warn" id="spScoreWarn">Survey scores: {{ post.scoresErr || post.scores.errors[0] }}</p>
      <div class="sp-tools">
        <div class="search sp-search"><input v-model="q" type="search" id="spSearch" placeholder="Search…" aria-label="Search speakers, events, PIC"></div>
        <FilterMenu id="spFilterBtn" panel-id="spFilterPanel" :count="sort !== 'latest' ? 1 : 0">
          <b class="fp-lab">Sort by</b>
          <div class="seg" id="spSort"><button v-for="o in SP_SORTS" :key="o[0]" type="button" :class="{ on: sort === o[0] }" :data-sort="o[0]" @click="sort = o[0]">{{ o[1] }}</button></div>
        </FilterMenu>
        <button type="button" class="icon-btn sp-bell" id="spBell" title="Remind the department: speakers who haven’t answered the survey" aria-label="Speaker survey reminder" @click="remindSpeakers">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" /></svg></button>
        <MkRefresh id="spRefresh" title="Refresh from ESSM" :busy="!!(post.speakersBusy)" :run="refresh" />
        <button type="button" class="btn sp-add" id="spAdd" @click="openForm">+ Add new</button>
      </div>
      <label class="check sp-all"><input v-model="all" type="checkbox" id="spAll"> Show earlier terms too</label>
      <div v-if="post.speakersErr" class="msg err">{{ post.speakersErr }}</div>
    </div>
    <div ref="listEl" class="sp-scroll pane-scroll" :class="{ 'fade-more': spMore }" id="spScroll" @scroll.passive="onScroll">
      <div v-if="post.speakersBusy && !post.speakers" class="hint">Reading ESSM’s Speakers Database…</div>
      <ol v-else-if="shown.length" class="sp-list" id="spList">
        <li v-for="(x, i) in shown" :key="x.id" class="sp-row" :data-name="x.name" :class="{ due: x.date === today() }">
          <span class="sp-no">{{ i + 1 }}.</span>
          <div class="sp-who"><b class="sp-name" :data-full="x.name" @mouseenter="markCut">{{ x.name }}</b><span v-if="x.role" class="sp-role">{{ x.role }}</span>
            <span v-if="x.institution && x.institution !== '-'" class="sp-co">{{ x.institution }}</span><span v-if="x.expertise" class="sp-exp" :title="`Expertise: ${x.expertise}`">{{ x.expertise }}</span></div>
          <div class="sp-meta" :title="[x.pic && `PIC: ${x.pic}`, x.event, fmtDay(x.date)].filter(Boolean).join(' · ')">
            <span v-if="x.pic" class="sp-pic"><svg viewBox="0 0 24 24" width="12" height="12" aria-label="PIC"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /></svg>{{ x.pic }}</span>
            <span v-if="x.event" class="sp-evt">{{ x.event }}</span><span v-if="x.date" class="sp-date">{{ fmtDay(x.date) }}</span></div>
          <div class="sp-acts sp-acts-l">
            <span class="sp-contact">
              <button type="button" class="icon-btn sp-cbtn sp-cview" :class="{ off: auth.contacts && !hasContact(x) }" :aria-expanded="openContact === x.id" title="Contact" aria-label="Contact" @click="toggleContact(x, $event)">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2.2" /><path d="M5.8 16c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M14.5 10h4M14.5 13.5h3" /></svg></button>
              <Teleport to="body"><span v-if="openContact === x.id" class="sp-cpop sp-cpop-fixed" :style="popAt" @pointerdown.stop>
                <b>{{ x.name }}</b>
                <NoContacts v-if="!auth.contacts" small />
                <template v-else>
                <a v-if="x.whatsapp" :href="`https://wa.me/${x.whatsapp.replace(/\D/g, '').replace(/^0/, '62')}`" target="_blank" rel="noopener">WhatsApp · {{ x.whatsapp }}</a>
                <a v-if="x.email" :href="`mailto:${x.email}`">{{ x.email }}</a>
                <a v-if="profileUrl(x)" :href="profileUrl(x)" target="_blank" rel="noopener">{{ profileKind(x) === 'linkedin' ? 'LinkedIn' : profileKind(x) === 'instagram' ? 'Instagram' : 'Profile' }}</a>
                <span v-if="!hasContact(x)" class="hint">No WhatsApp or e-mail on the site yet (ESSM’s are never copied here). Add them with ✎ Edit.</span>
                </template>
              </span></Teleport>
            </span>
            <a v-if="profileUrl(x)" class="icon-btn sp-cbtn sp-prof" :class="profileKind(x)" :href="profileUrl(x)" target="_blank" rel="noopener" :title="profileKind(x) === 'linkedin' ? 'LinkedIn' : profileKind(x) === 'instagram' ? 'Instagram' : 'Profile'" :aria-label="profileKind(x)">
              <svg v-if="profileKind(x) === 'linkedin'" viewBox="0 0 24 24" width="16" height="16" class="logo" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" fill="#0a66c2" /><path fill="#fff" d="M6.2 9.6h2.6V18H6.2zM7.5 5.6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3M10.4 9.6h2.5v1.2h.04c.35-.66 1.2-1.36 2.47-1.36 2.64 0 3.13 1.74 3.13 4V18h-2.6v-4c0-.95-.02-2.17-1.32-2.17-1.33 0-1.53 1.03-1.53 2.1V18h-2.6z" /></svg>
              <svg v-else-if="profileKind(x) === 'instagram'" viewBox="0 0 24 24" width="16" height="16" class="logo" aria-hidden="true"><defs><linearGradient id="igg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#f9a825" /><stop offset=".5" stop-color="#e1306c" /><stop offset="1" stop-color="#833ab4" /></linearGradient></defs><rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igg)" /><rect x="6.5" y="6.5" width="11" height="11" rx="3.5" fill="none" stroke="#fff" stroke-width="1.8" /><circle cx="12" cy="12" r="2.6" fill="none" stroke="#fff" stroke-width="1.8" /><circle cx="16.3" cy="7.7" r="1" fill="#fff" /></svg>
              <svg v-else viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg></a>
            <span v-else class="sp-cbtn-gap" aria-hidden="true"></span>
            <button type="button" class="icon-btn sp-cbtn sp-edit" title="Edit speaker" aria-label="Edit speaker" @click="openEdit(x)">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button>
          </div>
          <div class="sp-acts sp-acts-r">
            <NpsBadge :data="scoreOf(x)" speaker class="sp-nps" :title="scoreOf(x) ? undefined : 'NPS: no survey answer yet'" empty-title="NPS: no survey answer yet" />
            <button type="button" class="sp-survey" :class="{ now: x.date === today() }" :title="x.date === today() ? 'Their event is today: send the speaker survey' : 'Send the speaker survey'" @click="survey(x)">
              <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></svg>{{ x.date === today() ? 'Today' : 'Survey' }}</button>
          </div>
        </li>
      </ol>
      <p v-else-if="post.speakers" class="hint">{{ q ? 'No speaker matches.' : 'No speakers this term yet.' }}</p>
    </div>
    <button v-show="scrolled" type="button" class="pane-top" id="spTop" title="Back to the top" aria-label="Back to the top of the speakers" @click="toTop">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg></button>
  </div>

  <Teleport to="body">
    <div v-if="form && active" class="form-overlay small-form" id="spOverlay" @pointerdown.self="form = null">
      <div class="card form-card" role="dialog" aria-modal="true" :aria-label="editing ? 'Edit speaker' : 'New speaker'">
        <div class="form-card-head"><h2>{{ editing ? `Edit ${editing.name}` : 'New speaker' }}</h2><button type="button" class="icon-btn" id="spClose" aria-label="Close" @click="form = null">×</button></div>
        <template v-if="!done">
          <div class="grid">
            <div><label>Name <span class="req">*</span></label><input v-model="form.name" id="spName" :class="{ bad: bad('name') }" placeholder="Carmelia Riyadhni"></div>
            <div><label>Event / project <span class="req">*</span></label><input v-model="form.event" id="spEvent" list="spEvents" :class="{ bad: bad('event') }" placeholder="LC Initiatives">
              <datalist id="spEvents"><option v-for="e in [...new Set((post.speakers || []).map((x) => x.event).filter(Boolean))]" :key="e" :value="e" /></datalist></div>
            <div><label>Date of the event <span class="req">*</span></label><input v-model="form.date" id="spDate" type="date" :class="{ bad: bad('date') }"></div>
            <div><label>Institution</label><input v-model="form.institution" id="spInst" placeholder="Microsoft"></div>
            <div><label>Role <span class="req">*</span></label><input v-model="form.role" id="spRole" :class="{ bad: bad('role') }" placeholder="ASEAN Digital Solution Engineer"></div>
            <div><label>Expertise</label><input v-model="form.expertise" id="spExpertise" placeholder="Technology and Sales"></div>
            <div><label>LinkedIn / Instagram</label><input v-model="form.profile" id="spProfile" placeholder="https://www.linkedin.com/in/…"></div>
            <template v-if="auth.contacts"><div><label>WhatsApp</label><input v-model="form.whatsapp" id="spWa" placeholder="62 812 3456 7890"></div>
            <div><label>E-mail</label><input v-model="form.email" id="spEmail" type="email" placeholder="name@company.com"></div></template>
            <div v-else class="s2"><label>WhatsApp and e-mail</label><NoContacts small /></div>
            <div><label>PIC from AIESEC <span class="req">*</span></label><input v-model="form.pic" id="spPic" :class="{ bad: bad('pic') }"></div>
            <div class="full sp-files"><b>Documents</b> <span class="hint">PDF only. Saved in Drive (speaker files folder), not sent to ESSM.</span><span v-if="editing" class="hint"> Blank WhatsApp / e-mail leave ESSM’s as they are.</span></div>
            <div><label>MoM speaker briefing</label><FileDrop v-model="form.momUrl" endpoint="/postexp/pdf" :fields="{ which: 'mom', name: form.name }" input-id="spMom" /></div>
            <div><label>LoA speaker</label><FileDrop v-model="form.loaUrl" endpoint="/postexp/pdf" :fields="{ which: 'loa', name: form.name }" input-id="spLoa" /></div>
          </div>
          <div v-if="err" class="msg err" id="spErr">{{ err }}</div>
          <div class="actions"><button type="button" class="btn" id="spSend" :disabled="busy" @click="send">{{ busy ? 'Sending…' : editing ? 'Save to ESSM' : 'Send to ESSM' }}</button></div>
        </template>
        <div v-else class="msg ok" id="spDone"><template v-if="done.edited">{{ done.speaker.name }} is updated{{ done.row ? ` (ESSM row ${done.row})` : '' }}.</template><template v-else>{{ done.speaker.name }} is in ESSM’s Speakers Database (row {{ done.row }}, no. {{ done.no }}).</template>
          <div class="actions"><button v-if="!done.edited" type="button" class="btn ghost small" @click="openForm">Add another</button><button type="button" class="btn small" @click="form = null">Done</button></div></div>
      </div>
    </div>
  </Teleport>
  <MessageDraft v-if="msg" v-bind="msg" @close="msg = null" />
</template>
