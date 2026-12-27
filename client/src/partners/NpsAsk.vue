<script setup>
// Survey answers that look like a partner (or speaker) but aren't a sure match: anyone answers once.
import { ref } from 'vue';
import { api } from '../api.js';
import { post, loadScores } from './postexp.js';
const busy = ref(''); const err = ref('');
async function answer(a, yes) {
  busy.value = a.key; err.value = '';
  try { await api('/postexp/link', { body: { key: a.key, to: yes ? a.guess.id : '', toName: a.guess.name } }); await loadScores(); }
  catch (e) { err.value = e.message; } finally { busy.value = '';
  }
}
</script>
<template>
  <div v-if="post.scores?.ask?.length" class="nps-ask" id="npsAsk" role="region" aria-label="Survey answers to check">
    <b>Is this the same {{ post.scores.ask.length === 1 ? '' : 'one each' }}?</b> <span class="hint">A survey answer looks like one of ours. Answer once; a developer can change it later.</span>
    <div v-for="a in post.scores.ask" :key="a.key" class="nps-ask-row" :data-key="a.key">
      <span>{{ a.kind === 'speaker' ? 'Speaker survey' : 'Partner survey' }}: “<b>{{ a.survey }}</b>” → <b>{{ a.guess.name }}</b>?</span>
      <span class="actions"><button type="button" class="btn small" :disabled="busy === a.key" @click="answer(a, true)">Yes, same</button>
        <button type="button" class="btn ghost small" :disabled="busy === a.key" @click="answer(a, false)">No</button></span>
    </div>
    <div v-if="err" class="msg err">{{ err }}</div>
  </div>
</template>
