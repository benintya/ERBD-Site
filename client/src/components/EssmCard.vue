<script setup>
// Developers: filling ESSM from the Partner Database. Each partner's contract period goes in the month it starts,
// on the first empty row of that month. Locked sheet → the queue waits for the next run.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { STAKEHOLDER_GROUPS } from '@shared/partners.js';
import { stage as queue, unstage, isPending, pendingOf, appliedTick, cancelTick } from '../devChanges.js';

const props = defineProps({ active: Boolean });
const data = ref(null);
const busy = ref(false);
const err = ref('');
const mode = ref('prepare');
async function load() {
  busy.value = true;
  try { data.value = await api('/essm'); if (!isPending('essmMode')) mode.value = data.value.mode; }
  catch (e) { err.value = e.message; } finally { busy.value = false; }
}
onMounted(load);
watch([appliedTick, cancelTick], load);
watch(() => props.active, (a) => { if (a) load(); });
watch(mode, (m) => {
  if (!data.value) return;
  if (m !== data.value.mode) queue({ key: 'essmMode', kind: 'essmMode', label: `ESSM filling: ${m}`, count: 1, payload: { mode: m } });
  else unstage('essmMode');
});
async function run(only = null) {
  busy.value = true; err.value = '';
  try { const r = await api('/essm/run', { body: { only } }); if (!r.ok) err.value = r.locked ? 'ESSM is locked right now (review days). Nothing was written; it will try again.' : r.error; await load(); }
  catch (e) { err.value = e.message; busy.value = false; }
}
async function answer(it, same) {
  await api('/essm/confirm', { body: { partnerId: it.partnerId, start: it.start, same, as: it.as } });
  await load();
}
const rowNo = ref({});
const shown = ref({}); // group → how many items are open (10 at first)
const imp = ref(null); const impPick = ref({}); const impBusy = ref(false); const impDone = ref('');
const groupLabel = (id) => STAKEHOLDER_GROUPS.find((g) => g.id === id)?.label || '';
const picked = computed(() => Object.keys(impPick.value).filter((k) => impPick.value[k]));
const pickAll = (on) => { for (const r of imp.value.rows) impPick.value[r.key] = on; };
async function findImport() {
  impBusy.value = true; err.value = ''; impDone.value = '';
  try {
    imp.value = await api('/essm/import');
    if (!imp.value.ok) { err.value = imp.value.error; imp.value = null; }
    else impPick.value = Object.fromEntries(imp.value.rows.map((r) => [r.key, r.verdict === 'new']));
  } catch (e) { err.value = e.message; }
  finally { impBusy.value = false; }
}
// Brings the ticked partners in, a batch at a time, until they're all in (each request stops after ~18 s and says
// what's left, so Vercel's 30-second limit never cuts it off). The list stays on screen with a progress line.
const impProg = ref(null); // { done, total }
async function doImport() {
  impBusy.value = true; err.value = ''; impDone.value = '';
  let left = [...picked.value]; const total = left.length; let done = 0; const skipped = []; let dups = 0;
  impProg.value = { done, total };
  try {
    for (let round = 0; left.length && round < 60; round++) {
      const out = await api('/essm/import', { method: 'POST', body: { rows: left } });
      done += out.added.filter((a) => a.id).length; dups += out.added.filter((a) => a.dup).length;
      skipped.push(...out.added.filter((a) => a.error));
      const next = out.remaining || [];
      if (next.length >= left.length) break; // no progress: stop instead of looping
      left = next; impProg.value = { done, total };
    }
    window.dispatchEvent(new Event('erbd:partners-changed'));
  } catch (e) { err.value = `${e.message} (${done} brought in before it stopped: press the button again to carry on)`; }
  const keep = window.scrollY;
  const msg = `Brought in ${done} partner${done === 1 ? '' : 's'}.` + (dups ? ` ${dups} were the same partner in another month, so it was added once.` : '')
    + (skipped.length ? ` Skipped: ${skipped.map((b) => `${b.name} (${b.error})`).join('; ')}` : '');
  await findImport(); impDone.value = msg; impProg.value = null; impBusy.value = false;
  await nextTick(); window.scrollTo({ top: keep }); // the shorter list mustn't throw you down the page
  await load();
}
const newRows = computed(() => (imp.value?.rows || []).filter((r) => r.verdict !== 'maybe'));
const maybeRows = computed(() => (imp.value?.rows || []).filter((r) => r.verdict === 'maybe'));
const pickSome = (rows, on) => { for (const r of rows) impPick.value[r.key] = on; };
async function relink(it) {
  busy.value = true; err.value = '';
  try { await api('/essm/relink', { method: 'POST', body: { partnerId: it.partnerId, start: it.start, row: rowNo.value[it.key] } }); }
  catch (e) { err.value = e.message; }
  finally { busy.value = false; }
  await load();
}
async function forget(it) {
  busy.value = true;
  try { await api('/essm/forget', { method: 'POST', body: { partnerId: it.partnerId, start: it.start } }); } catch (e) { err.value = e.message; }
  finally { busy.value = false; }
  await load();
}
const groups = computed(() => {
  const items = data.value?.items || [];
  return [
    ['ask', 'Same partner?', items.filter((i) => i.state === 'ask')],
    ['write', 'Ready to write', items.filter((i) => i.state === 'write' || i.state === 'matched')],
    ['update', 'Edited on the site', items.filter((i) => i.state === 'update')],
    ['error', 'Needs attention', items.filter((i) => i.state === 'error' || i.state === 'lost')],
    ['waiting', 'Waiting', items.filter((i) => i.state === 'waiting')],
    ['done', 'In ESSM', items.filter((i) => i.state === 'done')],
  ].filter((g) => g[2].length);
});
const fmt = (iso) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00`).toLocaleDateString('en-GB', iso.length === 7 ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' });
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const LABEL = { prepare: 'Prepare only', auto: 'Automatic', off: 'Off' };
</script>

<template>
  <div class="card" id="essmCardSettings">
    <h2>ESSM automation</h2>
    <p class="sub">Partners go into ESSM ({{ data?.sections?.length ? 'tab found' : 'the ER tab' }}) in the month their contract starts, on the first empty row.
      A partner already there under a shortened or different spelling isn’t added twice. While ESSM is locked (1st–3rd), nothing is written and the queue waits.</p>
    <div class="seg" id="essmMode" role="group" aria-label="ESSM filling">
      <button v-for="m in ['off', 'prepare', 'auto']" :key="m" type="button" :class="{ on: mode === m }" @click="mode = m">{{ LABEL[m] }}</button>
    </div>
    <p class="hint" style="margin-top:6px">
      <template v-if="mode === 'auto'">Automatic: after every partner change and every morning at 08:00, ready rows are written.</template>
      <template v-else-if="mode === 'prepare'">Prepare only: rows wait here until a developer presses “Write”.</template>
      <template v-else>Off: nothing is written.</template>
      <span v-if="pendingOf('essmMode')" class="pending-tag">Not applied</span></p>
    <div v-if="data?.status" class="sync-status" :class="data.status.ok ? 'ok' : 'bad'" id="essmStatus">
      Last run {{ when(data.status.at) }}:
      <template v-if="data.status.ok">{{ data.status.written }} row(s) written</template>
      <template v-else-if="data.status.locked">ESSM was locked, nothing written</template>
      <template v-else>{{ data.status.error }}</template>
    </div>
    <div v-if="err" class="msg err" id="essmErr">{{ err }}</div>
    <div v-if="data && !data.ok" class="msg err">{{ data.error }}</div>
    <div v-for="[k, title, list] in groups" :key="k" class="essm-group" :data-group="k">
      <h3 class="list-title">{{ title }} <span class="hint">({{ list.length }})</span></h3>
      <div v-for="it in list.slice(0, shown[k] || 10)" :key="it.key" class="essm-item" :data-key="it.key">
        <div class="essm-main"><b>{{ it.name }}</b> <span class="hint">· starts {{ fmt(it.start) }} → {{ (it.tab || 'er').toUpperCase() }} tab, {{ it.month }}<template v-if="it.reraise"> · Re-raise</template></span></div>
        <div class="essm-what">
          <template v-if="it.state === 'write'">Row {{ it.row }} (No. {{ it.no }})<span v-if="it.missing?.length" class="hint"> · missing: {{ it.missing.join(', ') }}</span></template>
          <template v-else-if="it.state === 'matched'">Already there as “{{ it.as }}” (row {{ it.row }})</template>
          <template v-else-if="it.state === 'ask'"><span>ESSM has “<b>{{ it.as }}</b>” (row {{ it.row }}). The same partner?</span>
            <button type="button" class="btn small" @click="answer(it, true)">Same</button>
            <button type="button" class="btn ghost small" @click="answer(it, false)">Different</button></template>
          <template v-else-if="it.state === 'update'">Row {{ it.row }} · {{ it.count }} cell{{ it.count === 1 ? '' : 's' }} to update</template>
          <template v-else-if="it.state === 'lost'"><span>{{ it.note }}. Which row is it now?</span>
            <input type="number" min="1" class="essm-rowno" v-model.number="rowNo[it.key]" placeholder="Row">
            <button type="button" class="btn small" :disabled="!rowNo[it.key]" @click="relink(it)">That’s it</button>
            <button type="button" class="btn ghost small" title="Not in ESSM any more: add it again as a new row" @click="forget(it)">Add as new</button></template>
          <template v-else-if="it.state === 'done'">Row {{ it.row || '—' }}<span v-if="it.note" class="hint"> · {{ it.note }}</span></template>
          <template v-else>{{ it.note }}</template>
        </div>
      </div>
      <button v-if="list.length > (shown[k] || 10)" type="button" class="essm-more" :data-more="k" @click="shown[k] = (shown[k] || 10) + 10">
        Show {{ Math.min(10, list.length - (shown[k] || 10)) }} more <span class="hint">({{ list.length - (shown[k] || 10) }} hidden)</span> ▾</button>
      <button v-else-if="(shown[k] || 10) > 10" type="button" class="essm-more" @click="shown[k] = 10">Show fewer ▴</button>
    </div>
    <div class="actions" style="margin-top:12px">
      <button type="button" class="btn" id="essmRun" :disabled="busy || mode === 'off' || !groups.some((g) => g[0] === 'write' || g[0] === 'update')" @click="run()">Write to ESSM</button>
      <button type="button" class="btn ghost" :disabled="busy" @click="load">{{ busy ? 'Reading ESSM…' : 'Check again' }}</button>
    </div>

    <div class="essm-import" id="essmImport">
      <h3 class="list-title">Partners only in ESSM</h3>
      <p class="hint">Bring partners from before the site existed into the partner database, so they can get logos on the wall.
        Contacts aren’t copied from ESSM (they go only from the site to ESSM). Contract dates stay blank until someone fills them in;
        rows marked Inactive in ESSM count as ended.</p>
      <div class="actions"><button type="button" class="btn ghost" id="essmImportFind" :disabled="impBusy" @click="findImport">{{ impBusy ? 'Reading ESSM…' : 'Find them' }}</button></div>
      <div v-if="imp" class="imp-list">
        <p v-if="!imp.rows.length" class="hint">Every partner in ESSM is already on the site ({{ imp.linked }}).</p>
        <template v-else>
          <p class="hint">{{ imp.rows.length }} only in ESSM · {{ imp.linked }} already on the site.
            <button type="button" class="linkish" @click="pickAll(true)">Select all</button> · <button type="button" class="linkish" @click="pickAll(false)">None</button></p>
          <div class="imp-cards">
          <div class="imp-card" id="impNew">
            <div class="imp-card-head"><b>New partners</b> <span class="hint">{{ newRows.length }} · <button type="button" class="linkish" @click="pickSome(newRows, true)">Select all</button> · <button type="button" class="linkish" @click="pickSome(newRows, false)">None</button></span></div>
            <div class="imp-scroll">
            <label v-for="r in newRows" :key="r.key" class="imp-row" :data-row="r.row" :data-key="r.key">
              <input type="checkbox" v-model="impPick[r.key]">
              <span><b>{{ r.name }}</b> <span class="hint">· {{ r.tab.toUpperCase() }} tab, {{ r.month }}, row {{ r.row }}<template v-if="r.fields.stakeholderGroup"> · {{ groupLabel(r.fields.stakeholderGroup) }}</template><template v-if="r.fields.essmInactive"> · Inactive</template></span>
                <span v-if="r.verdict === 'maybe'" class="imp-maybe">Looks like “{{ r.like }}” on the site: tick only if it’s a different partner.</span></span>
            </label>
              <p v-if="!newRows.length" class="hint">None.</p>
            </div>
          </div>
          <div v-if="maybeRows.length" class="imp-card maybe" id="impMaybe">
            <div class="imp-card-head"><b>Look like a partner already on the site</b> <span class="hint">{{ maybeRows.length }} · check each one · <button type="button" class="linkish" @click="pickSome(maybeRows, true)">Select all</button> · <button type="button" class="linkish" @click="pickSome(maybeRows, false)">None</button></span></div>
            <div class="imp-scroll">
            <label v-for="r in maybeRows" :key="r.key" class="imp-row" :data-row="r.row" :data-key="r.key">
              <input type="checkbox" v-model="impPick[r.key]">
              <span><b>{{ r.name }}</b> <span class="hint">· {{ r.tab.toUpperCase() }} tab, {{ r.month }}, row {{ r.row }}<template v-if="r.fields.stakeholderGroup"> · {{ groupLabel(r.fields.stakeholderGroup) }}</template><template v-if="r.fields.essmInactive"> · Inactive</template></span>
                <span v-if="r.verdict === 'maybe'" class="imp-maybe">Looks like “{{ r.like }}” on the site: tick only if it’s a different partner.</span></span>
            </label>
            </div>
          </div>
          </div>
          <div class="actions"><button type="button" class="btn" id="essmImportRun" :disabled="impBusy || !picked.length" @click="doImport">{{ impProg ? `Bringing in… ${impProg.done} / ${impProg.total}` : `Bring in ${picked.length} partner${picked.length === 1 ? '' : 's'}` }}</button></div>
        </template>
        <div v-if="impDone" class="msg ok" id="essmImportDone">{{ impDone }}</div>
      </div>
    </div>
  </div>
</template>
