<script setup>
// Support requests: a functional or an OC asks ER's teams (NM, PR, Outreach) and/or BD's SBG for operational support
// (a company visit, transport, a venue, a speaker…). The chosen teams are e-mailed; anyone can move a request along
// (sent → in progress → in discussion → secured, or rejected and finding another), and a secured one can be logged in Collabs.
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api.js';
import { contactText } from '@shared/logic.js';
import { user, userForServer, partners, loadPartners, navTo, collabPrefill } from '../store.js';
import { DEPT_COLORS, FOR_DEPTS, OC_PROJECTS, SUPPORT_TYPES, TOR_REQUIRED, AUDIENCES, ASSIGNEES, STAKEHOLDERS, FIELD_KINDS, supportBrief, supportMissing, typeLabel, statusLabel, assigneeShort, assignGroups, torFiles, torLinks, isUrl } from '@shared/support.js';
import SIcon from '../components/SIcon.vue';
import SupportDetail from '../components/SupportDetail.vue';
import Physmar from '../components/Physmar.vue';

const props = defineProps({ active: Boolean });
const data = ref(null); const err = ref(''); const busy = ref(false);
async function load() { busy.value = true; try { data.value = await api('/support'); err.value = ''; } catch (e) { err.value = e.message; } finally { busy.value = false; } }
watch(() => props.active, (a) => { if (a) { load(); if (!partners.value.length) loadPartners(); } }, { immediate: true });

const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const reqs = computed(() => data.value?.requests || []);
const open = computed(() => reqs.value.filter((r) => r.status !== 'secured').sort((a, b) => a.neededBy.localeCompare(b.neededBy)));
const done = computed(() => reqs.value.filter((r) => r.status === 'secured').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')));
const all = ref(false); const showDone = ref(false);
const shownOpen = computed(() => (all.value ? open.value : open.value.slice(0, 5)));
const tint = (dept) => ({ '--c': DEPT_COLORS[String(dept).split(' ')[0]] || DEPT_COLORS.OC });
const fmt = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const daysLeft = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 864e5);
const dueText = (iso) => { const d = daysLeft(iso); return d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'Due today' : d === 1 ? '1 day left' : `${d} days left`; };
const dueCls = (iso) => { const d = daysLeft(iso); return d < 0 ? 'late' : d <= 3 ? 'soon' : d <= 7 ? 'near' : ''; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const viewing = ref(null);
const openDetail = (r) => { viewing.value = r.id; };
const viewed = computed(() => reqs.value.find((r) => r.id === viewing.value) || null);
function logCollab(r) {
  collabPrefill.value = { partner: r.partner, explanation: `${r.byDept} needed ${r.brief}; secured by ${r.doneBy || r.assign.map(assigneeShort).join(' & ')} through ERBD Site’s support requests.`, date: (r.doneAt || '').slice(0, 10) };
  viewing.value = null; navTo.value = 'collab';
}

// the form
const formOpen = ref(false);
const blank = () => ({ byDept: user.value.dept && FOR_DEPTS.includes(user.value.dept) ? user.value.dept : '', ocOf: '', contact: contactText(user.value), type: '', details: { persona: [] }, partner: '', neededBy: '', assign: [], notes: '', torLinks: [''], fields: [] });
const f = ref(blank());
const tors = ref([]); const torOver = ref(false); // ToR files chosen now (more than one is fine)
const tried = ref(false); const sending = ref(false); const msg = ref(null);
const deptLabel = computed(() => (f.value.byDept === 'OC' ? `OC ${f.value.ocOf.trim()}`.trim() : f.value.byDept.startsWith('OC:') ? `OC ${f.value.byDept.slice(3)}` : f.value.byDept));
const torNeeded = computed(() => TOR_REQUIRED.includes(f.value.type));
const payload = computed(() => ({ ...f.value, byDept: deptLabel.value, torLinks: f.value.torLinks.map((x) => x.trim()).filter(Boolean),
  hasTor: tors.value.length > 0 || keptTors.value.length > 0 || f.value.torLinks.some(isUrl), fields: f.value.fields.map(({ file, ...x }) => x), keepTors: keptTors.value.map((x) => x.url) }));
const missing = computed(() => {
  const m = supportMissing(payload.value);
  if (f.value.byDept === 'OC' && !f.value.ocOf.trim()) m.unshift('which project');
  if (f.value.fields.some((x) => x.kind === 'file' && !x.file && !x.keepFile)) m.push('the files for the added fields');
  if (f.value.fields.some((x) => x.kind === 'link' && x.value && !isUrl(x.value))) m.push('working links in the added fields');
  return m;
});
const bad = (k) => tried.value && missing.value.some((m) => m.includes(k));
const brief = computed(() => (f.value.type ? supportBrief(f.value.type, f.value.details, f.value.partner) : ''));
const togglePersona = (x) => { const p = f.value.details.persona; const i = p.indexOf(x); if (i >= 0) p.splice(i, 1); else p.push(x); };
const toggleAssign = (x) => { const a = f.value.assign; const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); else a.push(x); };
const inDb = computed(() => partners.value.some((p) => p.name.toLowerCase() === f.value.partner.trim().toLowerCase()));
const pickType = (k) => { f.value.type = k; f.value.details = { persona: [] }; if (k !== 'other') f.value.fields = []; };
function takeTor(list) {
  torOver.value = false;
  for (const file of [...(list || [])]) {
    if (!/\.(pdf|docx?)$/i.test(file.name)) { msg.value = { ok: false, text: 'Upload the terms of reference as PDF or Word (.docx) files.' }; continue; }
    if (file.size > 8 * 1024 * 1024) { msg.value = { ok: false, text: `${file.name} is over 8 MB.` }; continue; }
    if (tors.value.length + keptTors.value.length < 6) tors.value = [...tors.value, file];
  }
}
const addMenu = ref(false);
function addField(kind) { f.value.fields.push({ kind, label: kind === 'file' ? 'Photo' : kind === 'link' ? 'Link' : '', value: '', file: null }); addMenu.value = false; nextTick(() => document.querySelector(`#supField${f.value.fields.length - 1}L`)?.focus()); }
const fieldFile = (x, e) => { const file = e.target.files?.[0]; if (file && file.size > 8 * 1024 * 1024) { msg.value = { ok: false, text: 'That file is over 8 MB.' }; return; } x.file = file || null; };

// the ToR template (uploaded by a developer)
const tpl = computed(() => data.value?.template || null);
const tplMenu = ref(false); const copied = ref(false);
const tplFileUrl = '/api/support/template/file';
const tplView = computed(() => (!tpl.value ? '' : tpl.value.drive || (tpl.value.file && /pdf/.test(tpl.value.mime) ? tplFileUrl : '') || tpl.value.link || ''));
const tplShare = computed(() => (!tpl.value ? '' : tpl.value.drive || tpl.value.link || `${location.origin}${tplFileUrl}`));
async function copyTpl() { try { await navigator.clipboard.writeText(tplShare.value); } catch { /* old browsers */ } copied.value = true; setTimeout(() => { copied.value = false; }, 1600); }

// editing your own request (the files you attached stay unless you replace them)
const editingId = ref(''); const keptTors = ref([]); const editMenu = ref(false);
const me = () => String(user.value.name || '').trim().toLowerCase();
const myOpen = computed(() => open.value.filter((r) => r.by.toLowerCase() === me()));
function openEdit(r) {
  editMenu.value = false; viewing.value = null;
  const oc = OC_PROJECTS.find((p) => r.byDept === `OC ${p}`);
  f.value = { byDept: oc ? `OC:${oc}` : /^OC /.test(r.byDept) ? 'OC' : r.byDept, ocOf: !oc && /^OC /.test(r.byDept) ? r.byDept.slice(3) : '', type: r.type,
    details: { persona: [], ...JSON.parse(JSON.stringify(r.details || {})) }, partner: r.partner || '', neededBy: r.neededBy, assign: [...r.assign], notes: r.notes || '', contact: r.contact || contactText(user.value),
    torLinks: torLinks(r).length ? [...torLinks(r)] : [''],
    fields: (r.fields || []).map((x) => ({ kind: x.kind, label: x.label, value: x.value || '', file: null, keepFile: x.file || null })) };
  keptTors.value = [...torFiles(r)]; tors.value = []; tried.value = false; msg.value = null; editingId.value = r.id;
  formOpen.value = true; nextTick(() => document.querySelector('#supportForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
function closeForm() { formOpen.value = false; editingId.value = ''; }
function openForm() { editingId.value = ''; keptTors.value = []; f.value = blank(); tors.value = []; formOpen.value = true; nextTick(() => document.querySelector('#supportForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
const lastSentId = ref('');
const prevConfirm = ref(null); // “Back to the confirmation”: closes the form, the sent message comes back
function reopenSent() { const r = reqs.value.find((x) => x.id === lastSentId.value); if (r) { prevConfirm.value = { msg: msg.value, id: lastSentId.value }; openEdit(r); msg.value = null; lastSentId.value = ''; } }
function backToConfirm() { const c = prevConfirm.value; closeForm(); msg.value = c.msg; lastSentId.value = c.id; prevConfirm.value = null; }
async function submit() {
  lastSentId.value = '';
  tried.value = true; msg.value = null;
  if (missing.value.length) return;
  sending.value = true;
  try {
    const fd = new FormData();
    const { hasTor, ...p } = payload.value;
    fd.append('payload', JSON.stringify({ ...p, user: userForServer() }));
    for (const x of tors.value) fd.append('tor', x, x.name);
    f.value.fields.forEach((x, i) => { if (x.kind === 'file' && x.file) fd.append(`field${i}`, x.file, x.file.name); });
    if (editingId.value) {
      await api(`/support/${editingId.value}`, { method: 'PUT', body: fd });
      msg.value = { ok: true, text: 'Your request is updated.' };
      f.value = blank(); tors.value = []; keptTors.value = []; tried.value = false; formOpen.value = false; editingId.value = ''; await load();
      return;
    }
    const out = await api('/support', { method: 'POST', body: fd });
    msg.value = { ok: true, text: out.team ? (out.mailed ? `Sent. ${out.mailed} of ${out.team} ${out.team === 1 ? 'person was' : 'people were'} e-mailed.` : (/^(ERBD Site just hit|E-mails from ERBD Site)/.test(out.mailError || '') ? `Saved. ${out.mailError}` : `Saved, but the e-mails didn’t go out${out.mailError ? ` (${out.mailError})` : ''}.`)) : 'Saved. No one is on those teams’ e-mail lists yet (a developer adds them in Settings).' };
    const mineBefore = new Set(reqs.value.map((x) => x.id));
    f.value = blank(); tors.value = []; tried.value = false; formOpen.value = false; await load();
    lastSentId.value = (out.request?.id || out.id || reqs.value.find((x) => !mineBefore.has(x.id))?.id) || '';
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { sending.value = false; }
}
</script>

<template>
  <div class="sup-page" id="supportView">
    <div class="sup-cols">
    <Physmar :active="active" />
    <div class="card sup-side" data-sec="support-list">
      <div class="tr-head"><div><h2>Product Support requests</h2>
        <p class="sub">Functionals and OCs ask ER and SBG for support. Click one to see it all.</p></div>
        <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" title="Refresh" aria-label="Refresh" @click="load"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button></div>
      <div v-if="err" class="msg err">{{ err }}</div>
      <div v-if="msg?.ok" class="msg ok" id="supMsg">{{ msg.text }} <button v-if="lastSentId" type="button" class="btn ghost small" id="supBack" @click="reopenSent">← Back to what I sent</button></div>
      <p v-if="data && !open.length" class="hint">No ongoing requests.</p>
      <div class="sup-list" :class="{ fades: !all && open.length > 5 }" id="supList">
        <button v-for="r in shownOpen" :key="r.id" type="button" class="sup-card" :style="tint(r.byDept)" :data-id="r.id" @click="openDetail(r)">
          <span class="sup-ico"><SIcon :name="r.type" :size="22" /></span>
          <span class="sup-main">
            <span class="sup-top"><span class="sup-type">{{ typeLabel(r.type) }}</span><span class="sup-dept">{{ r.byDept }}</span>
              <span class="sup-st" :class="`st-${r.status}`">{{ statusLabel(r.status) }}</span></span>
            <b class="sup-brief">{{ cap(r.brief) }}</b>
            <span class="sup-meta"><span v-if="r.partner">Target partner: <b>{{ r.partner }}</b></span>
              <span>For: <span v-for="g in assignGroups(r.assign)" :key="g" class="sup-as">{{ g }}</span></span>
              <span v-if="torFiles(r).length || torLinks(r).length" class="sup-hastor"><SIcon name="file" :size="13" /> ToR</span></span>
          </span>
          <span class="sup-due sup-req" :class="dueCls(r.neededBy)"><span class="sup-who"><b>{{ r.by }}</b><small v-if="r.contact">{{ r.contact }}</small></span>
            <small class="sup-left">{{ dueText(r.neededBy) }} · needed by {{ fmt(r.neededBy) }}</small></span>
        </button>
      </div>
      <div class="actions sup-foot">
        <button v-if="open.length > 5" type="button" class="btn ghost small" @click="all = !all">{{ all ? 'Show less' : `Show all ${open.length}` }}</button>
        <button type="button" class="btn" id="supNew" @click="formOpen && !editingId ? (formOpen = false) : openForm()">{{ formOpen && !editingId ? 'Close the form' : '+ New request' }}</button>
        <span class="sup-editwrap"><button type="button" class="btn ghost" id="supEdit" :disabled="!myOpen.length" :title="myOpen.length ? '' : 'You have no ongoing requests'" @click="myOpen.length === 1 ? openEdit(myOpen[0]) : (editMenu = !editMenu)">Edit request</button>
          <span v-if="editMenu" class="sup-editmenu"><button v-for="r in myOpen" :key="r.id" type="button" class="chip-pick" @click="openEdit(r)">{{ cap(r.brief) }}</button></span></span>
      </div>
      <details v-if="done.length" class="sup-donebox" :open="showDone" @toggle="showDone = $event.target.open">
        <summary>Secured ({{ done.length }})</summary>
        <div v-for="r in done" :key="r.id" class="sup-card done" :style="tint(r.byDept)" :data-id="r.id">
          <span class="sup-ico"><SIcon :name="r.type" :size="22" /></span>
          <span class="sup-main" role="button" tabindex="0" @click="openDetail(r)"><span class="sup-top"><span class="sup-type">{{ typeLabel(r.type) }}</span><span class="sup-dept">{{ r.byDept }}</span></span>
            <b class="sup-brief">{{ cap(r.brief) }}</b>
            <span class="sup-meta"><span>Secured by <b>{{ r.doneBy || '—' }}</b> on {{ fmt((r.doneAt || '').slice(0, 10)) }}</span><span v-if="r.partner">with <b>{{ r.partner }}</b></span></span></span>
          <span class="sup-actions"><button type="button" class="btn ghost small" @click="logCollab(r)">Log in Collabs →</button></span>
        </div>
      </details>
    </div>

    </div>

    <Teleport to="body">
    <div v-if="formOpen && active" class="form-overlay" id="supportOverlay" @pointerdown.self="closeForm">
    <div class="card form-card" id="supportForm" data-sec="support-form" role="dialog" aria-modal="true" :aria-label="editingId ? 'Edit your support request' : 'New support request'">
      <div class="form-card-head"><h2>{{ editingId ? 'Edit your support request' : 'New support request' }}</h2><button v-if="prevConfirm && editingId === prevConfirm.id" type="button" class="btn ghost small" id="supFwd" @click="backToConfirm">Back to the confirmation →</button><button type="button" class="icon-btn" id="supClose" title="Close" aria-label="Close" @click="closeForm">×</button></div>
      <div class="grid">
        <div><label>Requested by</label><input :value="user.name" readonly id="supBy"></div>
        <div><label>Your LINE / WhatsApp <span class="req">*</span> <span class="opt">(shown with your request)</span></label><input v-model="f.contact" id="supContact" placeholder="LINE: yourid / WA: 0812…" :class="{ bad: bad('LINE or WhatsApp') }"></div>
        <div><label>For <span class="req">*</span></label>
          <select v-model="f.byDept" id="supDept" :class="{ bad: bad('department') }"><option value="" disabled>Your functional, or an OC</option>
            <optgroup label="Functionals"><option v-for="d in FOR_DEPTS" :key="d" :value="d">{{ d }}</option></optgroup>
            <optgroup label="OC of a project"><option v-for="p in OC_PROJECTS" :key="p" :value="`OC:${p}`">OC {{ p }}</option><option value="OC">OC of another project…</option></optgroup></select></div>
        <div v-if="f.byDept === 'OC'" class="full"><label>Which project <span class="req">*</span></label><input v-model="f.ocOf" id="supOc" placeholder="e.g. Local Conference 2027" :class="{ bad: bad('which project') }"></div>
        <div class="full"><label>What do you need? <span class="req">*</span></label>
          <div class="sup-types" id="supTypes" :class="{ bad: bad('what you need') }"><button v-for="[k, l] in SUPPORT_TYPES" :key="k" type="button" class="sup-tpick" :class="{ on: f.type === k }" :data-type="k" @click="pickType(k)"><SIcon :name="k" :size="20" /><span>{{ l }}</span></button></div></div>
      </div>

      <div v-if="f.type" class="grid sup-fields">
        <template v-if="f.type === 'company' || f.type === 'agenda'">
          <div class="full"><label>What for <span class="opt">(optional)</span></label><input v-model="f.details.purpose" id="supPurpose" :placeholder="f.type === 'company' ? 'e.g. a benchmarking visit for 20 OC members' : 'e.g. a sharing session at their office'"></div></template>
        <template v-else-if="f.type === 'transport'">
          <div><label>For how many people <span class="req">*</span></label><input v-model.number="f.details.people" type="number" min="1" id="supPeople" :class="{ bad: bad('how many people') }"></div><div class="sup-gap" />
          <div><label>From <span class="req">*</span></label><input v-model="f.details.from" id="supFrom" placeholder="e.g. FT UI, Depok" :class="{ bad: bad('from where') }"></div>
          <div><label>To <span class="req">*</span></label><input v-model="f.details.to" id="supTo" placeholder="e.g. Kebun Raya Bogor" :class="{ bad: bad('to where') }"></div></template>
        <template v-else-if="f.type === 'financial'">
          <div><label>How many financial partners <span class="req">*</span></label><input v-model.number="f.details.count" type="number" min="1" id="supCount" :class="{ bad: bad('financial partners') }"></div>
          <div><label>For <span class="opt">(optional)</span></label><input v-model="f.details.purpose" placeholder="e.g. Global Village prize pool"></div></template>
        <template v-else-if="f.type === 'venue'">
          <div><label>For how many people <span class="req">*</span></label><input v-model.number="f.details.people" type="number" min="1" id="supPeople" :class="{ bad: bad('how many people') }"></div>
          <div><label>When <span class="req">*</span></label><input v-model="f.details.when" id="supWhen" placeholder="e.g. 14 Feb 2027, 09:00–15:00" :class="{ bad: bad('when') }"></div>
          <div><label>Preferred area <span class="req">*</span></label><input v-model="f.details.area" id="supArea" placeholder="e.g. Depok or South Jakarta" :class="{ bad: bad('preferred area') }"></div></template>
        <template v-else-if="f.type === 'speaker'">
          <div><label>With whom <span class="opt">(if any)</span></label><input v-model="f.details.who" id="supWho" placeholder="e.g. someone from Kemlu"></div>
          <div><label>About what <span class="req">*</span></label><input v-model="f.details.topic" id="supTopic" placeholder="e.g. youth diplomacy" :class="{ bad: bad('the topic') }"></div>
          <div><label>Audience <span class="req">*</span></label><div class="chip-picks" :class="{ bad: bad('the audience') }"><button v-for="a in AUDIENCES" :key="a" type="button" class="chip-pick" :class="{ on: f.details.persona.includes(a) }" @click="togglePersona(a)">{{ a }}</button></div></div>
          <div><label>How many in the audience <span class="req">*</span></label><input v-model.number="f.details.audience" type="number" min="1" id="supAudience" :class="{ bad: bad('in the audience') }"></div></template>
        <template v-else-if="f.type === 'other'">
          <div class="full"><label>What you need <span class="req">*</span></label><textarea v-model="f.details.text" rows="3" id="supText" :class="{ bad: bad('what you need') }" /></div>
          <div v-for="(x, i) in f.fields" :key="i" class="full sup-cfield" :data-kind="x.kind">
            <div class="sup-cf-head"><input v-model="x.label" class="sup-cf-label" :id="`supField${i}L`" placeholder="Name this field (e.g. Dress code)" :class="{ bad: tried && !x.label.trim() }">
              <span class="sup-cf-kind">{{ FIELD_KINDS.find((k) => k[0] === x.kind)[1] }}</span><button type="button" class="x" title="Remove this field" @click="f.fields.splice(i, 1)">×</button></div>
            <textarea v-if="x.kind === 'long'" v-model="x.value" rows="3" :id="`supField${i}`" />
            <input v-else-if="x.kind === 'text'" v-model="x.value" :id="`supField${i}`">
            <input v-else-if="x.kind === 'link'" v-model="x.value" :id="`supField${i}`" placeholder="https://…" :class="{ bad: tried && x.value && !isUrl(x.value) }">
            <span v-else-if="x.keepFile && !x.file" class="sup-file kept"><SIcon name="image" :size="18" /><span>{{ x.keepFile.name }} (kept)</span><button type="button" class="x" title="Replace" @click="x.keepFile = null">×</button></span>
            <label v-else class="sup-file" :class="{ bad: tried && !x.file }"><input type="file" class="sr-only" :id="`supField${i}`" @change="fieldFile(x, $event)"><SIcon name="image" :size="18" /><span>{{ x.file ? x.file.name : 'Choose a photo or file (up to 8 MB)' }}</span></label>
          </div>
          <div class="full sup-addfield"><button type="button" class="btn ghost small" id="supAddField" @click="addMenu = !addMenu"><SIcon name="plus" :size="15" /> Add a field</button>
            <div v-if="addMenu" class="sup-addmenu"><button v-for="[k, l] in FIELD_KINDS" :key="k" type="button" class="chip-pick" :data-kind="k" @click="addField(k)">{{ l }}</button></div>
            <span class="hint">Anything else they need to know: a dress code, a photo of the place, a budget link…</span></div></template>
      </div>

      <div v-if="f.type" class="sup-tor-head"><label for="supTorLink">Terms of reference <span v-if="torNeeded" class="req">*</span><span v-else class="opt">(optional)</span></label>
        <div class="sup-tpl"><button type="button" class="btn ghost small" id="supTplBtn" @click="tplMenu = !tplMenu"><SIcon name="file" :size="15" /> See a template</button>
          <div v-if="tplMenu" class="sup-tpl-menu" id="supTplMenu">
            <template v-if="tpl"><b>{{ tpl.name || 'ToR template' }}</b>
              <a v-if="tplView" :href="tplView" target="_blank" rel="noopener" class="chip-pick"><SIcon name="eye" :size="14" /> View</a>
              <a v-if="tpl.file" :href="`${tplFileUrl}?dl=1`" class="chip-pick" download><SIcon name="download" :size="14" /> Download</a>
              <button type="button" class="chip-pick" @click="copyTpl"><SIcon name="copy" :size="14" /> {{ copied ? 'Copied ✓' : 'Copy link' }}</button></template>
            <span v-else class="hint">No template yet. A developer adds it in Settings.</span></div></div></div>
      <div v-if="f.type" class="sup-tor" id="supTorBox" :class="{ bad: bad('terms of reference') }">
        <div class="sup-tor-row">
          <div class="sup-tor-files">
            <label class="sup-tor-drop" :class="{ over: torOver }" @dragover.prevent="torOver = true" @dragleave="torOver = false" @drop.prevent="takeTor($event.dataTransfer?.files)">
              <input type="file" class="sr-only" id="supTor" multiple accept=".pdf,.doc,.docx" @change="takeTor($event.target.files); $event.target.value = ''">
              <SIcon name="file" :size="22" /><span><b>{{ tors.length || keptTors.length ? 'Add another file' : 'Upload the ToR' }}</b><small>PDF or Word (.docx), drop or click; several are fine</small></span></label>
            <span v-for="(x, i) in keptTors" :key="`k${i}`" class="sup-tor-chip kept"><SIcon name="file" :size="15" />{{ x.name }} <small>kept</small><button type="button" class="x" title="Remove" @click="keptTors.splice(i, 1)">×</button></span>
            <span v-for="(x, i) in tors" :key="`n${i}`" class="sup-tor-chip"><SIcon name="file" :size="15" />{{ x.name }}<button type="button" class="x" title="Remove" @click="tors.splice(i, 1)">×</button></span>
          </div>
          <span class="sup-or" aria-hidden="true">/</span>
          <div class="sup-tor-link">
            <div v-for="(l, i) in f.torLinks" :key="i" class="sup-linkin"><SIcon name="link" :size="17" /><input v-model="f.torLinks[i]" :id="i ? `supTorLink${i}` : 'supTorLink'" placeholder="Paste a link to the ToR (Google Docs, Drive…)" :class="{ bad: tried && l && !isUrl(l) }">
              <button v-if="f.torLinks.length > 1" type="button" class="x" title="Remove" @click="f.torLinks.splice(i, 1)">×</button></div>
            <button v-if="f.torLinks.length < 8" type="button" class="btn ghost small" id="supAddLink" @click="f.torLinks.push('')">+ Add another link</button>
          </div>
        </div>
      </div>
      <p v-if="f.type" class="sup-tor-note">No PDF or Word file yet? A link is enough. Please make your ToR accessible to commenters.</p>

      <div v-if="f.type" class="grid">
        <div class="full"><label>Notes <span class="opt">(if any)</span></label><textarea v-model="f.notes" rows="2" id="supNotes" placeholder="Anything that helps: what you’ve tried, who you’ve contacted, preferences…" /></div>
        <div><label>Target partner <span class="opt">(if any; from the database or someone new)</span></label><input v-model="f.partner" id="supPartner" list="supPartners" placeholder="Pick or type a name">
          <datalist id="supPartners"><option v-for="p in partners" :key="p.id" :value="p.name" /></datalist>
          <p v-if="f.partner.trim()" class="hint">{{ inDb ? 'In the Partner Database.' : 'Not in the Partner Database yet.' }}</p></div>
        <div><label>Needed by <span class="req">*</span></label><input v-model="f.neededBy" type="date" :min="today()" id="supNeeded" :class="{ bad: bad('needed by') }"></div>
        <div class="full"><label>Ask <span class="req">*</span></label>
          <div class="sup-stake" id="supAssign" role="group" aria-label="Teams to ask" :class="{ bad: bad('who to ask') }">
            <button v-for="[k, dpt, l] in ASSIGNEES" :key="k" type="button" class="sup-stk" :class="{ on: f.assign.includes(k) }" :data-as="k" :aria-pressed="f.assign.includes(k)" @click="toggleAssign(k)">
              <span class="sup-stk-tick" aria-hidden="true">✓</span><b>{{ l }}</b><small>{{ dpt }}</small>
              <span class="sup-stk-list"><span v-for="s in STAKEHOLDERS[k]" :key="s">{{ s }}</span></span></button></div>
          <p class="hint">Pick the team(s) whose stakeholders match your target partner. Everyone on the chosen teams gets an e-mail.</p></div>
      </div>
      <div v-if="tried && missing.length" class="msg err" id="supMissing">Still needed: {{ missing.join(', ') }}.</div>
      <div v-if="msg && !msg.ok" class="msg err">{{ msg.text }}</div>
      <div class="actions"><button v-if="editingId" type="button" class="btn ghost" @click="formOpen = false; editingId = ''">Cancel</button><button type="button" class="btn" id="supSend" :disabled="sending" @click="submit">{{ sending ? 'Saving…' : editingId ? 'Save the changes' : 'Send the request' }}</button></div>
    </div>
    </div>
    </Teleport>

    <SupportDetail v-if="viewed" :r="viewed" @close="viewing = null" @changed="load" @collab="logCollab" @edit="openEdit" />
  </div>
</template>
