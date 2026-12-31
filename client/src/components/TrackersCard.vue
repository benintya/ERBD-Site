<script setup>
// Developers: monthly targets for ExRep and MedApp, and who press release requests go to at national. Edits wait in the panel.
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, pendingOf, cancelTick, appliedTick } from '../devChanges.js';
import { monthLabel } from '@shared/trackers.js';
import { config } from '../store.js';

const thisYm = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const ym = ref(thisYm);
const applied = ref(null); const t = ref({ exrep: {}, medapp: {} });
const contactApplied = ref(null); const c = ref({ name: '', line: '', wa: '', message: '' });
async function load() {
  try {
    applied.value = await api('/tracker-targets'); t.value = JSON.parse(JSON.stringify(applied.value));
    const s = await api('/press-release/slots'); contactApplied.value = s.contact; c.value = { ...s.contact };
  } catch { /* not ready */ }
}
onMounted(load);
watch([cancelTick, appliedTick], load);
const val = (kind, k) => t.value[kind]?.[k] ?? '';
function setVal(kind, k, v) { t.value = { ...t.value, [kind]: { ...t.value[kind], [k]: v === '' ? null : Number(v) } }; }
watch(t, (n) => {
  if (!applied.value) return;
  const diff = {}; let count = 0;
  for (const kind of ['exrep', 'medapp']) for (const [k, v] of Object.entries(n[kind] || {})) {
    if ((applied.value[kind]?.[k] ?? null) !== (v ?? null)) { (diff[kind] ||= {})[k] = v; count++; }
  }
  if (count) queue({ key: 'targets', kind: 'targets', label: 'Tracker targets', count, payload: diff }); else unstage('targets');
}, { deep: true });
watch(c, (n) => {
  if (!contactApplied.value) return;
  const changed = ['name', 'line', 'wa', 'message'].filter((k) => (n[k] || '') !== (contactApplied.value[k] || '')).length;
  if (changed) queue({ key: 'prContact', kind: 'prContact', label: 'Press release contact', count: changed, payload: n }); else unstage('prContact');
}, { deep: true });
// which leaderboard view opens first (LC by default)
const lbWaiting = computed(() => pendingOf('lbView'));
const lbShown = computed(() => lbWaiting.value?.payload.view || (config.leaderboardView === 'national' ? 'national' : 'lc'));
function pickLb(v) { if (v === (config.leaderboardView === 'national' ? 'national' : 'lc')) unstage('lbView'); else queue({ key: 'lbView', kind: 'lbView', label: `Leaderboards open on ${v === 'national' ? 'National' : 'LC'}`, count: 1, payload: { view: v } }); }
const shift = (n) => { const d = new Date(Date.UTC(Number(ym.value.slice(0, 4)), Number(ym.value.slice(5, 7)) - 1 + n, 1)); ym.value = d.toISOString().slice(0, 7); };
</script>

<template>
  <div class="card" id="trackersCard">
    <h2>Trackers</h2>
    <h3 class="list-title">Leaderboard view</h3>
    <p class="sub">Which view ExRep and MedApp leaderboards open on. Everyone can still switch.</p>
    <div class="actions"><div class="seg" id="lbDefault" role="tablist"><button type="button" :class="{ on: lbShown === 'lc' }" data-v="lc" @click="pickLb('lc')">LC leaderboard</button><button type="button" :class="{ on: lbShown === 'national' }" data-v="national" @click="pickLb('national')">National leaderboard</button></div>
      <span v-if="lbWaiting" class="pending-tag">Not applied yet</span></div>
    <p class="sub">Monthly targets for the ExRep and MedApp leaderboards (valid ones). A month without its own target uses the usual one.</p>
    <div class="tt-month"><button type="button" class="btn ghost small" @click="shift(-1)">‹</button><b>{{ monthLabel(ym) }}</b><button type="button" class="btn ghost small" @click="shift(1)">›</button></div>
    <div class="grid">
      <div><label>ExRep target: {{ monthLabel(ym) }}</label><input type="number" min="0" :value="val('exrep', ym)" :placeholder="`usual: ${val('exrep', 'default')}`" id="ttExrep" @input="setVal('exrep', ym, $event.target.value)"></div>
      <div><label>MedApp target: {{ monthLabel(ym) }}</label><input type="number" min="0" :value="val('medapp', ym)" :placeholder="`usual: ${val('medapp', 'default')}`" id="ttMedapp" @input="setVal('medapp', ym, $event.target.value)"></div>
      <div><label>Usual ExRep target</label><input type="number" min="0" :value="val('exrep', 'default')" @input="setVal('exrep', 'default', $event.target.value)"></div>
      <div><label>Usual MedApp target</label><input type="number" min="0" :value="val('medapp', 'default')" @input="setVal('medapp', 'default', $event.target.value)"></div>
    </div>
    <h3 class="list-title" style="margin-top:18px">Press release requests: national contact</h3>
    <div class="grid">
      <div><label>Name <span class="opt">(shown as “Kak …”)</span></label><input v-model="c.name" id="prcName"></div>
      <div><label>LINE ID</label><input v-model="c.line" id="prcLine"></div>
      <div><label>WhatsApp <span class="opt">(e.g. 0812…)</span></label><input v-model="c.wa" id="prcWa" inputmode="tel"></div>
      <div class="full"><label>Message template</label><textarea v-model="c.message" rows="3" id="prcMessage" />
        <p class="hint">Blanks: {name} (theirs), {me}, {dept}, {type}, {media}, {deadline}, {link}, {title}.</p></div>
    </div>
  </div>
</template>
