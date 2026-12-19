<script setup>
// Developers: who gets feedback emails (edits wait in the floating panel) and every feedback received.
import { onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { stage as queue, unstage, isPending, appliedTick, cancelTick } from '../devChanges.js';

const data = ref(null);
const text = ref('');
const err = ref('');
const split = (t) => [...new Set(t.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
async function load() {
  try { data.value = await api('/feedback'); if (!isPending('feedbackEmails')) text.value = data.value.emails.join('\n'); err.value = ''; }
  catch (e) { err.value = e.message; }
}
onMounted(load);
watch([appliedTick, cancelTick], load);
watch(text, (t) => {
  if (!data.value) return;
  const next = split(t);
  if (next.join() !== data.value.emails.join() && next.length) queue({ key: 'feedbackEmails', kind: 'feedbackEmails', label: 'Feedback email addresses', count: 1, payload: { emails: next } });
  else unstage('feedbackEmails');
});
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<template>
  <div class="card" id="feedbackCard">
    <h2>Feedback</h2>
    <p class="sub">Feedback sent from the “Got feedback?” box is emailed to these addresses (one per line) through the sheet’s Apps Script, and kept below.</p>
    <textarea v-model="text" rows="2" id="feedbackEmails" class="mono-list" placeholder="name@gmail.com" />
    <div v-if="err" class="msg err">{{ err }}</div>
    <div v-if="data" class="fb-list">
      <div v-if="!data.items.length" class="hint">No feedback yet.</div>
      <article v-for="it in data.items" :key="it.id" class="fb-item">
        <div class="fb-meta"><b>{{ it.name }}</b><span v-if="it.functional"> · {{ it.functional }}</span><span class="hint"> · {{ when(it.createdAt) }}</span>
          <span class="pill fb-status" :class="it.emailStatus === 'sent' ? 'ok' : it.emailStatus === 'pending' ? '' : 'bad'" :title="it.emailStatus">
            {{ it.emailStatus === 'sent' ? 'Emailed' : it.emailStatus === 'pending' ? 'Sending' : 'Not emailed' }}</span></div>
        <p class="fb-text">{{ it.text }}</p>
        <p v-if="it.emailStatus.startsWith('not sent')" class="hint">{{ it.emailStatus }}</p>
      </article>
    </div>
  </div>
</template>
