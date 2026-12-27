<script setup>
import { ref, watch, computed } from 'vue';
import { api, download } from '../api.js';
import { sessionTick, isDeveloper } from '../store.js';
import { stage as queue, unstage, isPending, appliedTick } from '../devChanges.js';

const props = defineProps({ active: Boolean });
const docs = ref([]);
const error = ref('');
const q = ref('');
const type = ref('all');
const loading = ref(false);
const busyId = ref('');

let timer;
async function load() {
  loading.value = true;
  try { docs.value = await api(`/documents?q=${encodeURIComponent(q.value)}`); error.value = ''; }
  catch (e) { error.value = e.message; }
  finally { loading.value = false; }
}
watch(() => props.active, (a) => a && load(), { immediate: true });
watch([sessionTick, appliedTick], () => props.active && load());
watch(q, () => { clearTimeout(timer); timer = setTimeout(load, 250); });

const shown = computed(() => docs.value.filter((d) =>
  type.value === 'all' || (type.value === 'loa' ? d.type.startsWith('LoA') : d.type === 'MoM')));

async function again(d) {
  busyId.value = d.id;
  try { await download(`/documents/${d.id}/file`); } catch (e) { error.value = e.message; }
  finally { busyId.value = ''; }
}
// Developers: the delete waits in the floating panel until applied.
const delKey = (d) => `doc:${d.id}`;
function removeDoc(d) { queue({ key: delKey(d), kind: 'docDelete', label: `Delete ${d.filename} from History`, count: 1, payload: { id: d.id } }); }
const fmt = (s) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
const fmtDay = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const fmtTime = (s) => new Date(s).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const kb = (n) => (n ? `${Math.round(n / 1024)} KB` : '');
</script>

<template>
  <div class="card">
    <h2>History</h2>
    <p class="sub">Search by partner, meeting, letter number, PIC or department.</p>
    <div class="grid" style="grid-template-columns: 1fr auto; align-items:start">
      <div class="search"><input v-model="q" type="search" placeholder="Search history…" aria-label="Search history" id="historySearch"></div>
      <div class="seg">
        <button type="button" :class="{ on: type === 'all' }" @click="type = 'all'">All</button>
        <button type="button" :class="{ on: type === 'loa' }" @click="type = 'loa'">LoA</button>
        <button type="button" :class="{ on: type === 'mom' }" @click="type = 'mom'">MoM</button>
      </div>
    </div>
    <div v-if="error" class="msg err">{{ error }}</div>
    <table class="list" v-if="shown.length" id="historyTable">
      <thead><tr><th class="h-when">When</th><th class="h-doc">Document</th><th>Partner / meeting</th><th class="h-num">Number</th><th class="h-pic">PIC</th><th /></tr></thead>
      <tbody>
        <tr v-for="d in shown" :key="d.id" :class="{ removing: isPending(delKey(d)) }">
          <td class="h-when"><b>{{ fmtDay(d.createdAt) }}</b><small>{{ fmtTime(d.createdAt) }}</small></td>
          <td class="h-doc"><span class="h-type">{{ d.type }}</span>
            <span class="pill" :class="{ ok: d.stage === 'final' }">{{ d.stage }}</span>
            <span v-if="d.dev" class="pill dev" title="Made in development mode. Only developers see it.">dev</span></td>
          <td class="h-title">{{ d.title }}</td>
          <td class="h-num">{{ d.number || '–' }}</td>
          <td class="h-pic"><span>{{ d.pic || '–' }}</span><span v-if="d.dept" class="h-dept">{{ d.dept }}</span></td>
          <td class="h-act"><button class="btn ghost small dl" :disabled="busyId === d.id" :title="d.filename + ' · ' + kb(d.size)" @click="again(d)">Download</button>
            <button v-if="isDeveloper && isPending(delKey(d))" class="btn ghost small undo" @click="unstage(delKey(d))">Undo delete</button>
            <button v-else-if="isDeveloper" class="btn ghost small danger del" :title="`Delete ${d.filename}`" @click="removeDoc(d)">Delete</button></td>
        </tr>
      </tbody>
    </table>
    <div v-else class="hint">{{ loading ? 'Loading…' : q ? 'No documents match your search.' : 'Nothing generated yet.' }}</div>
  </div>
</template>
