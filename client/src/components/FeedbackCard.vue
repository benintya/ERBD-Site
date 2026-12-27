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
const busyId = ref(null);
async function resend(it) { busyId.value = it.id; err.value = ''; try { const r = await api(`/feedback/${it.id}/resend`, { method: 'POST', body: {} }); it.emailStatus = r.status; } catch (e) { err.value = e.message; } finally { busyId.value = null; } }
async function remove(it) {
  if (!window.confirm('Remove this feedback for good?')) return;
  busyId.value = it.id; err.value = '';
  try { await api(`/feedback/${it.id}`, { method: 'DELETE' }); data.value.items = data.value.items.filter((x) => x.id !== it.id); } catch (e) { err.value = e.message; } finally { busyId.value = null; }
}
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<template>
  <div class="card" id="feedbackCard">
    <h2>Feedback</h2>
    <p class="sub">Feedback sent from the “Got feedback?” box is emailed to these addresses (one per line) through the sheet’s Apps Script, and kept below.</p>
    <textarea v-model="text" rows="2" id="feedbackEmails" class="mono-list" placeholder="name@gmail.com" />
    <div v-if="err" class="msg err">{{ err }}</div>
    <p v-if="data && data.items.some((x) => x.rating)" class="hint" id="fbAverage">Average satisfaction:
      <b>{{ (data.items.filter((x) => x.rating).reduce((a, x) => a + x.rating, 0) / data.items.filter((x) => x.rating).length).toFixed(1) }}/10</b>
      from {{ data.items.filter((x) => x.rating).length }} rating(s).</p>
    <div v-if="data" class="fb-list">
      <div v-if="!data.items.length" class="hint">No feedback yet.</div>
      <article v-for="it in data.items" :key="it.id" class="fb-item">
        <div class="fb-meta"><b>{{ it.name }}</b><span v-if="it.functional"> · {{ it.functional }}</span><span class="hint"> · {{ when(it.createdAt) }}</span>
          <span class="pill fb-status" :class="it.emailStatus === 'sent' ? 'ok' : it.emailStatus === 'pending' ? '' : 'bad'" :title="it.emailStatus">
            {{ it.emailStatus === 'sent' ? 'Emailed' : it.emailStatus === 'pending' ? 'Sending' : 'Not emailed' }}</span></div>
        <p v-if="it.rating" class="fb-rating">{{ '★'.repeat(it.rating) }}<span class="fb-rating-off">{{ '★'.repeat(10 - it.rating) }}</span> <b>{{ it.rating }}/10</b></p>
        <p v-if="it.text" class="fb-text">{{ it.text }}</p>
        <p v-if="it.emailStatus.startsWith('not sent')" class="hint">{{ it.emailStatus }}</p>
        <div class="fb-actions">
          <button v-if="it.emailStatus !== 'sent'" type="button" class="btn small" :disabled="busyId === it.id" @click="resend(it)">{{ busyId === it.id ? 'Sending…' : 'Send again' }}</button>
          <button type="button" class="btn ghost small fb-remove" :disabled="busyId === it.id" @click="remove(it)">Remove</button>
        </div>
      </article>
    </div>
  </div>
</template>
