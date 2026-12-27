<script setup>
// Other LCs' month in the same national tracker: AIESEC in UI in yellow, the rest in grey.
import { computed, ref, watch } from 'vue';
import { api } from '../api.js';
import { monthLabel } from '@shared/trackers.js';
import Podium from './Podium.vue';
import MonthNav from './MonthNav.vue';
const props = defineProps({ kind: String, label: String, months: Array, hidden: Boolean });
const ym = defineModel({ type: String });
const emit = defineEmits(['close']);
const data = ref(null); const busy = ref(false); const err = ref('');
// reading LC by LC, so the card can say which one it's on
const names = ref([]); const checking = ref([]); const doneNames = ref([]);
const done = computed(() => doneNames.value.length);
const short = (n) => n.replace(/^AIESEC in /i, '').trim();
const pct = computed(() => (names.value.length ? Math.round(5 + (90 * done.value) / names.value.length) : 0));
const step = computed(() => (checking.value.length ? `Checking ${short(checking.value[0])}’s tab…` : names.value.length ? 'Putting the ranking together…' : 'Opening the tracker…'));
let run = 0;
async function load() {
  const my = ++run;
  busy.value = true; err.value = ''; names.value = []; checking.value = []; doneNames.value = [];
  try {
    const t = await api(`/trackers/${props.kind}/compare/tabs`);
    if (!t.ok) throw new Error(t.error);
    if (!t.cached) {
      names.value = t.names;
      const queue = [...t.names];
      const worker = async () => {
        while (queue.length && my === run) {
          const n = queue.shift();
          checking.value = [...checking.value, n];
          const r = await api(`/trackers/${props.kind}/compare/lc?tab=${encodeURIComponent(n)}&month=${ym.value}`);
          checking.value = checking.value.filter((x) => x !== n);
          if (!r.ok) throw new Error(r.error);
          doneNames.value = [...doneNames.value, n];
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }
    if (my !== run) return;
    checking.value = [];
    const d = await api(`/trackers/${props.kind}/compare?month=${ym.value}`);
    if (my !== run) return;
    data.value = d; if (!d.ok) err.value = d.error;
  } catch (e) { if (my === run) err.value = e.message; } finally { if (my === run) busy.value = false; }
}
watch(ym, load, { immediate: true });
// rank by: valid, or exchange / non-exchange (and speaking / non-speaking for ExRep), counted over valid entries
const METRICS = { exrep: [['valid', 'Valid'], ['exchange', 'Exchange'], ['nonExchange', 'Non-exchange'], ['speaking', 'Speaking'], ['nonSpeaking', 'Non-speaking']],
  medapp: [['valid', 'Valid'], ['exchange', 'Exchange-based'], ['nonExchange', 'Non-exchange-based']] };
const metrics = computed(() => METRICS[props.kind] || [['valid', 'Valid']]);
const metric = ref('valid');
const val = (x) => (metric.value === 'valid' ? x.valid : x.split?.[metric.value] || 0);
const mLabel = computed(() => metrics.value.find((m) => m[0] === metric.value)?.[1].toLowerCase() || 'valid');
const ranked = computed(() => [...(data.value?.lcs || [])].sort((a, b) => val(b) - val(a) || b.valid - a.valid || b.total - a.total || a.short.localeCompare(b.short)));
const max = computed(() => Math.max(1, ...(data.value?.lcs || []).map((x) => (metric.value === 'valid' ? x.total : x.valid))));
const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
</script>
<template>
  <Teleport to="body">
    <div v-show="!hidden" class="overlay cmp-overlay" @click.self="$emit('close')" @keydown="onKey">
      <div class="card cmp-dialog cmp-purple" :class="{ 'ui-top': (data?.lcs || []).slice(0, 3).some((x) => x.us) }" role="dialog" aria-modal="true" id="compareDialog">
        <button type="button" class="cmp-x" aria-label="Close" title="Close" @click="$emit('close')">×</button>
        <h2>{{ label }}: all LCs</h2>
        <div class="tr-month"><MonthNav v-model="ym" id="compareMonth" />
          </div>
        <div v-if="metrics.length > 1" class="seg cmp-metric" id="cmpMetric" role="tablist"><button v-for="[k, l] in metrics" :key="k" type="button" :class="{ on: metric === k }" :data-m="k" @click="metric = k">{{ l }}</button></div>
        <div v-if="busy" class="cmp-progress">
          <div class="ld-card cmp-loading" id="cmpLoading" :data-progress="names.length ? pct : null">{{ step }}</div>
          <div v-if="names.length" class="cmp-steps" id="cmpSteps"><span v-for="n in names" :key="n" class="cmp-step" :class="{ now: checking.includes(n), ok: doneNames.includes(n) }">{{ short(n) }}</span></div>
          <small v-if="names.length" class="hint">{{ done }} of {{ names.length }} LCs checked</small></div>
        <div v-if="err" class="msg err">{{ err }}</div>
        <template v-else-if="data?.lcs?.length">
          <Podium class="cmp-pod" :items="ranked.slice(0, 3).map((x) => ({ name: x.short, us: x.us, lines: metric === 'valid' ? [{ t: `${x.valid} valid`, cls: 'ok-t' }, { t: `${x.total} sent`, cls: '' }] : [{ t: `${val(x)} ${mLabel}`, cls: 'ok-t' }, { t: `of ${x.valid} valid`, cls: '' }] }))" />
          <div class="cmp-list">
            <div v-for="(x, i) in ranked" :key="x.lc" v-show="i >= 3" class="cmp-row" :class="{ us: x.us }" :data-lc="x.short">
              <span class="cmp-rank"><b>{{ i + 1 }}</b></span>
              <span class="cmp-name" :title="x.lc">{{ x.short }}</span>
              <span class="cmp-bar"><span class="cmp-all" :style="{ width: `${((metric === 'valid' ? x.total : x.valid) / max) * 100}%` }" /><span class="cmp-valid" :style="{ width: `${(val(x) / max) * 100}%` }" /></span>
              <span class="cmp-n"><b>{{ val(x) }}</b><span class="hint">/{{ metric === 'valid' ? x.total : x.valid }}</span></span>
            </div>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>
