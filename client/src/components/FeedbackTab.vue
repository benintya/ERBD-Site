<script setup>
// "How satisfied are you?": pops up within the first 5 minutes of using the site (counted across visits, only while the
// page is open and visible), asks for a 1–10 rating and the reason. The clock button asks again 20 minutes later.
// Once someone has rated, it never pops up for them again (it can still be opened from the footer).
// Sent feedback is emailed to the developers; ratings also go to the backup spreadsheet's Ratings tab.
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from 'vue';
import { api } from '../api.js';
import { user } from '../store.js';

const open = defineModel({ type: Boolean, default: false });
const text = ref('');
const rating = ref(0);
const hover = ref(0);
const busy = ref(false);
const done = ref('');
const err = ref('');
const box = ref(null);
const KEY = 'erbd.feedbackShown';
let timer;

const USED = 'erbd.usedMs'; const NEXT = 'erbd.fbAskAt'; const RATED = 'erbd.rated';
const FIRST = 5 * 60000; const SNOOZE = 20 * 60000; const TICK = 15000;
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const ratedHere = () => (ls.get(RATED) || '').toLowerCase() === (user.value.name || '').trim().toLowerCase() && !!user.value.name.trim();
let rated = false;
async function checkRated() {
  rated = ratedHere(); if (rated || !user.value.name.trim()) return;
  try { rated = (await api(`/feedback/rated?name=${encodeURIComponent(user.value.name.trim())}`)).rated; if (rated) ls.set(RATED, user.value.name.trim()); } catch { /* ask anyway */ }
}
watch(() => user.value.name, checkRated);
onMounted(() => {
  checkRated();
  timer = setInterval(() => { // count time spent with the page in front
    if (document.hidden) return;
    const used = Number(ls.get(USED) || 0) + TICK; ls.set(USED, String(used));
    let shown = false;
    try { shown = sessionStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
    const at = Number(ls.get(NEXT) || FIRST);
    if (used >= at && !shown && !rated && !open.value) open.value = true;
  }, TICK);
});
onBeforeUnmount(() => clearInterval(timer));
watch(open, (v) => {
  if (!v) return;
  try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
  done.value = ''; err.value = '';
  nextTick(() => box.value?.focus({ preventScroll: true }));
});
// the clock: not now, ask again after 20 more minutes of use
function later() {
  ls.set(NEXT, String(Number(ls.get(USED) || 0) + SNOOZE));
  try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  open.value = false;
}

async function send() {
  if (!rating.value && !text.value.trim()) return;
  busy.value = true; err.value = '';
  try {
    await api('/feedback', { body: { text: text.value, rating: rating.value || null, name: user.value.name, functional: user.value.func } });
    if (rating.value) { rated = true; ls.set(RATED, user.value.name.trim()); }
    text.value = ''; rating.value = 0; done.value = `Thanks${user.value.name ? `, ${user.value.name}` : ''}! The developers will read it.`;
    setTimeout(() => { if (done.value) open.value = false; }, 3500);
  } catch (e) { err.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <section v-if="open" class="fb-tab" id="feedbackTab" aria-label="Feedback">
    <button type="button" class="fb-later" id="feedbackLater" title="Not now: ask me again in 20 minutes" aria-label="Not now: ask me again in 20 minutes" @click="later">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg></button>
    <template v-if="!done">
      <h3>How satisfied are you with ERBD Site services?</h3>
      <div class="fb-stars" role="radiogroup" aria-label="Rating from 1 to 10" id="feedbackStars" @mouseleave="hover = 0">
        <button v-for="n in 10" :key="n" type="button" role="radio" :aria-checked="rating === n" :aria-label="`${n} of 10`" :data-star="n"
          :class="{ on: (hover || rating) >= n }" @mouseenter="hover = n" @click="rating = n">★</button>
        <span class="fb-score">{{ hover || rating ? `${hover || rating}/10` : '' }}</span>
      </div>
      <p class="hint">Why that score? Something confusing, broken or missing? Tell the developers <span class="opt">(optional)</span>.</p>
      <textarea ref="box" v-model="text" rows="3" maxlength="3000" placeholder="Type here…" id="feedbackText" @keydown.ctrl.enter="send" @keydown.meta.enter="send" />
      <div v-if="err" class="msg err">{{ err }}</div>
      <div class="fb-actions"><button type="button" class="btn small" id="feedbackSend" :disabled="busy || (!rating && !text.trim())" @click="send">{{ busy ? 'Sending…' : 'Send' }}</button></div>
    </template>
    <p v-else class="fb-done" id="feedbackDone">{{ done }}</p>
  </section>
</template>
