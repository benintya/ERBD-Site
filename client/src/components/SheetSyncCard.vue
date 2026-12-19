<script setup>
// Developers: back up the Partner Database to a Google Sheet (site → sheet). Setting changes wait in the floating panel.
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, isPending, appliedTick, cancelTick } from '../devChanges.js';

const info = ref(null);
const form = ref({ scriptUrl: '', sheetUrl: '' });
const busy = ref(false);
const err = ref('');
const copied = ref(false);
const showScript = ref(false);

async function load() {
  try {
    info.value = await api('/sheet-sync'); err.value = '';
    if (!isPending('sheetSync')) form.value = { scriptUrl: info.value.scriptUrl, sheetUrl: info.value.sheetUrl };
  }
  catch (e) { err.value = e.message; }
}
onMounted(load);
watch([appliedTick, cancelTick], load);
watch(form, (f) => {
  if (!info.value) return;
  const changed = f.scriptUrl.trim() !== info.value.scriptUrl || f.sheetUrl.trim() !== info.value.sheetUrl;
  if (changed) queue({ key: 'sheetSync', kind: 'sheetSync', label: 'Google Sheet backup settings', count: 1, payload: { scriptUrl: f.scriptUrl.trim(), sheetUrl: f.sheetUrl.trim() } });
  else unstage('sheetSync');
}, { deep: true });

async function syncNow() {
  busy.value = true; err.value = '';
  try { info.value = await api('/sheet-sync/run', { method: 'POST' }); } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
async function copyScript() {
  try { await navigator.clipboard.writeText(info.value.script); copied.value = true; setTimeout(() => (copied.value = false), 2000); }
  catch { showScript.value = true; }
}
const st = computed(() => info.value?.status);
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<template>
  <div class="card" id="sheetSync">
    <h2>Google Sheet backup</h2>
    <p class="sub">Every change to the Partner Database is copied to the spreadsheet (tabs “Partners” and “Contacts”).
      The site writes, the sheet only keeps a copy: edits typed into those tabs get overwritten.</p>
    <div v-if="st" class="sync-status" :class="st.ok ? 'ok' : 'bad'" id="syncStatus">
      <template v-if="st.ok">Last synced {{ when(st.at) }} · {{ st.count }} partner{{ st.count === 1 ? '' : 's' }}</template>
      <template v-else>Last sync failed ({{ when(st.at) }}): {{ st.error }}</template>
    </div>
    <div v-else-if="info && !info.scriptUrl" class="sync-status" id="syncStatus">Not set up yet.</div>

    <ol v-if="info" class="steps">
      <li><b>Open the spreadsheet</b>, then <b>Extensions → Apps Script</b>.
        <div class="actions" style="margin-top:8px"><a class="btn ghost small" :href="form.sheetUrl || info.sheetUrl" target="_blank" rel="noopener">Open spreadsheet ↗</a></div></li>
      <li><b>Replace the code with this script</b> and save. It holds this site’s secret key, so keep it in that sheet only.
        <div class="actions" style="margin-top:8px">
          <button type="button" class="btn small" id="copyScript" @click="copyScript">{{ copied ? 'Copied ✓' : 'Copy script' }}</button>
          <button type="button" class="btn ghost small" @click="showScript = !showScript">{{ showScript ? 'Hide script' : 'Show script' }}</button>
        </div>
        <pre v-if="showScript" class="script-box">{{ info.script }}</pre></li>
      <li><b>Deploy → New deployment</b>, type <b>Web app</b>, execute as <b>Me</b>, who has access <b>Anyone</b>. Copy the web app URL.</li>
      <li><b>Paste the web app URL here</b> and apply. The first sync runs right away.
        <div class="grid" style="margin-top:8px">
          <div class="full"><label>Web app URL</label><input v-model="form.scriptUrl" id="syncScriptUrl" placeholder="https://script.google.com/macros/s/…/exec"></div>
          <div class="full"><label>Spreadsheet link</label><input v-model="form.sheetUrl" id="syncSheetUrl"></div>
        </div>
        <div v-if="isPending('sheetSync')" class="pending-note">Waiting in the panel at the bottom right.</div></li>
    </ol>
    <div v-if="err" class="msg err" id="syncError">{{ err }}</div>
    <div class="actions" style="margin-top:10px">
      <button v-if="info?.scriptUrl" type="button" class="btn ghost small" id="syncNow" :disabled="busy" @click="syncNow">{{ busy ? 'Syncing…' : 'Sync now' }}</button>
    </div>
  </div>
</template>
