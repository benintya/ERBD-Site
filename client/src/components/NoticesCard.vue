<script setup>
// Settings → Notifications: post a notification for everyone (it needs a deadline, and disappears after it), see the
// ones that are up and who sent them. Developers can remove any of them.
import { computed, onMounted, ref } from 'vue';
import { api } from '../api.js';
import { auth } from '../store.js';
import { notices, loadNotices } from '../notices.js';
const text = ref(''); const until = ref(''); const busy = ref(false); const msg = ref(null);
const minLocal = computed(() => { const d = new Date(Date.now() + 5 * 60e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
const fmt = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
onMounted(loadNotices);
async function post() {
  busy.value = true; msg.value = null;
  try {
    await api('/notices', { method: 'POST', body: { text: text.value, until: until.value ? new Date(until.value).toISOString() : '' } });
    text.value = ''; until.value = ''; msg.value = { ok: true, text: 'Posted: everyone sees it until the deadline.' }; await loadNotices();
  } catch (e) { msg.value = { ok: false, text: e.message }; } finally { busy.value = false; }
}
async function remove(n) {
  if (!confirm(`Remove ${n.by}’s notification for everyone?`)) return;
  try { await api(`/notices/${n.id}`, { method: 'DELETE' }); await loadNotices(); } catch (e) { msg.value = { ok: false, text: e.message }; }
}
</script>

<template>
  <div class="card" id="noticesCard">
    <h2>Notifications</h2>
    <p class="sub">Post a notification for everyone. It pops up at the top right with your name, and disappears after its deadline.</p>
    <label for="noticeText">Message</label>
    <textarea v-model="text" id="noticeText" maxlength="280" rows="2" placeholder="e.g. ER meeting moved to Thursday 19:00, same Zoom link." />
    <div class="notice-row">
      <div><label for="noticeUntil">Show until</label><input v-model="until" type="datetime-local" id="noticeUntil" :min="minLocal"></div>
      <button type="button" class="btn" id="noticePost" :disabled="busy || !text.trim() || !until" @click="post">{{ busy ? 'Posting…' : 'Post notification' }}</button>
    </div>
    <div v-if="msg" class="msg" :class="msg.ok ? 'ok' : 'err'" id="noticeMsg">{{ msg.text }}</div>
    <h3 class="list-title">Up now</h3>
    <ul v-if="notices.list.length" class="notice-list" id="noticeList">
      <li v-for="n in notices.list" :key="n.id" :data-id="n.id">
        <p>{{ n.text }}</p>
        <span class="hint">From <b>{{ n.by }}</b> · until {{ fmt(n.until) }}</span>
        <button v-if="auth.role === 'developer'" type="button" class="btn ghost small notice-rm" @click="remove(n)">Remove</button>
      </li>
    </ul>
    <p v-else class="hint">No notifications right now.</p>
  </div>
</template>
