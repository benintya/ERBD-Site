<script setup>
// "N online": every open page says hello about every 45 seconds (only while the tab is visible).
// Point at it to see who: up to 20 show, the rest scroll, fading at the bottom.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { userForServer, user, auth } from '../store.js';

const list = ref([]); let timer = 0;
const SHORT = { 'Network Maintenance': 'NM', 'Public Relations': 'PR', 'Strategic Business Growth': 'SBG' };
const roleOf = (p) => SHORT[p.func] || p.func || p.dept || '';
async function ping() {
  if (document.hidden) return;
  try { const out = await api('/presence', { body: { user: userForServer() } }); list.value = out.list || []; } catch { /* offline: keep the last list */ }
}
// say hello again as soon as someone signs in or changes their name
watch(() => [user.value.name, user.value.func, auth.role, auth.member?.nickname], () => ping());
const vis = () => { if (!document.hidden) ping(); };
onMounted(() => { ping(); timer = setInterval(ping, 45000); document.addEventListener('visibilitychange', vis); });
onBeforeUnmount(() => { clearInterval(timer); document.removeEventListener('visibilitychange', vis); });
</script>

<template>
  <div class="online" id="onlineNow" tabindex="0" :aria-label="`${list.length} online`">
    <span class="online-pill"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg><b>{{ list.length }}</b> online</span>
    <div v-if="list.length" class="online-list" :class="{ many: list.length > 20 }" role="list">
      <div v-for="p in list" :key="p.name" class="online-row" role="listitem"><span class="online-dot" aria-hidden="true" /><i>{{ p.name }}</i><i class="r">{{ roleOf(p) }}</i></div>
    </div>
  </div>
</template>
