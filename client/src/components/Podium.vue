<script setup>
// A top-3 podium (2 · 1 · 3): a name tile on each step, the name and a line under it, and a purple step with its
// number, stars and (for first) the Makara ring.
import { computed } from 'vue';
const props = defineProps({ items: Array }); // [{ name, lines: [{ t, cls }], us }], best first
const order = computed(() => [[props.items?.[1], 2], [props.items?.[0], 1], [props.items?.[2], 3]]);
</script>
<template>
  <div class="pod" aria-label="Top 3">
    <div v-for="[p, n] in order" :key="n" class="pod-col" :class="[`s${n}`, { us: p?.us, empty: !p }]">
      <b class="pod-name lb-name" :title="p?.name">{{ p?.name || '—' }}</b>
      <span v-if="p" class="pod-sub lb-n"><span v-for="(l, i) in p.lines" :key="i" :class="l.cls">{{ l.t }}</span></span>
      <div class="pod-step">
        <span class="pod-stars" aria-hidden="true">★ ★ ★</span>
        <b class="pod-n">{{ n }}</b>
        <span v-if="n === 1" class="pod-mark" aria-hidden="true" />
      </div>
    </div>
  </div>
</template>
