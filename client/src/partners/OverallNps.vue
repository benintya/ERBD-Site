<script setup>
// The overall score in a heading: "Avg. NPS 10 | 9.33 | 9.23" — average, then ER (green) and BD (purple) for partners.
import { computed } from 'vue';
const props = defineProps({ avg: { type: Number, default: null }, er: { type: Number, default: null }, bd: { type: Number, default: null }, split: Boolean, emptyTitle: { type: String, default: 'No survey answers yet' } });
const fmt = (n) => (n == null ? '–' : String(Math.round(n * 100) / 100));
const label = computed(() => (props.avg == null ? props.emptyTitle : `Average NPS ${fmt(props.avg)}${props.split ? ` · ER ${fmt(props.er)} · BD ${fmt(props.bd)}` : ''}`));
</script>

<template>
  <span class="onps" :class="{ none: avg == null }" :title="label" :aria-label="label" tabindex="0">
    <span class="onps-seg onps-avg"><span class="onps-l">Avg. NPS</span><b>{{ fmt(avg) }}</b></span>
    <template v-if="split">
      <span class="onps-seg onps-er" title="ER partners’ average"><span class="onps-l">ER</span><b>{{ fmt(er) }}</b></span>
      <span class="onps-seg onps-bd" title="BD partners’ average"><span class="onps-l">BD</span><b>{{ fmt(bd) }}</b></span>
    </template>
  </span>
</template>
