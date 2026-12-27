<script setup>
// Developers: who agreed to the Terms & Conditions, newest first (nickname, time, version, browser).
import { ref, watch } from 'vue';
import { api } from '../api.js';
import { TERMS_VERSION } from '@shared/terms.js';
const props = defineProps({ active: Boolean });
const log = ref(null); const err = ref(''); const all = ref(false);
async function load() { try { log.value = await api('/terms-log'); err.value = ''; } catch (e) { err.value = e.message; } }
watch(() => props.active, (on) => on && load(), { immediate: true });
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
</script>
<template>
  <div class="card" id="termsLog">
    <div class="tr-head"><h2>Terms &amp; Conditions log</h2><button type="button" class="btn ghost small" @click="load">Refresh</button></div>
    <p class="sub">Everyone who agreed when signing in (current version {{ TERMS_VERSION }}). Kept for the last 1,000 sign-ins.</p>
    <div v-if="err" class="msg err">{{ err }}</div>
    <p v-else-if="log && !log.length" class="hint">No one yet.</p>
    <div v-else-if="log" class="history-quiet">
      <ul class="history-list" :class="{ fades: !all && log.length > 6 }">
        <li v-for="(h, i) in (all ? log : log.slice(0, 8))" :key="i"><b>{{ h.name }}</b>
          <span class="pill" :class="{ dev: h.version !== TERMS_VERSION }">v{{ h.version }}</span>
          <span class="hist-what">{{ h.agent }}</span><span class="hint">{{ when(h.at) }}</span></li>
      </ul>
      <button v-if="log.length > 8" type="button" class="btn ghost small" @click="all = !all">{{ all ? 'Show less' : `Show all ${log.length}` }}</button>
    </div>
  </div>
</template>
