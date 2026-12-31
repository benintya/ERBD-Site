<script setup>
// The overall score in a heading: "Avg. NPS 9.3". For partners, hovering shows "ER 9.2 | BD 9.4" in a small bubble
// that floats over the page (it never changes the heading's width, so nothing around it moves).
import { computed } from 'vue';
const props = defineProps({ avg: { type: Number, default: null }, er: { type: Number, default: null }, bd: { type: Number, default: null }, split: Boolean, emptyTitle: { type: String, default: 'No survey answers yet' } });
const fmt = (n) => (n == null ? '–' : String(Math.round(n * 100) / 100));
const label = computed(() => (props.avg == null ? props.emptyTitle : `Average NPS ${fmt(props.avg)}${props.split ? ` · ER ${fmt(props.er)} · BD ${fmt(props.bd)}` : ''}`));
</script>

<template>
  <span class="onps" :class="{ none: avg == null }" :title="label" :aria-label="label" tabindex="0">
    <span class="onps-seg onps-avg"><span class="onps-l">Avg. NPS</span><b>{{ fmt(avg) }}</b></span>
    <span v-if="split" class="onps-tip" role="tooltip"><span class="onps-er"><span class="onps-l">ER</span> <b>{{ fmt(er) }}</b></span><span class="onps-sep">|</span><span class="onps-bd"><span class="onps-l">BD</span> <b>{{ fmt(bd) }}</b></span></span>
  </span>
</template>
