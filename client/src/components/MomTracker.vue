<script setup>
import StatusBadge from './StatusBadge.vue';
// The latest 5 MoMs of a department in FGL's MoM Tracker, with their status (read live). Starts on your department.
import { onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';

const TABS = ['FGL', 'TM', 'ER', 'BD', 'MKT', 'EwA', 'iCX', 'oGTa', 'oGV', 'iGV (OC)'];
const dept = ref(TABS.includes(user.value.dept) ? user.value.dept : user.value.dept === 'OC/CC' ? 'iGV (OC)' : 'ER');
const items = ref(null);
const err = ref('');
const busy = ref(false);
async function load() {
  busy.value = true;
  try { const r = await api(`/mom-tracker/recent?dept=${encodeURIComponent(dept.value)}`); items.value = r.items; err.value = r.error || ''; }
  catch (e) { err.value = e.message; items.value = null; } finally { busy.value = false; }
}
onMounted(load);
watch(dept, load);
const STATUS = { approved: 'Approved', reviewed: 'Reviewed', waiting: 'Waiting for review' };
</script>

<template>
  <div class="recent-letters mom-tracker" id="momTracker">
    <div class="rl-head"><strong class="mt-head"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 13l2 2 4-4" /></svg>Latest in the MoM Tracker</strong>
      <span class="mt-ctl">
        <select v-model="dept" id="momTrackerDept" aria-label="Department"><option v-for="t in TABS" :key="t" :value="t">{{ t }}</option></select>
        <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" :disabled="busy" title="Refresh" aria-label="Refresh" @click="load"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button>
      </span></div>
    <div v-if="err" class="hint">Couldn’t read the tracker right now ({{ err }}). Open it with the button above.</div>
    <div v-else-if="items && !items.length" class="hint">No MoMs in {{ dept }}’s tab yet.</div>
    <div v-else-if="items" class="mt-list">
      <div v-for="(it, i) in items" :key="i" class="mt-row mt-card" :class="it.status">
        <StatusBadge :tone="it.status === 'approved' ? 'ok' : it.status === 'reviewed' ? 'warn' : 'info'" :label="STATUS[it.status]" />
        <div class="mt-main"><b class="mt-title">{{ it.title }}</b>
          <div class="pr-req-meta mt-sub">
            <span v-if="it.noteTaker"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>{{ it.noteTaker }}</span>
            <span v-if="it.submitted"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-3-7z" /></svg>Sent {{ it.submitted }}</span>
            <span v-if="it.approved" class="ok-t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8" /></svg>Approved {{ it.approved }}</span>
          </div>
          <span v-if="it.comment && it.status !== 'approved'" class="mt-comment">FGL: {{ it.comment }}</span></div>
      </div>
    </div>
  </div>
</template>
