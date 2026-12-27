<script setup>
// SnD & Finished (its own tab since v1.43): the month's partners in ESSM's ER / BD 1.2 "During & Post-Experience" tabs.
// Left: one line per partner — name | PIC | supply & demand (+) | newsletter | the three optional checks | survey | ↑ Send to ESSM.
// Right: who is due the post-partnership survey (contract ends today in the Database, or ESSM's end month is this month).
// Proofs (photo / PDF) go into an "SnD" folder next to the partner's contract in Drive, else the SnD folder.
import { ref, computed, watch, nextTick } from 'vue';
import { api } from '../api.js';
import { partners, loadPartners, pardatPrefill } from '../store.js';
import { bestMatch } from '@shared/match.js';
import { groupTab } from '@shared/partners.js';
import { post, loadConfig, draft, contactOf, ppsDue, partnersEndingToday, reminderSnd } from '../partners/postexp.js';
import { STAKEHOLDER_GROUPS } from '@shared/partners.js';
import FileDrop from '../partners/FileDrop.vue';
import MessageDraft from '../partners/MessageDraft.vue';
const props = defineProps({ active: Boolean });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nowYm = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const ym = ref(nowYm());
const data = ref(null); const busy = ref(false); const err = ref('');
const eds = ref({}); // edits per row, keyed tab:row
async function load(fresh = false) {
  busy.value = true; err.value = '';
  try { data.value = await api(`/snd?month=${ym.value}${fresh ? '&refresh=1' : ''}`); if (!data.value.ok) err.value = data.value.errors?.[0] || 'Couldn’t read ESSM.'; }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
  const next = {};
  for (const it of data.value?.items || []) next[`${it.tab}:${it.row}`] = fresh && eds.value[`${it.tab}:${it.row}`]?.dirty && !justSent.has(`${it.tab}:${it.row}`) ? eds.value[`${it.tab}:${it.row}`] : edOf(it);
  eds.value = next; justSent.clear();
}
watch(() => props.active, (a) => { if (a) { if (!post.cfg) loadConfig(); if (!partners.value) loadPartners().catch(() => {}); if (!data.value) load(); } }, { immediate: true });
watch(ym, () => load());
const step = (d) => { const [y, m] = ym.value.split('-').map(Number); ym.value = new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7); };
const label = computed(() => `${MONTHS[Number(ym.value.slice(5, 7)) - 1]} ${ym.value.slice(0, 4)}`);

const partnerOf = (name) => { const m = bestMatch(name, partners.value || []); return m.verdict === 'same' ? m.item : null; };
const items = computed(() => (data.value?.items || []).map((it) => ({ ...it, key: `${it.tab}:${it.row}`, p: partnerOf(it.name) })));
const edOf = (it) => ({ tab: it.tab, row: it.row, name: it.name, checks: { ...it.checks }, newsletterProof: it.newsletterProof || '', ppsProof: it.ppsProof || '',
  supplies: it.tab === 'er' ? it.supplies.map((s) => ({ ...s })) : [], snd: !!it.snd, finished: !!it.finished, proof: it.proof || '', dirty: false });
const touch = (it) => { const e = eds.value[it.key]; if (e) e.dirty = true; };

/* the survey is due today (contract end in the Database) or this month (ESSM's end month) */
const due = computed(() => {
  const out = [];
  for (const p of partnersEndingToday(partners.value)) out.push({ name: p.name, p, tab: groupTab(p.stakeholderGroup) === 'bd' ? 'bd' : 'er', when: 'today' });
  for (const it of items.value) {
    if (eds.value[it.key]?.checks.pps || it.checks.pps) continue;
    const w = ppsDue(it.p, it.endMonth);
    if (w && !out.some((x) => x.name === it.name || (it.p && x.p?.id === it.p.id))) out.push({ name: it.name, p: it.p, tab: it.tab, when: w, it });
  }
  return out;
});

/* supply & input: a small popup */
const SUGGEST = ['IG Story', 'Group Broadcast', 'Adlibs', 'Instagram Story', 'Logo on Poster', 'Logo on Banner', 'Logo Placement', 'Press Release', 'Follow & Like'];
const editing = ref(null);
function openSupply(it) { const e = eds.value[it.key]; if (it.tab === 'er' && !e.supplies.length) e.supplies.push({ text: '', proof: '' }); editing.value = it; }
function closeSupply() { const it = editing.value; if (it) { const e = eds.value[it.key]; e.supplies = e.supplies.filter((s) => s.text || s.proof); touch(it); } editing.value = null; }
const supplyCount = (it) => (it.tab === 'er' ? eds.value[it.key]?.supplies.filter((s) => s.text).length || 0 : 0);

/* send a row to ESSM */
const sending = ref(''); const sent = ref({}); const partneredNote = ref({}); const rowErr = ref({}); const justSent = new Set();
async function sendEssm(it) {
  const { dirty, ...body } = { ...eds.value[it.key], partnerId: it.p?.id || '' };
  sending.value = it.key; rowErr.value = { ...rowErr.value, [it.key]: '' };
  try { const out = await api('/snd', { body }); sent.value = { ...sent.value, [it.key]: true }; if (out.partnered?.length) partneredNote.value = { ...partneredNote.value, [it.key]: out.partnered }; justSent.add(it.key); await load(true); }
  catch (e) { rowErr.value = { ...rowErr.value, [it.key]: e.message }; } finally { sending.value = ''; }
}

/* ready messages */
const msg = ref(null); let onSent = null;
function survey(x) {
  const d = draft('survey', { partner: x.name, contact: contactOf(x.p), tab: x.tab });
  msg.value = { title: `Post-partnership survey: ${x.name}`, subject: `Post-Partnership Survey AIESEC in UI × ${x.name}`, ...d, noLink: d.link ? '' : 'No survey link yet: a developer sets it in Settings → After the partnership.' };
  onSent = () => { const it = items.value.find((y) => y.name === x.name); if (it && eds.value[it.key]) { eds.value[it.key].checks.pps = true; touch(it); } };
}
function newsletter(it) {
  const d = draft('newsletter', { partner: it.name, contact: contactOf(it.p) });
  msg.value = { title: `Newsletter: ${it.name}`, subject: `Newsletter AIESEC in UI ${post.cfg?.quarter?.label || ''}`, ...d,
    noLink: d.link ? '' : `No newsletter for ${post.cfg?.quarter?.label || 'this quarter'} yet: a developer uploads it in Settings → After the partnership.` };
  onSent = () => { eds.value[it.key].checks.newsletter = true; touch(it); };
}
const fmtEnd = (it) => (it.p?.contractEnd ? new Date(`${it.p.contractEnd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : it.end || '—');
/* no contact: contacts come from the Database only (never from ESSM), so add it there */
function addContact(it) {
  pardatPrefill.value = it.p ? { editId: it.p.id } : { name: it.name };
  window.dispatchEvent(new CustomEvent('erbd:goto', { detail: 'partners' }));
}
const groupLabel = (id) => STAKEHOLDER_GROUPS.find((g) => g.id === id)?.label || '';
const proofOf = (s) => { const u = String(s?.proof || '').trim(); return /^https?:\/\/\S+$/.test(u) ? u : ''; };
/* newsletter / survey proof: a small popup */
/* an icon for each kind of SnD, so the chips aren't plain */
const SND_ICONS = [
  [/ig|instagram|story|feed|reel/i, 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.3 6.7h.01'],
  [/broadcast|blast|group|line|whatsapp/i, 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'],
  [/adlib|mc|mention|speech/i, 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3'],
  [/logo|poster|banner|backdrop|merch|placement/i, 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M9 9h.01'],
  [/press|release|article|news/i, 'M5 4h11v16H5zM16 8h3v10a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h3'],
  [/follow|like|tiktok|subscribe/i, 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  [/booth|stand|sampling|product/i, 'M3 9l2-5h14l2 5M4 9v11h16V9M3 9h18M9 20v-6h6v6'],
];
const sndIcon = (t) => (SND_ICONS.find(([re]) => re.test(t || '')) || [0, 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z'])[1];
const scrollEl = ref(null); const more = ref(false);
const onScroll = () => { const el = scrollEl.value; more.value = !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 6; };
watch(() => data.value, () => nextTick(onScroll));
const postEdit = ref(null); // { it, kind: 'newsletter' | 'pps' }
/* drop a screenshot straight onto "Attach proof": saved in the partner's Drive folder (Post-partnership) */
const dropOver = ref(''); const upBusy = ref('');
async function dropProof(e, it, kind) {
  dropOver.value = ''; const file = e.dataTransfer?.files?.[0]; if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) { rowErr.value = { ...rowErr.value, [it.key]: 'Proof: a photo or a PDF.' }; return; }
  upBusy.value = `${it.key}:${kind}`;
  try {
    const fd = new FormData(); fd.append('file', file, file.name);
    for (const [k, v] of Object.entries({ partner: it.name, partnerId: it.p?.id || '', label: kind === 'pps' ? 'PPS' : 'Newsletter', kind: 'post' })) fd.append(k, v);
    const r = await api('/snd/proof', { method: 'POST', body: fd });
    eds.value[it.key][kind === 'pps' ? 'ppsProof' : 'newsletterProof'] = r.url; touch(it);
  } catch (err) { rowErr.value = { ...rowErr.value, [it.key]: err.message }; } finally { upBusy.value = ''; }
}
const closePost = () => { if (postEdit.value) touch(postEdit.value.it); postEdit.value = null; };
/* bell: who hasn't sent the newsletter / survey yet, grouped by PIC, ready to paste in the department group */
function remind() {
  const text = reminderSnd(items.value.map((it) => ({ name: it.name, pic: it.pic, tab: it.tab, newsletter: eds.value[it.key]?.checks.newsletter, pps: eds.value[it.key]?.checks.pps })));
  msg.value = { title: `Reminder: newsletter & survey (${label.value})`, text: text || `Everyone in ${label.value} has had the newsletter and the survey. 🎉`, noLink: '', group: true };
  onSent = null;
}
const OPTIONAL = [['visit', 'Partner visit'], ['invite', 'Invitation'], ['greeting', 'Greeting cards']];
</script>

<template>
 <div class="snd-view" id="sndView">
  <div class="snd-layout" id="sndPage">
    <!-- ============ left: the month's partners ============ -->
    <div class="card snd-card" id="sndCard">
      <div class="snd-head">
        <h2>Supply and Demand Proof and Finishing a Partner</h2>
        <div class="snd-month"><button type="button" class="icon-btn" aria-label="Previous month" @click="step(-1)">‹</button><b id="sndMonth">{{ label }}</b>
          <button type="button" class="icon-btn" aria-label="Next month" @click="step(1)">›</button>
          <button type="button" class="icon-btn snd-bell" id="sndBell" title="Remind the department: who hasn’t sent the newsletter / survey" aria-label="Reminder message" :disabled="!items.length" @click="remind">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" /></svg></button>
          <button type="button" class="icon-btn snd-refresh" :class="{ spin: busy }" id="sndRefresh" :title="busy ? 'Reading ESSM…' : 'Refresh from ESSM'" :aria-label="busy ? 'Reading ESSM…' : 'Refresh from ESSM'" :aria-busy="busy" :disabled="busy" @click="load(true)">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg></button></div>
      </div>
      <p class="sub snd-sub">This month’s partners in ESSM’s ER and BD “During &amp; Post-Experience” tabs. Fill in each line, then send it to ESSM with the ↑ button.</p>
      <div v-if="err" class="msg err">{{ err }}</div>
      <div ref="scrollEl" class="snd-scroll pane-scroll" :class="{ 'fade-more': more }" id="sndScroll" @scroll.passive="onScroll">
        <div class="snd-table" role="table" aria-label="SnD & finished partners">
          <div class="snd-tr snd-th" role="row">
            <span role="columnheader">Partner</span><span role="columnheader">Supply &amp; demand</span>
            <span role="columnheader">Mandatory <span class="req">*</span></span><span role="columnheader">Optional</span><span role="columnheader" class="snd-c-essm">ESSM</span>
          </div>
          <div v-if="busy && !data" class="hint snd-empty">Reading ESSM…</div>
          <template v-else-if="items.length">
            <div v-for="it in items" :key="it.key" class="snd-tr snd-row" role="row" :data-name="it.name" :data-tab="it.tab" :class="{ dirty: eds[it.key]?.dirty }">
              <span class="snd-c-name" role="cell"><span class="snd-name"><b :title="it.name">{{ it.name }}</b><span v-if="it.p?.stakeholderGroup" class="sg-chip snd-sg" :class="`sg-${it.p.stakeholderGroup}`" :title="groupLabel(it.p.stakeholderGroup)">{{ groupLabel(it.p.stakeholderGroup) }}</span>
                <span class="snd-meta"><span v-if="it.pic" class="snd-pic" :title="`PIC: ${it.pic}`"><svg viewBox="0 0 24 24" width="13" height="13" aria-label="PIC"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /></svg>{{ it.pic }}</span><span class="hint">{{ it.p?.contractEnd || it.end ? `ends ${fmtEnd(it)}` : 'no end date' }}</span></span></span></span>
              <span class="snd-c-supply" role="cell">
                <span class="snd-sum-chips">
                  <template v-if="it.tab === 'er'">
                    <component :is="proofOf(s) ? 'a' : 'span'" v-for="(s, i) in eds[it.key]?.supplies.filter((x) => x.text)" :key="i" class="snd-chip on" :class="{ link: proofOf(s) }"
                      :href="proofOf(s) || undefined" :target="proofOf(s) ? '_blank' : undefined" :rel="proofOf(s) ? 'noopener' : undefined" :title="proofOf(s) ? 'Open the proof' : 'No proof yet'"><svg viewBox="0 0 24 24" width="14" height="14" class="snd-ico" aria-hidden="true"><path :d="sndIcon(s.text)" /></svg>{{ s.text }}<i v-if="!s.proof" class="snd-noproof" title="No proof yet">!</i></component>
                  </template>
                  <template v-else>
                    <span class="snd-chip" :class="{ on: eds[it.key]?.snd }">SnD</span><span class="snd-chip" :class="{ on: eds[it.key]?.finished }">Finished</span>
                    <a v-if="proofOf(eds[it.key])" class="snd-chip on link" :href="proofOf(eds[it.key])" target="_blank" rel="noopener" title="Open the proof">Proof</a><span v-else class="snd-chip">Proof</span>
                  </template>
                </span>
                <button type="button" class="snd-plus snd-input" :title="it.tab === 'er' ? 'Edit the supplies and proofs' : 'SnD, finished and proof'" :aria-label="`Edit supply and demand for ${it.name}`" @click="openSupply(it)">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button>
              </span>
              <span class="snd-c-check snd-c-post" role="cell">
                <span class="snd-post"><span class="snd-post-t">Newsletter <span class="req">*</span></span>
                <button type="button" class="btn ghost small snd-send" @click="newsletter(it)">Send</button>
                <span class="snd-post-row">
                  <label class="gcheck"><input v-model="eds[it.key].checks.newsletter" type="checkbox" :aria-label="`Newsletter sent to ${it.name}`" @change="touch(it)"><i></i></label>
                  <button type="button" class="snd-attach" :class="{ has: eds[it.key].newsletterProof, over: dropOver === it.key + ':newsletter', busy: upBusy === it.key + ':newsletter' }" :data-kind="'newsletter'"
                    :title="eds[it.key].newsletterProof ? 'Newsletter proof attached: click to see or change it' : 'Drop a screenshot here, or click to attach a file or a link'" :aria-label="`Newsletter proof for ${it.name}`"
                    @click="postEdit = { it, kind: 'newsletter' }" @dragover.prevent="dropOver = it.key + ':newsletter'" @dragleave="dropOver = ''" @drop.prevent="dropProof($event, it, 'newsletter')">
                    <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7l-7.8 7.8a1.7 1.7 0 0 1-2.3-2.3l7-7" /></svg>
                    <span>{{ upBusy === it.key + ':newsletter' ? 'Uploading…' : eds[it.key].newsletterProof ? 'Proof ✓' : 'Attach proof' }}</span></button>
                </span>
                </span>
                <span class="snd-post"><span class="snd-post-t">Survey <span class="req">*</span></span>
                <button type="button" class="btn ghost small snd-send" @click="survey(it)">Send</button>
                <span class="snd-post-row">
                  <label class="gcheck"><input v-model="eds[it.key].checks.pps" type="checkbox" :aria-label="`Survey sent to ${it.name}`" @change="touch(it)"><i></i></label>
                  <button type="button" class="snd-attach" :class="{ has: eds[it.key].ppsProof, over: dropOver === it.key + ':pps', busy: upBusy === it.key + ':pps' }" :data-kind="'pps'"
                    :title="eds[it.key].ppsProof ? 'Survey proof attached: click to see or change it' : 'Drop a screenshot here, or click to attach a file or a link'" :aria-label="`Survey proof for ${it.name}`"
                    @click="postEdit = { it, kind: 'pps' }" @dragover.prevent="dropOver = it.key + ':pps'" @dragleave="dropOver = ''" @drop.prevent="dropProof($event, it, 'pps')">
                    <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7l-7.8 7.8a1.7 1.7 0 0 1-2.3-2.3l7-7" /></svg>
                    <span>{{ upBusy === it.key + ':pps' ? 'Uploading…' : eds[it.key].ppsProof ? 'Proof ✓' : 'Attach proof' }}</span></button>
                </span>
                </span>
              </span>
              <span class="snd-c-opt" role="cell">
                <label v-for="[k, t] in OPTIONAL" :key="k" class="gcheck"><input v-model="eds[it.key].checks[k]" type="checkbox" @change="touch(it)"><i></i>{{ t }}</label></span>
              <span class="snd-c-essm" role="cell">
                <button type="button" class="snd-essm" :class="{ busy: sending === it.key }" :disabled="sending === it.key" title="Send to ESSM" :aria-label="`Send ${it.name} to ESSM`" @click="sendEssm(it)">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg></button>
                <span v-if="rowErr[it.key]" class="snd-rowerr">{{ rowErr[it.key] }}</span>
                <span v-else-if="sent[it.key] && !eds[it.key]?.dirty" class="hint ok-hint" :title="partneredNote[it.key] ? `Market Research: ${partneredNote[it.key].join(', ')} → Partnered` : ''">Sent ✓<template v-if="partneredNote[it.key]"><br>MR → Partnered</template></span>
                <span v-else-if="eds[it.key]?.dirty" class="hint">Not sent</span>
              </span>
            </div>
          </template>
          <p v-else-if="data" class="hint snd-empty">No partners in ESSM’s 1.2 tabs for {{ label }}.</p>
        </div>
      </div>
    </div>

    <!-- ============ right: survey due ============ -->
    <aside class="card snd-due-card" id="sndDue" role="status">
      <h3>Time to send the post-partnership survey</h3>
      <p class="sub">Contract ends today (Database), or this month when only ESSM’s end month is known.</p>
      <div class="snd-due-scroll pane-scroll fade-bottom" id="sndDueList">
        <div v-for="x in due" :key="x.name" class="snd-due-row">
          <span class="snd-due-name"><b>{{ x.name }}</b><span class="snd-meta"><span v-if="x.it?.pic || x.pic" class="snd-pic"><svg viewBox="0 0 24 24" width="12" height="12" aria-label="PIC"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /></svg>{{ x.it?.pic || x.pic }}</span><span class="hint">{{ x.when === 'today' ? 'contract ends today' : x.it ? `ends ${fmtEnd(x.it)}` : 'contract ends this month' }}</span></span></span>
          <button type="button" class="btn small" @click="survey(x)">Send now</button>
        </div>
        <p v-if="!due.length" class="hint">Nobody is due the survey {{ ym === nowYm() ? 'right now' : `in ${label}` }}.</p>
      </div>
    </aside>
  </div>

  <Teleport to="body">
    <div v-if="editing && active" class="form-overlay small-form" id="sndOverlay" @pointerdown.self="closeSupply">
      <div class="card form-card" role="dialog" aria-modal="true" :aria-label="`Supply and input: ${editing.name}`">
        <div class="form-card-head"><h2>{{ editing.name }}</h2><button type="button" class="icon-btn" aria-label="Close" @click="closeSupply">×</button></div>
        <template v-if="editing.tab === 'er'">
          <h4>Supply &amp; demand <span class="hint">(up to 8; proof is a photo, a PDF or a link)</span></h4>
          <div v-for="(s, i) in eds[editing.key].supplies" :key="i" class="snd-supply">
            <input v-model="s.text" :list="`sndTypes`" placeholder="IG Story, Group Broadcast, Adlibs…" class="snd-type">
            <FileDrop v-model="s.proof" endpoint="/snd/proof" accept="image/jpeg,image/png,image/webp,application/pdf" kinds="photo or PDF"
              :fields="{ partner: editing.name, partnerId: editing.p?.id || '', label: s.text || 'SnD' }" placeholder="Proof link" />
            <button type="button" class="snd-rm" :aria-label="`Remove ${s.text || 'this SnD'}`" title="Remove this SnD" @click="eds[editing.key].supplies.splice(i, 1)">
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></svg></button>
          </div>
          <datalist id="sndTypes"><option v-for="t in SUGGEST" :key="t" :value="t" /></datalist>
          <button v-if="eds[editing.key].supplies.length < 8" type="button" class="btn ghost small snd-addsnd" @click="eds[editing.key].supplies.push({ text: '', proof: '' })">+ Add SnD</button>
        </template>
        <template v-else>
          <h4>Deals implementation</h4>
          <label class="check"><input v-model="eds[editing.key].snd" type="checkbox"> SnD implemented</label>
          <label class="check"><input v-model="eds[editing.key].finished" type="checkbox"> Event / program finished</label>
          <label>Proof</label>
          <FileDrop v-model="eds[editing.key].proof" endpoint="/snd/proof" accept="image/jpeg,image/png,image/webp,application/pdf" kinds="photo or PDF"
            :fields="{ partner: editing.name, partnerId: editing.p?.id || '', label: 'SnD' }" placeholder="Proof link" />
        </template>
        <p v-if="!editing.p" class="hint">Not found in the Database, so proofs go in the SnD folder.</p>
        <div class="actions snd-actions"><span class="hint">Then press ↑ on the line to send it to ESSM.</span>
          <button type="button" class="btn" id="sndDone" @click="closeSupply">Done</button></div>
      </div>
    </div>
  </Teleport>
  <Teleport to="body">
    <div v-if="postEdit && active" class="form-overlay small-form" id="sndPostOverlay" @pointerdown.self="closePost">
      <div class="card form-card" role="dialog" aria-modal="true" :aria-label="`${postEdit.kind === 'pps' ? 'Survey' : 'Newsletter'} proof: ${postEdit.it.name}`">
        <div class="form-card-head"><h2>{{ postEdit.kind === 'pps' ? 'Post-partnership survey' : 'Newsletter' }} proof · {{ postEdit.it.name }}</h2>
          <button type="button" class="icon-btn" aria-label="Close" @click="closePost">×</button></div>
        <p class="hint">One screenshot of the message you sent (or a link). Saved in the partner’s Drive folder, under “Post-partnership”.</p>
        <FileDrop v-model="eds[postEdit.it.key][postEdit.kind === 'pps' ? 'ppsProof' : 'newsletterProof']" endpoint="/snd/proof" accept="image/jpeg,image/png,image/webp,application/pdf" kinds="photo or PDF"
          :fields="{ partner: postEdit.it.name, partnerId: postEdit.it.p?.id || '', label: postEdit.kind === 'pps' ? 'PPS' : 'Newsletter', kind: 'post' }" placeholder="Proof link" input-id="sndPostLink" />
        <div class="actions snd-actions"><span class="hint">Then press ↑ on the line to send it to ESSM.</span>
          <button type="button" class="btn" id="sndPostDone" @click="closePost">Done</button></div>
      </div>
    </div>
  </Teleport>
  <MessageDraft v-if="msg" v-bind="msg" @close="msg = null" @sent="onSent && onSent()" />
 </div>
</template>
