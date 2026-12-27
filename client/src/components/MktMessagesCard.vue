<script setup>
// Developers: who MKT's team leader is, and the starting text of the LINE messages people send after an MKT request.
// People can still change their own message before copying it. Edits wait in the floating panel.
import { onMounted, ref, watch } from 'vue';
import { api } from '../api.js';
import { config } from '../store.js';
import { stage as queue, unstage, pendingOf, cancelTick, diffCount } from '../devChanges.js';
import { DEFAULT_MKT_MESSAGES, MESSAGE_VARS, cleanMktMessages } from '@shared/content.js';

const applied = () => ({ ...DEFAULT_MKT_MESSAGES, ...(config.mktMessages || {}) });
const form = ref(applied());
watch(() => config.mktMessages, () => { if (!pendingOf('mktMessages')) form.value = applied(); });
watch(cancelTick, () => { form.value = applied(); });
const err = ref('');
watch(form, (f) => {
  const { messages, error } = cleanMktMessages(f);
  err.value = error || '';
  const n = error ? 0 : diffCount(messages, applied());
  if (n) queue({ key: 'mktMessages', kind: 'mktMessages', label: 'MKT messages', count: n, payload: messages });
  else unstage('mktMessages');
}, { deep: true });
// MKT's permission key for urgent IG Feed requests (under 7 days). MKT makes a new one each month.
const key = ref(''); let keyApplied = '';
const keyErr = ref('');
async function loadKey() { try { keyApplied = (await api('/mkt-key')).key; key.value = keyApplied; } catch { /* not a developer */ } }
onMounted(loadKey);
watch(cancelTick, () => { key.value = keyApplied; });
watch(key, (k) => {
  const v = k.trim();
  keyErr.value = v && (v.length < 4 || v.length > 40) ? 'The key must be 4–40 characters.' : '';
  if (v && !keyErr.value && v !== keyApplied) queue({ key: 'mktKey', kind: 'mktKey', label: 'MKT permission key', count: 1, payload: { key: v } });
  else unstage('mktKey');
});
watch(() => pendingOf('mktKey'), (p) => { if (!p && key.value.trim() !== keyApplied) loadKey(); });
const reset = (k) => { form.value[k] = DEFAULT_MKT_MESSAGES[k]; };
</script>

<template>
  <div class="card" id="mktMessagesCard">
    <h2>MKT messages</h2>
    <p class="sub">After an MKT request, people get a ready LINE message to MKT’s team leader. They can change it before copying; this is how it starts.</p>
    <div class="grid">
      <div><label>MKT team leader <span class="opt">(written as “Kak {{ form.tl || '…' }}”)</span></label><input v-model="form.tl" id="mmTl" placeholder="Nunu"></div>
      <div><label>Their LINE ID</label><input v-model="form.tlLine" id="mmLine" placeholder="gammaaql"></div>
      <div><label>Their WhatsApp <span class="opt">(e.g. 0812…)</span></label><input v-model="form.tlWa" id="mmWa" inputmode="tel"></div>
      <div class="full"><label>IG Story message <button type="button" class="linkish small" @click="reset('story')">Reset</button></label><textarea v-model="form.story" rows="4" id="mmStory" class="line-msg" /></div>
      <div class="full"><label>IG Feed message <button type="button" class="linkish small" @click="reset('feed')">Reset</button></label><textarea v-model="form.feed" rows="5" id="mmFeed" class="line-msg" /></div>
    </div>
    <div class="grid" style="margin-top:6px">
      <div><label>Permission key for urgent IG Feed <span class="opt">(under {{ 7 }} days)</span></label><input v-model="key" id="mmKey" autocomplete="off"></div>
      <div class="hint" style="align-self:end">MKT gives this to people whose urgent request they’ve agreed to. Change it when MKT makes a new one (each month).</div>
    </div>
    <div v-if="keyErr" class="msg err">{{ keyErr }}</div>
    <p class="hint">Blanks filled in for each request: <code v-for="v in MESSAGE_VARS" :key="v" class="var-chip">{{ '{' + v + '}' }}</code></p>
    <div v-if="err" class="msg err">{{ err }}</div>
  </div>
</template>
