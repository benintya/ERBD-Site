<script setup>
import ProofDrop from '../components/ProofDrop.vue';
// External representation: the leaderboard, a form that writes into national's ExRep tracker, and this month's rows.
import { computed, ref, toRaw, toRef } from 'vue';
import { user } from '../store.js';
import { useTracker } from '../trackers.js';
import { EXREP_REP, EXREP_ADV } from '@shared/trackers.js';
import Leaderboard from '../components/Leaderboard.vue';
import TrackerEntries from '../components/TrackerEntries.vue';
import MonthPicker from '../components/MonthPicker.vue';
import CompareLcs from '../components/CompareLcs.vue';

const props = defineProps({ active: Boolean });
const { ym, data, busy, err, load, send, sending, sendMsg } = useTracker('exrep', toRef(props, 'active'));
const blank = () => ({ event: '', date: '', partner: '', attendees: '', rep: '', adv: '', summary: '', link: '' });
const f = ref(blank());
const tried = ref(false);
const bad = (k) => tried.value && !String(f.value[k] || '').trim();
const ready = computed(() => ['event', 'date', 'partner', 'attendees', 'rep', 'adv', 'summary', 'link'].every((k) => String(f.value[k]).trim()));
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
  <div id="exrepView" class="tr-page">
    <div class="tr-topbar"><MonthPicker v-model="ym" :months="data?.months" :busy="busy" :sheet-url="data?.sheetUrl" @refresh="load" /></div>
    <div v-if="err" class="msg err">{{ err }}</div>
    <div class="tr-split">
      <Leaderboard :board="data?.board" :target="data?.target" :ym="ym" label="External representation" unit="exrep" award="Most external representations" @compare="cmp = true" />
      <div class="card tr-list" data-sec="exrep-list"><div class="tr-listhead"><h2>Submissions</h2><button type="button" class="btn small tr-addnew" id="exNew" @click="formOpen = true">+ Add new ExRep</button></div>
        <TrackerEntries :entries="data?.entries" :comments="data?.comments" :title="(e) => e.event" /></div>
    </div>
    <Teleport to="body">
    <div v-if="formOpen && active" class="form-overlay small-form" id="exOverlay" @pointerdown.self="formOpen = false">
    <div class="card form-card" data-sec="exrep-form" role="dialog" aria-modal="true" aria-label="New external representation">
      <div class="form-card-head"><h2>New external representation</h2><button type="button" class="icon-btn" id="exClose" title="Close" aria-label="Close" @click="formOpen = false">×</button></div>
      <div class="grid">
        <div class="full"><label>Event name <span class="req">*</span></label><input v-model="f.event" id="exEvent" placeholder="Gandeng Impact Network" :class="{ bad: bad('event') }"></div>
        <div><label>Event date <span class="req">*</span></label><input v-model="f.date" type="date" id="exDate" :class="{ bad: bad('date') }"></div>
        <div><label>Partner / organizer <span class="req">*</span></label><input v-model="f.partner" id="exPartner" placeholder="Gandeng Foundation" :class="{ bad: bad('partner') }"></div>
        <div class="full"><label>Attendees <span class="req">*</span> <span class="opt">(name and role, separated by commas)</span></label>
          <input v-model="f.attendees" id="exAttendees" :placeholder="`${user.name || 'Ben'} (VP of ER), Tata (VP of BD)`" :class="{ bad: bad('attendees') }"></div>
        <div><label>Type of representation <span class="req">*</span></label><select v-model="f.rep" id="exRep" :class="{ bad: bad('rep') }"><option value="" disabled>Choose</option><option v-for="o in EXREP_REP" :key="o">{{ o }}</option></select></div>
        <div><label>Type of advocacy <span class="req">*</span></label><select v-model="f.adv" id="exAdv" :class="{ bad: bad('adv') }"><option value="" disabled>Choose</option><option v-for="o in EXREP_ADV" :key="o">{{ o }}</option></select></div>
        <div class="full"><label>Summary <span class="req">*</span></label><textarea v-model="f.summary" id="exSummary" rows="3" placeholder="VP of ER and VP of BD attended the networking session, met other delegates and soft-sold exchange in the group discussion." :class="{ bad: bad('summary') }" /></div>
        <div class="full"><label>Proof <span class="req">*</span></label>
          <div class="proof-note" id="exAttrNote"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3l9 16H3z M12 10v4 M12 17h.01" /></svg>
            <span><b>Make sure your proof shows an AIESEC attribute:</b> an AIESEC lanyard or jacket, or another AIESEC logo visible in the picture.</span></div>
          <ProofDrop v-model="f.link" kind="exrep" :title="f.event" input-id="exLink" :bad="bad('link')" /></div>
      </div>
      <div v-if="tried && !ready" class="msg err">Fill in the fields marked in red.</div>
      <div v-if="sendMsg" class="msg" :class="sendMsg.ok ? 'ok' : 'err'" id="exMsg">{{ sendMsg.text }}</div>
      <div v-if="sendMsg?.ok && sentCopy" class="back-draft"><button type="button" class="btn ghost small" id="exMsgBack" @click="backToDraft">← Back to what I sent</button><span class="hint">Puts it back in the form to check. It’s already in the tracker: if you fix and send it again, ask national to remove the first row.</span></div>
      <div v-if="confirmed && !sendMsg" class="back-draft"><button type="button" class="btn ghost small" id="exMsgFwd" @click="backToConfirm">Back to the confirmation →</button><span class="hint">Nothing is sent again.</span></div>
      <div class="actions"><button class="btn" id="exSend" :disabled="sending" @click="submit">{{ sending ? 'Sending…' : 'Send to the ExRep tracker' }}</button></div>
        </div>
    </div>
    </Teleport>
    <CompareLcs v-if="cmp" :hidden="!active" v-model="ym" kind="exrep" label="External representation" :months="data?.months || [ym]" @close="cmp = false" />
  </div>
</template>
