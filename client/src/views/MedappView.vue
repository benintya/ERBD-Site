<script setup>
import ProofDrop from '../components/ProofDrop.vue';
import IgMentions from '../components/IgMentions.vue';
// Media appearance: the leaderboard, a form into national's MedApp tracker, this month's rows; and press release requests.
import { computed, ref, toRaw, toRef, watch } from 'vue';
import { user, config } from '../store.js';
import { useTracker } from '../trackers.js';
import { MEDAPP_FOCUS, MEDAPP_DETAIL, MEDAPP_TYPE, MEDAPP_PLATFORM } from '@shared/trackers.js';
import Leaderboard from '../components/Leaderboard.vue';
import TrackerEntries from '../components/TrackerEntries.vue';
import MonthPicker from '../components/MonthPicker.vue';
import PressRelease from '../components/PressRelease.vue';
import BlogRequest from '../components/BlogRequest.vue';
import SectionForm from '../components/SectionForm.vue';
import SectionBuilder from '../components/SectionBuilder.vue';
import { useSections } from '../sections.js';
import CompareLcs from '../components/CompareLcs.vue';

const props = defineProps({ active: Boolean });
const part = ref('medapp');
// custom request sections (anyone can add one)
const secs = useSections('medapp'); const building = ref(null);
watch(() => props.active, (a) => { if (a) secs.load(); }, { immediate: true });
const curSec = computed(() => secs.items.value.find((x) => `sec:${x.id}` === part.value));
function onBuilt(r) { building.value = null; secs.items.value = r.items; if (r.item) part.value = `sec:${r.item.id}`; }
function onRemoved(r) { building.value = null; secs.items.value = r.items; part.value = 'medapp'; }
const { ym, data, busy, err, load, send, sending, sendMsg } = useTracker('medapp', toRef(props, 'active'));
const blank = () => ({ pic: user.value.name || '', focus: '', detail: '', type: '', platform: '', partner: '', published: '', link: '' });
const f = ref(blank());
// a tagged Instagram post: its link, the poster as partner, its date, Instagram as the platform
function useIg(p) {
  f.value.link = p.link; if (!f.value.partner) f.value.partner = p.by ? `@${p.by}` : '';
  if (p.at) f.value.published = new Date(Date.parse(p.at) + 7 * 3600e3).toISOString().slice(0, 10);
  const ig = MEDAPP_PLATFORM.find((x) => /instagram/i.test(x)); if (ig && !f.value.platform) f.value.platform = ig;
}
const tried = ref(false);
const bad = (k) => tried.value && !String(f.value[k] || '').trim();
const ready = computed(() => Object.keys(blank()).every((k) => String(f.value[k]).trim()));
const cmp = ref(false);
const formOpen = ref(false); // the new-submission form opens as a small popup
function submit() { tried.value = true; if (!ready.value) return; confirmed.value = null; const copy = keep(f.value); send(f.value, () => { sentCopy.value = copy; f.value = blank(); tried.value = false; }); }
// what was just sent, so it can be put back in the form to check (or fix and send again)
const sentCopy = ref(null);
const keep = (x) => { try { return structuredClone(toRaw(x)); } catch { return JSON.parse(JSON.stringify(x)); } };
// “Back to what I sent” keeps the confirmation, so “Back to the confirmation” can return to it without sending again
const confirmed = ref(null);
function backToDraft() { confirmed.value = { copy: sentCopy.value, msg: sendMsg.value }; f.value = keep(sentCopy.value); sentCopy.value = null; sendMsg.value = null; }
function backToConfirm() { sentCopy.value = confirmed.value.copy; sendMsg.value = confirmed.value.msg; confirmed.value = null; f.value = blank(); tried.value = false; }
</script>

<template>
  <div id="medappView" class="tr-page">
    <div class="tr-topbar">
      <div class="sec-segwrap"><div class="seg" role="tablist">
        <button type="button" id="maPartMedapp" :class="{ on: part === 'medapp' }" @click="part = 'medapp'">Media appearance</button>
        <button type="button" id="maPartPr" :class="{ on: part === 'pr' }" @click="part = 'pr'">Press release request</button>
        <button type="button" id="maPartBlog" :class="{ on: part === 'blog' }" @click="part = 'blog'">Blog article request</button>
        <button v-for="x in secs.items.value" :key="x.id" type="button" class="sec-seg" :data-section="x.id" :class="{ on: part === `sec:${x.id}` }" @click="part = `sec:${x.id}`">{{ x.name }}</button>
      </div>
      <button type="button" class="btn ghost small sec-new" id="maNewSection" title="Add a new kind of request, with your own fields" @click="building = { area: 'medapp' }">+ New section</button></div>
      <MonthPicker v-if="part === 'medapp'" v-model="ym" :months="data?.months" :busy="busy" :sheet-url="data?.sheetUrl" @refresh="load" />
    </div>
    <template v-if="part === 'medapp'">
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="tr-split">
        <div class="tr-col">
          <Leaderboard :board="data?.board" :target="data?.target" :ym="ym" label="Media appearance" unit="medapp" award="Most media appearances" @compare="cmp = true" />
          <!-- potential media appearances: hidden unless a developer switches them on (Settings > Instagram) -->
          <IgMentions v-if="config.igMentionsShow" class="card" :active="active && part === 'medapp'" @use="(p) => { useIg(p); formOpen = true; }" />
        </div>
        <div class="card tr-list" data-sec="medapp-list"><div class="tr-listhead"><h2>Submissions</h2><button type="button" class="btn small tr-addnew" id="maNew" @click="formOpen = true">+ Add new MedApp</button></div>
          <TrackerEntries :entries="data?.entries" :comments="data?.comments" :title="(e) => `${e.type || 'Appearance'} on ${e.partner}`" /></div>
      </div>
      <Teleport to="body">
      <div v-if="formOpen && active" class="form-overlay small-form" id="maOverlay" @pointerdown.self="formOpen = false">
      <div class="card form-card ma-form-card" data-sec="medapp-form" role="dialog" aria-modal="true" aria-label="New media appearance">
        <div class="ma-form-split"><div class="ma-form-main">
        <div class="form-card-head"><h2>New media appearance</h2><button type="button" class="icon-btn" id="maClose" title="Close" aria-label="Close" @click="formOpen = false">×</button></div>
        <div class="grid">
          <div><label>PIC <span class="req">*</span></label><input v-model="f.pic" id="maPic" :class="{ bad: bad('pic') }"></div>
          <div><label>Partner name <span class="req">*</span></label><input v-model="f.partner" id="maPartner" placeholder="GNFI" :class="{ bad: bad('partner') }"></div>
          <div><label>Topic focus <span class="req">*</span></label><select v-model="f.focus" id="maFocus" :class="{ bad: bad('focus') }"><option value="" disabled>Choose</option><option v-for="o in MEDAPP_FOCUS" :key="o">{{ o }}</option></select></div>
          <div><label>Topic detail <span class="req">*</span></label><select v-model="f.detail" id="maDetail" :class="{ bad: bad('detail') }"><option value="" disabled>Choose</option><option v-for="o in MEDAPP_DETAIL" :key="o">{{ o }}</option></select></div>
          <div><label>Type of appearance <span class="req">*</span></label><select v-model="f.type" id="maType" :class="{ bad: bad('type') }"><option value="" disabled>Choose</option><option v-for="o in MEDAPP_TYPE" :key="o">{{ o }}</option></select></div>
          <div><label>Platform <span class="req">*</span></label><select v-model="f.platform" id="maPlatform" :class="{ bad: bad('platform') }"><option value="" disabled>Choose</option><option v-for="o in MEDAPP_PLATFORM" :key="o">{{ o }}</option></select></div>
          <div><label>Date published <span class="req">*</span></label><input v-model="f.published" type="date" id="maPublished" :class="{ bad: bad('published') }"></div>
          <div class="full"><label>Proof <span class="req">*</span> <span class="opt">(the published page, or a screenshot of it)</span></label><ProofDrop v-model="f.link" kind="medapp" :title="f.partner" input-id="maLink" placeholder="https://…" :bad="bad('link')" /></div>
        </div>
        <div v-if="tried && !ready" class="msg err">Fill in the fields marked in red.</div>
        <div v-if="sendMsg" class="msg" :class="sendMsg.ok ? 'ok' : 'err'" id="maMsg">{{ sendMsg.text }}</div>
      <div v-if="sendMsg?.ok && sentCopy" class="back-draft"><button type="button" class="btn ghost small" id="maMsgBack" @click="backToDraft">← Back to what I sent</button><span class="hint">Puts it back in the form to check. It’s already in the tracker: if you fix and send it again, ask national to remove the first row.</span></div>
      <div v-if="confirmed && !sendMsg" class="back-draft"><button type="button" class="btn ghost small" id="maMsgFwd" @click="backToConfirm">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
        <div class="actions"><button class="btn" id="maSend" :disabled="sending" @click="submit">{{ sending ? 'Sending…' : 'Send to the MedApp tracker' }}</button></div>
        </div>
        </div>
            </div>
      </div>
      </Teleport>
      <CompareLcs v-if="cmp" :hidden="!active" v-model="ym" kind="medapp" label="Media appearance" :months="data?.months || [ym]" @close="cmp = false" />
    </template>
    <PressRelease v-else-if="part === 'pr'" :active="active && part === 'pr'" />
    <BlogRequest v-else-if="part === 'blog'" :active="active && part === 'blog'" />
    <SectionForm v-else-if="curSec" :key="curSec.id" :section="curSec" :requests="secs.requests.value.filter((r) => r.section === curSec.id)" @edit="building = { area: 'medapp', section: curSec }" @sent="secs.load()" />
    <Teleport to="body"><SectionBuilder v-if="building" :area="building.area" :section="building.section" @close="building = null" @saved="onBuilt" @removed="onRemoved" /></Teleport>
  </div>
</template>
