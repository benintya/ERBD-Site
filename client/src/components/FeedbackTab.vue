<script setup>
// "Got feedback?": pops up once per visit within the first minute (bottom right), can be closed,
// and can be opened again from the footer. Sent feedback is emailed to the developers.
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';

const open = defineModel({ type: Boolean, default: false });
const text = ref('');
const busy = ref(false);
const done = ref('');
const err = ref('');
const box = ref(null);
const KEY = 'erbd.feedbackShown';
let timer;

onMounted(() => {
  let shown = false;
  try { shown = sessionStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
  if (!shown) timer = setTimeout(() => { open.value = true; }, 15000 + Math.random() * 45000); // sometime in the first minute
});
onBeforeUnmount(() => clearTimeout(timer));
watch(open, (v) => {
  if (!v) return;
  clearTimeout(timer);
  try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
  done.value = ''; err.value = '';
  nextTick(() => box.value?.focus({ preventScroll: true }));
});

async function send() {
  if (!text.value.trim()) return;
  busy.value = true; err.value = '';
  try {
    await api('/feedback', { body: { text: text.value, name: user.value.name, functional: user.value.func } });
    text.value = ''; done.value = `Thanks${user.value.name ? `, ${user.value.name}` : ''}! The developers will read it.`;
    setTimeout(() => { if (done.value) open.value = false; }, 3500);
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <section v-if="open" class="fb-tab" id="feedbackTab" aria-label="Feedback">
    <button type="button" class="fb-close" aria-label="Close" id="feedbackClose" @click="open = false" />
    <template v-if="!done">
      <h3>Got feedback?</h3>
      <p class="hint">Something confusing, broken or missing? Tell the developers.</p>
      <textarea ref="box" v-model="text" rows="3" maxlength="3000" placeholder="Type here…" id="feedbackText" @keydown.ctrl.enter="send" @keydown.meta.enter="send" />
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="fb-actions"><button type="button" class="btn small" id="feedbackSend" :disabled="busy || !text.trim()" @click="send">{{ busy ? 'Sending…' : 'Send' }}</button></div>
    </template>
    <p v-else class="fb-done" id="feedbackDone">{{ done }}</p>
  </section>
</template>
