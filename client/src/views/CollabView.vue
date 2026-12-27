<script setup>
// Initiatives with strategic alliances: a form that writes into ESSM's "[ER] 1.4 Initiative with Strategic Alliances" tab
// (partner details filled from the Partner Database), and this month's initiatives with a small recap.
import { computed, ref, toRaw, toRef, watch } from 'vue';
import { partners, loadPartners, collabPrefill } from '../store.js';
import { useTracker } from '../trackers.js';
import { COLLAB_FOCUS, COLLAB_CATEGORY, monthLabel } from '@shared/trackers.js';
import { PROJECT_SUPPORT, essmGroupLabel, supportStyle } from '@shared/partners.js';
import TrackerEntries from '../components/TrackerEntries.vue';
import ProofDrop from '../components/ProofDrop.vue';
import Leaderboard from '../components/Leaderboard.vue';
import MonthPicker from '../components/MonthPicker.vue';

const props = defineProps({ active: Boolean });
watch(() => props.active, (a) => { if (a && !partners.value.length) loadPartners(); }, { immediate: true });
const { ym, data, busy, err, load, send, sending, sendMsg } = useTracker('collab', toRef(props, 'active'));
const blank = () => ({ partner: '', group: '', focus: '', support: [], category: '', explanation: '', date: '', link: '' });
const f = ref(blank());
const formOpen = ref(false); // the new-submission form opens as a small popup
// a secured support request, logged as an initiative (opens the form)
watch(collabPrefill, (p) => { if (!p) return; f.value = { ...blank(), partner: p.partner || '', explanation: p.explanation || '', date: p.date || '' }; collabPrefill.value = null; formOpen.value = true; }, { immediate: true });
const tried = ref(false);
const bad = (k) => tried.value && !(Array.isArray(f.value[k]) ? f.value[k].length : String(f.value[k] || '').trim());
// picking a partner from the database fills its group and project support
watch([() => f.value.partner, partners], ([n]) => {
  const p = partners.value.find((x) => x.name.toLowerCase() === String(n).trim().toLowerCase());
  if (p) { f.value.group = essmGroupLabel(p.stakeholderGroup) || f.value.group; if (p.projectSupport?.length) f.value.support = [...p.projectSupport]; }
});
const toggle = (x) => { const i = f.value.support.indexOf(x); if (i >= 0) f.value.support.splice(i, 1); else f.value.support.push(x); };
const ready = computed(() => ['partner', 'focus', 'category', 'explanation', 'date', 'link'].every((k) => String(f.value[k]).trim()));
function submit() { tried.value = true; if (!ready.value) return; confirmed.value = null; const copy = keep(f.value); send({ ...f.value, support: f.value.support.join(', ') }, () => { sentCopy.value = copy; f.value = blank(); tried.value = false; }); }
// what was just sent, so it can be put back in the form to check (or fix and send again)
const sentCopy = ref(null);
const keep = (x) => { try { return structuredClone(toRaw(x)); } catch { return JSON.parse(JSON.stringify(x)); } };
// “Back to what I sent” keeps the confirmation, so “Back to the confirmation” can return to it without sending again
const confirmed = ref(null);
function backToDraft() { confirmed.value = { copy: sentCopy.value, msg: sendMsg.value }; f.value = keep(sentCopy.value); sentCopy.value = null; sendMsg.value = null; }
function backToConfirm() { sentCopy.value = confirmed.value.copy; sendMsg.value = confirmed.value.msg; confirmed.value = null; f.value = blank(); tried.value = false; }
const recap = computed(() => {
  const e = data.value?.entries || [];
  return { total: e.length, focus: COLLAB_FOCUS.map((x) => [x, e.filter((r) => r.focus === x).length]), cat: COLLAB_CATEGORY.map((x) => [x, e.filter((r) => r.category === x).length]) };
});
</script>

<template>
  <div id="collabView" class="tr-page">
    <div class="tr-topbar"><MonthPicker v-model="ym" :months="data?.months" :busy="busy" :sheet-url="data?.sheetUrl" @refresh="load" /></div>
    <div v-if="err" class="msg err">{{ err }}</div>
    <div class="tr-split">
      <Leaderboard :board="data?.board" :target="data?.target" :ym="ym" label="Initiatives with strategic alliances" unit="collab" award="Most initiatives together" :compare="false" valid-word="initiatives" :cert="false" encourage />
      <div class="card tr-list" data-sec="collab-list"><div class="tr-listhead"><h2>Initiatives</h2><button type="button" class="btn small tr-addnew" id="coNew" @click="formOpen = true">+ Add new collab</button></div>
        <div class="co-recap" id="coRecap">
          <span v-for="[k, n] in recap.cat.filter((x) => x[1])" :key="k" class="co-stat"><b>{{ n }}</b> {{ k.replace(' Collaboration', '') }}</span>
        </div>
        <TrackerEntries :entries="data?.entries" :title="(e) => `${e.partner} · ${e.category || 'Initiative'}`" :show-status="false" /></div>
    </div>
    <Teleport to="body">
    <div v-if="formOpen && active" class="form-overlay small-form" id="coOverlay" @pointerdown.self="formOpen = false">
    <div class="card form-card" data-sec="collab-form" role="dialog" aria-modal="true" aria-label="New initiative">
      <div class="form-card-head"><h2>New initiative</h2><button type="button" class="icon-btn" id="coClose" title="Close" aria-label="Close" @click="formOpen = false">×</button></div>
      <div class="grid">
        <div><label>Partner <span class="req">*</span></label><input v-model="f.partner" list="collabPartners" id="coPartner" placeholder="TV UI" :class="{ bad: bad('partner') }">
          <datalist id="collabPartners"><option v-for="p in partners" :key="p.id" :value="p.name" /></datalist></div>
        <div><label>Stakeholder grouping</label><input v-model="f.group" id="coGroup" placeholder="Filled from the Partner Database"></div>
        <div><label>Support focus <span class="req">*</span></label><select v-model="f.focus" id="coFocus" :class="{ bad: bad('focus') }"><option value="" disabled>Choose</option><option v-for="o in COLLAB_FOCUS" :key="o">{{ o }}</option></select></div>
        <div><label>Initiative category <span class="req">*</span></label><select v-model="f.category" id="coCategory" :class="{ bad: bad('category') }"><option value="" disabled>Choose</option><option v-for="o in COLLAB_CATEGORY" :key="o">{{ o }}</option></select></div>
        <div class="full"><label>Project support</label>
          <div class="chip-picks"><button v-for="x in PROJECT_SUPPORT" :key="x" type="button" class="chip-pick supc" :style="supportStyle(x, 'er')" :class="{ on: f.support.includes(x) }" :aria-pressed="f.support.includes(x)" @click="toggle(x)">{{ x }}</button></div></div>
        <div class="full"><label>Initiative explanation <span class="req">*</span></label><textarea v-model="f.explanation" id="coExplain" rows="3" placeholder="For our project debut, TV UI was our setting & technical facilitator and media collaborator for the first episode…" :class="{ bad: bad('explanation') }" /></div>
        <div><label>Execution date <span class="req">*</span></label><input v-model="f.date" type="date" id="coDate" :class="{ bad: bad('date') }"></div>
        <div class="full"><label>Proof <span class="req">*</span></label><ProofDrop v-model="f.link" kind="collab" input-id="coLink" :title="f.partner" :bad="bad('link')" /></div>
      </div>
      <div v-if="tried && !ready" class="msg err">Fill in the fields marked in red.</div>
      <div v-if="sendMsg" class="msg" :class="sendMsg.ok ? 'ok' : 'err'" id="coMsg">{{ sendMsg.ok ? 'Added to ESSM’s 1.4 tab.' : sendMsg.text }}</div>
      <div v-if="sendMsg?.ok && sentCopy" class="back-draft"><button type="button" class="btn ghost small" id="coMsgBack" @click="backToDraft">← Back to what I sent</button><span class="hint">Puts it back in the form to check. It’s already in the tracker: if you fix and send it again, ask national to remove the first row.</span></div>
      <div v-if="confirmed && !sendMsg" class="back-draft"><button type="button" class="btn ghost small" id="coMsgFwd" @click="backToConfirm">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
      <div class="actions"><button class="btn" id="coSend" :disabled="sending" @click="submit">{{ sending ? 'Sending…' : 'Add to ESSM' }}</button></div>
        </div>
    </div>
    </Teleport>
  </div>
</template>
