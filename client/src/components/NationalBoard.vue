<script setup>
// National leaderboard: every LC's valid count this month as a column (AIESEC in UI in yellow), the top 3 LCs on the
// podium. Read LC by LC from national's tracker, with a line saying which LC it's on.
import { computed, watch } from 'vue';
import { useNational } from '../composables/useNational.js';
import Podium from './Podium.vue';
const props = defineProps({ kind: String, ym: String, word: { type: String, default: 'valid' } });
const { data, busy, err, names, checking, doneNames, done, short, step, load } = useNational(props.kind);
watch(() => props.ym, (v) => load(v), { immediate: true });
const lcs = computed(() => [...(data.value?.lcs || [])].sort((a, b) => b.valid - a.valid || b.total - a.total || a.short.localeCompare(b.short)));
const max = computed(() => Math.max(1, ...lcs.value.map((x) => x.total)));
const us = computed(() => lcs.value.findIndex((x) => x.us));
</script>

<template>
  <div class="nat" :id="`nat_${kind}`">
    <div v-if="busy" class="cmp-progress nat-progress">
      <div class="nat-step">{{ step }}</div>
      <div v-if="names.length" class="cmp-steps"><span v-for="n in names" :key="n" class="cmp-step" :class="{ now: checking.includes(n), ok: doneNames.includes(n) }">{{ short(n) }}</span></div>
      <small v-if="names.length" class="hint">{{ done }} of {{ names.length }} LCs checked</small>
    </div>
    <div v-else-if="err" class="msg err nat-err">{{ err }} <button type="button" class="btn small" id="natRetry" @click="load(ym, true)">Try again</button></div>
    <template v-else-if="lcs.length">
      <p class="hint nat-rank" v-if="us >= 0">AIESEC in UI is <b>#{{ us + 1 }}</b> of {{ lcs.length }} LCs this month.</p>
      <Podium class="cmp-pod" :items="lcs.slice(0, 3).map((x) => ({ name: x.short, us: x.us, lines: [{ t: `${x.valid} ${word}`, cls: 'ok-t' }, { t: `${x.total} sent`, cls: '' }] }))" />
      <div class="nat-chart" role="img" :aria-label="`${lcs.length} LCs: ${lcs.map((x) => `${x.short} ${x.valid}`).join(', ')}`">
        <div v-for="(x, i) in lcs" :key="x.lc" class="nat-col" :class="{ us: x.us }" :data-lc="x.short" :title="`#${i + 1} ${x.lc}: ${x.valid} ${word} of ${x.total} sent`">
          <span class="nat-n">{{ x.valid }}</span>
          <span class="nat-bar"><span class="nat-all" :style="{ height: `${(x.total / max) * 100}%` }" /><span class="nat-valid" :style="{ height: `${(x.valid / max) * 100}%` }" /></span>
          <span class="nat-name">{{ x.short }}</span>
        </div>
      </div>
      <p class="hint nat-key"><span class="nat-sw v" /> {{ word }} · <span class="nat-sw a" /> sent</p>
      <p v-if="data?.missed?.length" class="hint nat-missed" id="natMissed">Google didn’t answer in time for {{ data.missed.join(', ') }}, so {{ data.missed.length === 1 ? 'it isn’t' : 'they aren’t' }} in this ranking. <button type="button" class="linkish" @click="load(ym, true)">Try again</button></p>
      <p v-if="data?.stale" class="hint nat-stale" id="natStale">Google was slow, so some LCs show the numbers from {{ new Date(data.stale).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }}. <button type="button" class="linkish" @click="load(ym, true)">Try again</button></p>
    </template>
    <p v-else class="hint">No LC data for this month yet.</p>
  </div>
</template>
