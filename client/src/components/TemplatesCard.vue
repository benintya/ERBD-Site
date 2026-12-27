<script setup>
// Developers: replace the LoA / MoM / Content Brief templates by dropping a .docx (checked first), and roll back to any earlier version.
// Changes wait in the floating panel.
import { onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, pendingOf, appliedTick, cancelTick } from '../devChanges.js';
import { shown as customShown } from '../custom/state.js';

const list = ref([]);
const checks = ref({}); // name → result of the last check
const over = ref('');
const err = ref('');
async function load() { try { list.value = await api('/template-admin'); err.value = ''; } catch (e) { err.value = e.message; } }
onMounted(load);
watch([appliedTick, cancelTick], () => { load(); if (!pendingOf('tpl')) checks.value = {}; });

const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const key = (name) => `tpl:${name}`;
const docOf = (name) => (name === 'mom' ? 'mom' : name.startsWith('loa') ? 'loa' : 'brief');

async function take(t, file) {
  over.value = '';
  if (!file) return;
  if (!/\.docx$/i.test(file.name)) { checks.value = { ...checks.value, [t.name]: { ok: false, error: 'Use a Word file (.docx).' } }; return; }
  const fd = new FormData(); fd.append('file', file, file.name);
  checks.value = { ...checks.value, [t.name]: { busy: true } };
  try {
    const r = await api(`/templates/${t.name}/check`, { method: 'POST', body: fd });
    checks.value = { ...checks.value, [t.name]: { ...r, filename: file.name } };
    if (r.ok) queue({ key: key(t.name), kind: 'templates', label: `New ${t.label} template (${file.name})`, count: 1, payload: { uploads: { [t.name]: { blob: file, filename: file.name } } } });
  } catch (e) { checks.value = { ...checks.value, [t.name]: { ok: false, error: e.message } }; }
}
function useVersion(t, version) {
  if (version === t.active) { unstage(key(t.name)); return; }
  const v = t.versions.find((x) => x.asset === version);
  queue({ key: key(t.name), kind: 'templates', label: `Switch ${t.label} to ${version === 'builtin' ? 'the built-in template' : `the version of ${when(v.at)}`}`, count: 1, payload: { activate: { [t.name]: version } } });
}
const waiting = (t) => pendingOf(key(t.name));
const addedBlanks = (t) => customShown.value.fields.filter((f) => f.doc === docOf(t.name)).map((f) => f.tag);
</script>

<template>
  <div class="card" id="templatesCard">
    <h2>Document templates</h2>
    <p class="sub">To change a template: download the one in use, edit it in Word (keep every <code>{blank}</code>), then drop it here.
      The site checks it first, and every earlier version stays available.</p>
    <div v-if="err" class="msg err">{{ err }}</div>
    <div class="tpl-list">
      <div v-for="t in list" :key="t.name" class="tpl-item" :data-tpl="t.name">
        <div class="tpl-head">
          <strong>{{ t.label }}</strong>
          <span class="hint">{{ t.active === 'builtin' ? 'Built-in template' : `Uploaded ${when(t.versions.find((v) => v.asset === t.active)?.at)} by ${t.versions.find((v) => v.asset === t.active)?.by || '—'}` }}</span>
          <a class="btn ghost small" :href="`/api/templates/${t.name}?download=1&v=${t.active}`">Download</a>
        </div>
        <label class="tpl-drop" :class="{ over: over === t.name }" @dragover.prevent="over = t.name" @dragleave="over = ''"
          @drop.prevent="take(t, $event.dataTransfer.files[0])">
          <input type="file" accept=".docx" hidden :id="`tplFile_${t.name}`" @change="take(t, $event.target.files[0]); $event.target.value = ''">
          <span>Drop a .docx here, or <u>choose a file</u></span>
        </label>
        <div v-if="checks[t.name]?.busy" class="hint">Checking…</div>
        <div v-else-if="checks[t.name] && !checks[t.name].ok" class="msg err tpl-check">{{ checks[t.name].error }}</div>
        <div v-else-if="checks[t.name]?.ok" class="msg ok tpl-check">“{{ checks[t.name].filename }}” passed the check. It goes live when you apply.
          <span v-if="checks[t.name].unknown?.length"> Note: {{ checks[t.name].unknown.map((x) => '{' + x + '}').join(', ') }} aren’t filled by the site, so they’ll stay empty.</span></div>
        <div v-if="waiting(t)" class="pending-tag">{{ waiting(t).label }} · <button type="button" class="linkish" @click="unstage(key(t.name)); checks = { ...checks, [t.name]: null }">Undo</button></div>
        <details class="tpl-versions">
          <summary>Versions ({{ t.versions.length + 1 }})</summary>
          <div class="tpl-ver" :class="{ on: t.active === 'builtin' }"><span>Built-in template</span>
            <span v-if="t.active === 'builtin'" class="pill">In use</span><button v-else type="button" class="btn ghost small" @click="useVersion(t, 'builtin')">Use this</button></div>
          <div v-for="v in t.versions" :key="v.asset" class="tpl-ver" :class="{ on: t.active === v.asset }">
            <span>{{ when(v.at) }} · {{ v.by || '—' }} · {{ v.filename }}</span>
            <a class="linkish" :href="`/api/templates/${t.name}?download=1&version=${v.asset}`">Download</a>
            <span v-if="t.active === v.asset" class="pill">In use</span><button v-else type="button" class="btn ghost small" @click="useVersion(t, v.asset)">Use this</button></div>
        </details>
        <p v-if="addedBlanks(t).length" class="hint">Blanks from added fields: <code v-for="b in addedBlanks(t)" :key="b">{{ '{' + b + '}' }} </code></p>
      </div>
    </div>
  </div>
</template>
