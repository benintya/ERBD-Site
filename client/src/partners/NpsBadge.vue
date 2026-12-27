<script setup>
// A survey score (1–10 "would you recommend"), with the two reasons when you point at it. The reasons float above
// everything (fixed), so a card's edge never cuts them off.
import { computed, ref } from 'vue';
import { scoreTone, fmtScore } from './postexp.js';
const props = defineProps({ data: [Object, Number], label: { type: String, default: 'NPS' }, speaker: Boolean, big: Boolean, overall: Boolean, n: Number, emptyTitle: { type: String, default: 'No survey answer yet' } });
const latest = computed(() => props.data?.items?.[0] || null);
const score = computed(() => (props.overall ? props.data : props.data?.score ?? null));
const el = ref(null); const pos = ref(null);
function show() {
  if (props.overall || !latest.value || !el.value) return;
  const r = el.value.getBoundingClientRect(); const w = 340;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
  const below = window.innerHeight - r.bottom > 330;
  pos.value = below ? { left: `${left}px`, top: `${r.bottom + 8}px` } : { left: `${left}px`, bottom: `${window.innerHeight - r.top + 8}px` };
}
const hide = () => { pos.value = null; };
const verdict = computed(() => { const v = Number(score.value); return v >= 9 ? 'Promoter: would happily recommend us' : v >= 7 ? 'Passive: satisfied, not yet a fan' : 'Detractor: something didn’t go well'; });
</script>
<template>
  <span v-if="score == null" class="nps none" :class="{ big, overall }" tabindex="0" :title="emptyTitle" :aria-label="`${label}: ${emptyTitle}`"><span class="nps-l">{{ label }}</span><b>–</b></span>
  <span v-else ref="el" class="nps" :class="[scoreTone(score), { big, overall }]" tabindex="0" :aria-label="`${label} ${fmtScore(score)} out of 10`"
    @mouseenter="show" @mouseleave="hide" @focus="show" @blur="hide">
    <span class="nps-l">{{ label }}</span><b>{{ fmtScore(score) }}</b>
    <span v-if="overall" class="nps-n">{{ n }} answer{{ n === 1 ? '' : 's' }}</span>
    <Teleport to="body">
      <span v-if="pos && latest" class="nps-pop nps-card" role="tooltip" :style="pos" :class="scoreTone(score)">
        <span class="npc-head">
          <span class="npc-ring" :style="{ '--p': Math.max(0, Math.min(10, score)) * 10 }"><b>{{ fmtScore(score) }}</b><small>/10</small></span>
          <span class="npc-title"><span class="npc-kind">{{ speaker ? 'Speaker survey' : latest.survey === 'bd' ? 'BD post-partnership survey' : latest.survey === 'er' ? 'ER post-partnership survey' : 'Post-partnership survey' }}</span>
            <b>{{ verdict }}</b>
            <span class="npc-who">{{ latest.name || 'Someone' }}<template v-if="latest.role"> · {{ latest.role }}</template></span></span>
        </span>
        <span class="npc-stats">
          <span><small>Would recommend</small><b>{{ latest.rec ?? '–' }}/10</b></span>
          <span v-if="latest.sat != null"><small>Satisfaction</small><b>{{ latest.sat }}/10</b></span>
          <span v-if="data.n > 1"><small>Answers</small><b>{{ data.n }}</b></span>
          <span v-if="latest.at"><small>Answered</small><b>{{ latest.at.split(' ')[0] }}</b></span>
        </span>
        <span class="npc-q">Why that score</span>
        <span class="npc-a">“{{ latest.why || '—' }}”</span>
        <span class="npc-q">{{ speaker ? 'Their feedback for us' : 'On the agreements we delivered' }}</span>
        <span class="npc-a">“{{ latest.more || '—' }}”</span>
        <span v-if="data.n > 1" class="npc-more">The score is the average of {{ data.n }} answers; the words are from the latest one.</span>
      </span>
    </Teleport>
  </span>
</template>
