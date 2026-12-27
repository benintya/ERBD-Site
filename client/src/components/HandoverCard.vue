<script setup>
// Developers: the handover checklist. Before a term ends (or after switching the Google account), check that the
// account the Apps Script runs as can still open and edit every sheet and folder the site uses.
import { computed, ref, watch } from 'vue';
import { api } from '../api.js';
const props = defineProps({ active: Boolean });
const data = ref(null); const err = ref(''); const busy = ref('');
async function load() { try { data.value = await api('/handover'); term.value = (await api('/term')).year; err.value = ''; } catch (e) { err.value = e.message; } }
// the current term: Market Research files each contributor under the term they edited in
const term = ref(''); const termMsg = ref('');
async function saveTerm() { try { term.value = (await api('/term', { method: 'PUT', body: { year: Number(term.value) } })).year; termMsg.value = 'Saved.'; } catch (e) { termMsg.value = e.message; } }
watch(() => props.active, (on) => on && load(), { immediate: true });
async function check(key) {
  busy.value = key || 'all'; err.value = '';
  try { data.value = await api('/handover/check', { body: key ? { key } : {} }); } catch (e) { err.value = e.message; } finally { busy.value = ''; }
}
const res = (k) => data.value?.last?.results?.[k];
const state = (k) => { const r = res(k); return !r ? 'unknown' : !r.ok ? 'bad' : r.edit ? 'ok' : 'view'; };
const summary = computed(() => {
  const items = data.value?.items || []; const s = { ok: 0, view: 0, bad: 0, unknown: 0 };
  for (const x of items) s[state(x.key)]++;
  return s;
});
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const STEPS = [
  'Set the current term below to the new year, so Market Research files the new members’ work under it.',
  'Tell the next VP the site password and the developer key, then change both in Settings → Passwords.',
  'With member keys on: add the new term’s members and make each person’s key (Settings → Members & keys); turn off the keys of people who left.',
  'Add the new term’s members (Settings → Members), including the new developers, before the old list is removed.',
  'Check that the next developers can open this Settings page with the new developer key.',
  'If the Google account stays the same: change its password and give it to the next VP. Nothing in the site changes.',
  'If the Google account changes: share every sheet and folder below with the new account as Editor, deploy the Apps Script from the new account, paste its URL in Google connection, then press “Check all” until every row is green.',
  'Check Settings → Google connection: “Test connection” shows the right account and “E-mails left today” shows a number.',
  'Update the support team e-mails and the feedback e-mails if people changed.',
  'Hand over the User’s Manual and this checklist.',
];
</script>
<template>
  <div class="card" id="handoverCard">
    <div class="tr-head"><h2>Handover checklist</h2><button type="button" class="btn ghost small" id="handoverCheckAll" :disabled="!!busy" @click="check()">{{ busy === 'all' ? 'Checking…' : 'Check all' }}</button></div>
    <p class="sub">For the end of a term, or after moving the site to another Google account. The checks ask the Apps Script whether the account it runs as can open and edit each sheet and folder.</p>
    <div class="ho-term" id="handoverTerm"><label for="termYear">Current term</label>
      <input id="termYear" v-model="term" type="number" min="2000" max="2199" @keydown.enter="saveTerm">
      <button type="button" class="btn small" id="termSave" @click="saveTerm">Save</button><span class="hint">{{ termMsg || 'Market Research groups contributors by the term they edited in.' }}</span></div>
    <ol class="handover-steps" id="handoverSteps"><li v-for="(t, i) in STEPS" :key="i">{{ t }}</li></ol>
    <div v-if="err" class="msg err" id="handoverErr">{{ err }}</div>
    <template v-if="data">
      <p class="hint" id="handoverWho">
        <template v-if="data.last">Last checked {{ when(data.last.at) }}{{ data.last.account ? ` as ${data.last.account}` : '' }}:
          <b class="ok-text">{{ summary.ok }} can edit</b><template v-if="summary.view"> · <b class="warn-text">{{ summary.view }} view only</b></template><template v-if="summary.bad"> · <b class="err-text">{{ summary.bad }} can’t open</b></template><template v-if="summary.unknown"> · {{ summary.unknown }} not checked</template></template>
        <template v-else>Not checked yet.</template></p>
      <ul class="handover-list" id="handoverList">
        <li v-for="x in data.items" :key="x.key" class="ho-row" :class="state(x.key)" :data-key="x.key">
          <span class="ho-mark" aria-hidden="true">{{ { ok: '✓', view: '!', bad: '✗', unknown: '·' }[state(x.key)] }}</span>
          <div class="ho-what"><b>{{ x.label }}</b> <span class="hint">{{ x.kind === 'folder' ? 'Folder' : 'Spreadsheet' }}</span>
            <div class="hint ho-detail">
              <template v-if="state(x.key) === 'ok'">{{ res(x.key).name }}: can edit</template>
              <template v-else-if="state(x.key) === 'view'">{{ res(x.key).name }}: can open but not edit. Share it with the account as Editor.</template>
              <template v-else-if="state(x.key) === 'bad'">Can’t open it. Share it with the account as Editor (or check the link). <span class="ho-err">{{ res(x.key).error }}</span></template>
              <template v-else>Not checked</template></div></div>
          <a :href="x.url" target="_blank" rel="noopener" class="btn ghost small">Open</a>
          <button type="button" class="btn ghost small ho-check" :disabled="!!busy" @click="check(x.key)">{{ busy === x.key ? '…' : 'Check' }}</button>
        </li>
      </ul>
    </template>
  </div>
</template>
