<script setup>
// Your drafts saved on the server (from every browser you use): bring one back as a new tab.
import { computed, ref, watch } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';
import { collectDrafts, deviceId, restoreDraft, DRAFT_KINDS } from '../draftsBackup.js';
const props = defineProps({ active: Boolean });
const list = ref(null); const err = ref(''); const msg = ref('');
async function load() { try { list.value = await api(`/drafts?user=${encodeURIComponent(user.value.name || '')}`); err.value = ''; } catch (e) { err.value = e.message; } }
watch(() => props.active, (on) => on && load(), { immediate: true });
const here = computed(() => new Set(collectDrafts().map((d) => d.json)));
const kindLabel = (k) => DRAFT_KINDS.find((x) => x[0] === k)?.[2] || k;
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
function restore(d) { if (restoreDraft(d) === 'full') msg.value = `You already have 10 ${kindLabel(d.kind)} tabs. Close one first.`; }
</script>
<template>
  <div class="card" id="draftBackups">
    <div class="tr-head"><h2>Draft backups</h2><button type="button" class="btn ghost small" @click="load">Refresh</button></div>
    <p class="sub">Your LoA, MoM and press release drafts are copied to the server every few minutes (and to the backup spreadsheet), so a crash or a cleared browser doesn’t lose them. Bring one back as a new tab.</p>
    <div v-if="err" class="msg err">{{ err }}</div>
    <p v-else-if="list && !list.length" class="hint">Nothing backed up yet.</p>
    <div v-else-if="list" class="db-list">
      <div v-for="(d, i) in list" :key="i" class="db-row">
        <span class="pill">{{ kindLabel(d.kind) }}</span><b>{{ d.title || 'Untitled draft' }}</b>
        <span class="hint">{{ d.device === deviceId() ? 'this browser' : 'another browser' }} · {{ when(d.at) }}</span>
        <span v-if="here.has(d.json)" class="hint">open here</span>
        <button v-else type="button" class="btn ghost small" @click="restore(d)">Restore as a new tab</button>
      </div>
    </div>
    <div v-if="msg" class="msg err">{{ msg }}</div>
  </div>
</template>
