<script setup>
// The latest 5 submissions in FGL's Letter Tracker (its LoA tab), numbered or not. Starts on your department.
import { onMounted, ref, watch } from 'vue';
import StatusBadge from './StatusBadge.vue';
import { api } from '../api.js';
import { user } from '../store.js';

const TABS = ['EB', 'FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'OC/CC'];
const dept = ref(TABS.includes(user.value.dept) ? user.value.dept : 'ER');
const sheet = ref('LoA'); // the tracker's LoA tab, or its Letters tab
const items = ref(null);
const err = ref('');
const busy = ref(false);
async function load() {
  busy.value = true;
  try { const r = await api(`/letter-tracker/recent?dept=${encodeURIComponent(dept.value)}&tab=${sheet.value}`); items.value = r.items; err.value = r.error || ''; }
  catch (e) { err.value = e.message; items.value = null; } finally { busy.value = false; }
}
onMounted(load);
watch([dept, sheet], load);
const STATUS = { numbered: 'Numbered', returned: 'Not numbered', waiting: 'Waiting for FGL' };
const TONE = { numbered: 'ok', returned: 'bad', waiting: 'info' };
</script>

<template>
  <div class="recent-letters mom-tracker" id="recentLetters">
    <div class="rl-head"><strong class="mt-head"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h6M9 16h4" /></svg>Latest in the Letter Tracker</strong>
      <span class="mt-ctl">
        <span class="seg mini" id="letterTrackerTab"><button v-for="x in ['LoA', 'Letters']" :key="x" type="button" :class="{ on: sheet === x }" @click="sheet = x">{{ x }}</button></span>
        <select v-model="dept" id="letterTrackerDept" aria-label="Department"><option v-for="t in TABS" :key="t" :value="t">{{ t }}</option></select>
        <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" :disabled="busy" title="Refresh" aria-label="Refresh" @click="load"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button>
      </span></div>
    <div v-if="err" class="hint">Couldn’t read the tracker right now ({{ err }}). Open it with the button above.</div>
    <div v-else-if="items && !items.length" class="hint">No {{ sheet === 'LoA' ? 'LoAs' : 'letters' }} from {{ dept }} in the tracker yet.</div>
    <div v-else-if="items" class="mt-list">
      <div v-for="(it, i) in items" :key="i" class="mt-row mt-card rl-row" :class="it.status || 'numbered'">
        <StatusBadge :tone="TONE[it.status || 'numbered']" :label="STATUS[it.status || 'numbered']" />
        <div class="mt-main"><b class="mt-title">{{ it.purpose || it.recipient || 'Letter' }}<template v-if="it.recipient && it.purpose"> · {{ it.recipient }}</template></b>
          <div class="pr-req-meta mt-sub">
            <span v-if="it.number" class="rl-num">{{ it.number }}</span>
            <span v-if="it.by"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>{{ it.by }}</span>
            <span v-if="it.date"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-3-7z" /></svg>Sent {{ it.date }}</span>
            <span v-if="it.numbered" class="ok-t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8" /></svg>Numbered {{ it.numbered }}</span>
          </div>
          <span v-if="it.comment && !/^wave/i.test(it.comment)" class="mt-comment">FGL: {{ it.comment }}</span></div>
      </div>
    </div>
  </div>
</template>
