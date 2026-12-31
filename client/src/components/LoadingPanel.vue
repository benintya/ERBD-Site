<script setup>
// A loading screen that says what it's loading: the Makara animation, one line per thing being fetched (ticked off
// when it arrives) and shimmering placeholder rows.
import { computed, onBeforeUnmount, ref } from 'vue';
import { loaderYear } from '../store.js';
const props = defineProps({ title: { type: String, default: 'Loading' }, items: { type: Array, default: () => [] }, rows: { type: Number, default: 4 } });
const now = ref(Date.now()); const t = setInterval(() => { now.value = Date.now(); }, 500); onBeforeUnmount(() => clearInterval(t));
const started = Date.now();
const slow = computed(() => now.value - started > 9000);
const shown = computed(() => props.items.slice(-6));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<template>
  <div class="ldp" role="status" aria-live="polite">
    <div class="ldp-top">
    <div class="ldp-mk" aria-hidden="true"><makara-page contained clear :loading="true" :year="loaderYear" /></div>
    <div class="ldp-main">
    <b class="ldp-title">{{ title }}</b>
    <ul class="ldp-list">
      <li v-for="it in shown" :key="it.id" :class="{ done: it.done }">
        <span class="ldp-ic" aria-hidden="true"><svg v-if="it.done" viewBox="0 0 24 24" width="14" height="14"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><span v-else class="ldp-spin" /></span>
        <span>{{ it.done ? cap(it.label) : `Loading ${it.label}…` }}</span>
      </li>
      <li v-if="!shown.length"><span class="ldp-ic" aria-hidden="true"><span class="ldp-spin" /></span><span>Getting things ready…</span></li>
    </ul>
    <p v-if="slow" class="hint ldp-slow">Google Sheets and a server that was asleep can take a while. Still working…</p>
    </div></div>
    <div class="ldp-skel" aria-hidden="true"><span v-for="n in rows" :key="n" :style="{ width: `${92 - (n % 3) * 14}%` }" /></div>
  </div>
</template>
