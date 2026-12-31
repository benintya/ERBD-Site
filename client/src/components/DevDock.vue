<script setup>
// Floating panel for developers (bottom right): Development mode and Maintenance switches, queued changes with
// Apply / Cancel all, and Exit developer mode.
import { ref } from 'vue';
import { pending, totalChanges, applying, applyError, applyAll, cancelAll } from '../devChanges.js';
import { exitDeveloper } from '../store.js';
import DevModes from './DevModes.vue';

const open = ref(false);
const done = ref('');
async function apply() {
  const n = totalChanges.value;
  if (await applyAll()) { done.value = `${n} change${n === 1 ? '' : 's'} applied.`; open.value = false; setTimeout(() => (done.value = ''), 3000); }
}
function cancel() { if (confirm(`Cancel all ${totalChanges.value} changes?`)) cancelAll(); }
async function exit() {
  if (pending.value.length && !confirm(`${totalChanges.value} changes aren't applied yet. Discard them and exit developer mode?`)) return;
  cancelAll();
  await exitDeveloper();
}
</script>

<template>
  <aside class="dev-dock" id="devDock" aria-label="Developer changes">
    <DevModes />
    <div v-if="pending.length" class="dd-changes">
      <div class="dd-count"><b id="devCount">{{ totalChanges }} change{{ totalChanges === 1 ? '' : 's' }} made.</b> Apply?</div>
      <button type="button" class="dd-list-toggle" :aria-expanded="open" @click="open = !open">{{ open ? 'Hide list' : 'See list' }}</button>
      <ul v-if="open" class="dd-list">
        <li v-for="o in pending" :key="o.key">{{ o.label }}<span v-if="o.count > 1" class="dd-n"> ({{ o.count }})</span></li>
      </ul>
      <div v-if="applyError" class="msg err" id="devApplyError">{{ applyError }}</div>
      <div class="dd-actions">
        <button class="btn small" id="devApply" :disabled="applying" @click="apply">{{ applying ? 'Applying…' : 'Apply' }}</button>
        <button class="btn ghost small" id="devCancelAll" :disabled="applying" @click="cancel">Cancel all</button>
      </div>
    </div>
    <div v-else-if="done" class="dd-done">{{ done }}</div>
    <button type="button" class="dd-exit" id="devExitDock" @click="exit"><svg class="dd-door" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M13 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h7" /><path d="M10 12h10" /><path d="M17 9l3 3-3 3" /><circle cx="9.5" cy="12" r=".6" fill="currentColor" />
      </svg>Exit developer mode</button>
  </aside>
</template>
