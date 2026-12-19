<script setup>
// Developers: edit the ER / BD package templates (sets → tiers → points with per-tier values).
import { ref, computed, watch } from 'vue';
import { api } from '../api.js';
import { config } from '../store.js';
import { stage as queue, unstage, pendingOf, diffCount, cancelTick } from '../devChanges.js';
import { METALS, SIZES } from '@shared/packages.js';

const draft = ref(null);
const sel = ref(0);
const msg = ref(null);
const busy = ref(false);
const clone = (x) => JSON.parse(JSON.stringify(x));
watch(() => config.packages, (p) => { if (p && !pendingOf('packages')) draft.value = clone(p); }, { immediate: true });
watch(cancelTick, () => { if (config.packages) draft.value = clone(config.packages); });
// Edits wait in the floating panel (bottom right) until the developer applies them.
watch(draft, (d) => {
  if (!d || !config.packages || pendingOf('packages')?.payload.reset) return;
  const n = diffCount(config.packages, d);
  if (n) queue({ key: 'packages', kind: 'packages', label: 'Package templates', count: n, payload: { packages: clone(d) } });
  else unstage('packages');
}, { deep: true });
const set = computed(() => draft.value?.sets[sel.value]);
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(config.packages));

function addTier() {
  const id = `tier-${set.value.tiers.length + 1}`;
  set.value.tiers.push({ id, label: `Tier ${set.value.tiers.length + 1}`, metal: 'silver', fee: null });
  for (const p of set.value.points) p.values[id] = p.type === 'count' ? 0 : p.type === 'size' ? '' : false;
}
function removeTier(i) {
  const [tr] = set.value.tiers.splice(i, 1);
  for (const p of set.value.points) delete p.values[tr.id];
}
function addPoint() {
  set.value.points.push({ key: `p${Date.now()}`, label: 'New point', type: 'count', id: '… sebanyak {n} kali.', en: '… {n} times.',
    values: Object.fromEntries(set.value.tiers.map((t) => [t.id, 1])) });
}
function setType(p, type) {
  p.type = type;
  for (const t of set.value.tiers) p.values[t.id] = type === 'count' ? 1 : type === 'size' ? 'M' : true;
}
function move(i, d) { const a = set.value.points; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; }
function toggleMirror(p) {
  if (p.mirrorId !== undefined) { delete p.mirrorId; delete p.mirrorEn; } else { p.mirrorId = `PIHAK KEDUA ${p.id}`; p.mirrorEn = `The SECOND PARTY ${p.en}`; }
}
function addSet() {
  draft.value.sets.push({ id: `set-${draft.value.sets.length + 1}`, label: 'New package set', dept: 'ER', monetary: false,
    tiers: [{ id: 'bronze', label: 'Bronze', metal: 'bronze', fee: null }, { id: 'silver', label: 'Silver', metal: 'silver', fee: null }, { id: 'gold', label: 'Gold', metal: 'gold', fee: null }],
    points: [] });
  sel.value = draft.value.sets.length - 1; addPoint();
}
function removeSet() { if (draft.value.sets.length > 1 && confirm(`Remove the set "${set.value.label}"?`)) { draft.value.sets.splice(sel.value, 1); sel.value = 0; } }

function resetDefaults() {
  queue({ key: 'packages', kind: 'packages', label: 'Reset package templates to the defaults', count: 1, payload: { reset: true } });
  msg.value = { ok: true, text: 'Reset to the defaults is waiting to apply.' };
}
function discard() { unstage('packages'); msg.value = null; draft.value = clone(config.packages); }
const rp = (n) => (n ? Number(n).toLocaleString('id-ID') : '');
</script>

<template>
  <div class="card" id="packagesEditor" v-if="draft">
    <h2>Package templates</h2>
    <p class="sub">Shown on the LoA form. In the texts, {n} is the count, {size} the logo size and {month} the start month.</p>
    <div class="seg pkg-sets">
      <button v-for="(x, i) in draft.sets" :key="i" type="button" :class="{ on: sel === i }" @click="sel = i">{{ x.label }}</button>
      <button type="button" @click="addSet">+ Set</button>
    </div>
    <template v-if="set">
      <div class="grid" style="margin-top:12px">
        <div><label>Set name</label><input v-model="set.label" class="pe-setlabel"></div>
        <div><label>Department</label><select v-model="set.dept"><option>ER</option><option>BD</option></select></div>
        <div class="full"><label class="check"><input type="checkbox" v-model="set.monetary"> Monetary: picking a tier switches the LoA to Monetary and fills the fee</label></div>
      </div>
      <h3 class="list-title">Tiers</h3>
      <table class="rows pe-tiers"><thead><tr><th>Name</th><th>Metal</th><th v-if="set.monetary">Fee (Rp)</th><th /></tr></thead>
        <tbody><tr v-for="(t, i) in set.tiers" :key="i">
          <td><input v-model="t.label"></td>
          <td><select v-model="t.metal"><option v-for="m in METALS" :key="m" :value="m">{{ m }}</option></select></td>
          <td v-if="set.monetary"><input :value="rp(t.fee)" inputmode="numeric" @input="t.fee = Number($event.target.value.replace(/\D/g, '')) || null"></td>
          <td><button v-if="set.tiers.length > 1" type="button" class="x" title="Remove tier" @click="removeTier(i)">×</button></td>
        </tr></tbody></table>
      <button type="button" class="btn ghost small" @click="addTier">+ Tier</button>

      <h3 class="list-title" style="margin-top:18px">Points</h3>
      <div v-for="(p, i) in set.points" :key="p.key" class="pe-point">
        <div class="pe-row">
          <input v-model="p.label" class="pe-label" aria-label="Short name">
          <select :value="p.type" @change="setType(p, $event.target.value)" aria-label="Type">
            <option value="count">count {n}</option><option value="size">logo size {size}</option><option value="check">included / not</option>
          </select>
          <span class="pe-move"><button type="button" class="icon-btn sm" title="Up" @click="move(i, -1)">↑</button><button type="button" class="icon-btn sm" title="Down" @click="move(i, 1)">↓</button></span>
          <button type="button" class="x" title="Remove point" @click="set.points.splice(i, 1)">×</button>
        </div>
        <div class="bi">
          <textarea v-model="p.id" rows="2" aria-label="Bahasa Indonesia" />
          <textarea v-model="p.en" rows="2" aria-label="English" />
        </div>
        <div class="pe-values">
          <label v-for="t in set.tiers" :key="t.id" class="pe-val">
            <span>{{ t.label }}</span>
            <input v-if="p.type === 'count'" v-model.number="p.values[t.id]" type="number" min="0" max="99">
            <select v-else-if="p.type === 'size'" v-model="p.values[t.id]"><option value="">–</option><option v-for="(v, k) in SIZES" :key="k" :value="k">{{ k }} ({{ v.en }})</option></select>
            <input v-else v-model="p.values[t.id]" type="checkbox">
          </label>
          <label class="check pe-mirror"><input type="checkbox" :checked="p.mirrorId !== undefined" @change="toggleMirror(p)"> Partner gives it back too (“Same as package”)</label>
        </div>
        <div v-if="p.mirrorId !== undefined" class="bi">
          <textarea v-model="p.mirrorId" rows="2" aria-label="Mirror, Bahasa Indonesia" />
          <textarea v-model="p.mirrorEn" rows="2" aria-label="Mirror, English" />
        </div>
      </div>
      <button type="button" class="btn ghost small" @click="addPoint">+ Point</button>
    </template>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="packagesMsg">{{ msg.text }}</div>
    <div class="actions" style="margin-top:14px">
      <button class="btn ghost" :disabled="!pendingOf('packages')" id="discardPackages" @click="discard">Discard package edits</button>
      <button class="btn ghost small danger" style="margin-left:auto" @click="removeSet" v-if="draft.sets.length > 1">Remove this set</button>
      <button class="btn ghost small" @click="resetDefaults">Reset to defaults</button>
    </div>
  </div>
</template>
