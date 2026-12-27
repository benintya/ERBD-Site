<script setup>
// ‹ Month Year › : step through months (not past this month).
import { computed } from 'vue';
import { monthLabel } from '@shared/trackers.js';
const ym = defineModel({ type: String });
const props = defineProps({ id: String });
const thisYm = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const shift = (v, n) => { const [y, m] = v.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const atEnd = computed(() => ym.value >= thisYm());
</script>
<template>
  <span class="month-nav" :id="props.id">
    <button type="button" class="btn ghost small mn-prev" aria-label="Previous month" @click="ym = shift(ym, -1)">‹</button>
    <b class="mn-label">{{ monthLabel(ym) }}</b>
    <button type="button" class="btn ghost small mn-next" aria-label="Next month" :disabled="atEnd" @click="ym = shift(ym, 1)">›</button>
  </span>
</template>
