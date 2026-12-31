<script setup>
// The month, top to bottom: valid count against the target (with what's left), the top-3 podium, a certificate for
// first place, and a closing line. Collabs ranks partners and gets a nudge instead of a certificate.
import { computed, ref } from 'vue';
import StatusBadge from './StatusBadge.vue';
import Podium from './Podium.vue';
import NationalBoard from './NationalBoard.vue';
import { config } from '../store.js';
const initials = (n) => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
import { affirmation, encourageCollabs, monthLabel } from '@shared/trackers.js';

const props = defineProps({ board: Object, target: Number, ym: String, label: String, unit: String, award: String,
  compare: { type: Boolean, default: true }, validWord: { type: String, default: 'valid' }, cert: { type: Boolean, default: true }, encourage: Boolean });
defineEmits(['compare']);
// LC (our members) or National (every LC); developers set which one opens first, anyone can switch
const view = ref(config.leaderboardView === 'national' ? 'national' : 'lc');
const top = computed(() => props.board?.top || []);
const order = computed(() => [top.value[1], top.value[0], top.value[2]]); // 2 · 1 · 3
const valid = computed(() => props.board?.valid || 0);
const pct = computed(() => (props.target ? Math.min(100, (valid.value / props.target) * 100) : 0));
const left = computed(() => (props.target ? Math.max(0, props.target - valid.value) : 0));
const ticks = computed(() => (props.target && props.target <= 40 ? Array.from({ length: props.target - 1 }, (_, i) => ((i + 1) / props.target) * 100) : []));
const w = (n) => (n === 1 && props.validWord.endsWith('s') ? props.validWord.slice(0, -1) : props.validWord);
// a tie: first place goes to whoever got there first
const tieNote = computed(() => {
  const t = top.value; if (!t[0]) return '';
  // the words change from day to day (same all day, different per leaderboard) so it doesn't read the same every visit
  const day = Math.floor(Date.now() / 86400000) + [...props.unit].reduce((a, c) => a + c.charCodeAt(0), 0);
  const pick = (xs) => xs[day % xs.length];
  if (t[1] && t[1].n === t[0].n) {
    const a = t[0].name, b = t.filter((x) => x.n === t[0].n).slice(1).map((x) => x.name).join(' and ');
    return pick([`Tie! First place goes to ${a}, who got there first. ${b}: steal it back before this month’s submissions close!`,
      `${a} and ${b} are level, and ${a} got there first. One more and the top spot changes hands!`,
      `Neck and neck! ${a} leads for getting there first. ${b}, one more takes it.`,
      `It’s a tie at the top: ${a} got there first. ${b}, your move!`]);
  }
  if (t.some((x) => x.tie)) return pick(['Tie! Places with the same count go to whoever got there first. Steal yours back before this month’s submissions close!',
    'Some places are tied: whoever got there first stays ahead. One more submission can change that.',
    'Level scores on the board! First to get there keeps the place, for now.']);
  return '';
});
// the certificate as a PNG (drawn from the card on the page, fonts included)
const saving = ref(false);
async function downloadCert(e) {
  const card = e.currentTarget.closest('.cert'); saving.value = true;
  try {
    const { toPng } = await import('html-to-image');
    const url = await toPng(card, { pixelRatio: 3, cacheBust: true, filter: (n) => !(n.classList && n.classList.contains('cert-dl')) });
    Object.assign(document.createElement('a'), { href: url, download: `Certificate ${props.label} ${monthLabel(props.ym)} - ${top.value[0].name}.png` }).click();
  } catch { /* leave it */ } finally { saving.value = false; }
}
const closing = computed(() => (props.encourage ? encourageCollabs(props.board, props.target) : affirmation(props.board, props.target, props.label.toLowerCase())));
</script>

<template>
  <div class="card lb-card" :id="`lb_${unit}`">
    <div class="lb-head"><h2>{{ label }}</h2>
      <div v-if="compare" class="seg lb-view" :id="`lbView_${unit}`" role="tablist" aria-label="Leaderboard"><button type="button" :class="{ on: view === 'lc' }" data-v="lc" @click="view = 'lc'">LC</button><button type="button" :class="{ on: view === 'national' }" data-v="national" @click="view = 'national'">National</button></div>
      <button v-if="compare && view === 'lc'" type="button" class="btn ghost small" :id="`compare_${unit}`" @click="$emit('compare')">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7" /></svg>
        Compare with other LCs</button></div>

    <div class="lb-goal">
      <div class="lb-score"><span class="lb-big">{{ valid }}</span><span class="lb-target">/{{ target || '–' }}</span>
        <span class="lb-left" v-if="target">{{ left ? `${left} more to reach the target` : 'Target reached 🎉' }}</span></div>
      <div class="lb-track" :class="{ done: target && !left }">
        <span class="lb-fill" :style="{ width: `${pct}%` }" />
        <i v-for="(t, i) in ticks" :key="i" class="lb-tick" :style="{ left: `${t}%` }" />
        <span class="lb-flag" title="Target">🏁</span>
      </div>
      <div class="lb-counts">
        <StatusBadge tone="ok" class="cnt valid"><b>{{ valid }}</b> {{ w(valid) }}</StatusBadge>
        <StatusBadge v-if="board?.invalid" tone="bad" class="cnt invalid"><b>{{ board.invalid }}</b> invalid</StatusBadge>
        <StatusBadge v-if="board?.waiting" tone="info" class="cnt waiting"><b>{{ board.waiting }}</b> waiting</StatusBadge>
      </div>
      <!-- what the counted entries were: exchange-based or not (and speaking or not, for ExRep) -->
      <div v-if="board?.splitLabels?.length" class="lb-split" id="lbSplit" :data-unit="unit">
        <span v-for="(pair, i) in board.splitLabels" :key="pair[0]" class="lb-splitc" :class="[pair[0], { gapl: i === 2 }]" :data-k="pair[0]"><b>{{ board.split?.[pair[0]] || 0 }}</b> {{ pair[1].toLowerCase() }}</span>
        <span class="hint">{{ unit === 'collab' ? '' : 'of the valid ones' }}</span>
      </div>
    </div>

    <NationalBoard v-if="view === 'national'" :kind="unit" :ym="ym" :word="validWord" />
    <template v-else>
    <div class="lb-podium"><Podium :items="top.slice(0, 3).map((p) => ({ name: p.name, lines: [{ t: `${p.n} ${w(p.n)}`, cls: 'ok-t' }, ...(p.invalid ? [{ t: `${p.invalid} invalid`, cls: 'lb-inv' }] : [])] }))" /></div>

    <div v-if="cert && top[0]" class="cert" :id="`cert_${unit}`" aria-label="Certificate">
      <svg class="cert-seal" viewBox="0 0 40 48" aria-hidden="true"><path d="M12 30 L8 46 L15 42 L20 47 L22 31Z" fill="#c62828" /><path d="M28 30 L32 46 L25 42 L20 47 L18 31Z" fill="#e53935" />
        <circle cx="20" cy="18" r="15" :fill="`url(#gold_${unit})`" stroke="#b8860b" stroke-width="1.5" /><circle cx="20" cy="18" r="10.5" fill="none" stroke="#fff6cf" stroke-width="1.2" stroke-dasharray="2 2" />
        <path d="M20 11.5l2 4.1 4.5.6-3.3 3.1.8 4.4-4-2.1-4 2.1.8-4.4-3.3-3.1 4.5-.6z" fill="#fff8dc" />
        <defs><linearGradient :id="`gold_${unit}`" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe17a" /><stop offset=".55" stop-color="#f2b705" /><stop offset="1" stop-color="#c98a00" /></linearGradient></defs></svg>
      <div class="cert-text"><b>{{ top[0].name }}</b><span>{{ award }}</span><small>{{ monthLabel(ym) }}</small></div>
      <button type="button" class="cert-dl" :id="`certDl_${unit}`" title="Download this certificate (PNG)" aria-label="Download this certificate" :disabled="saving" @click="downloadCert"><svg v-if="!saving" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg><template v-else>…</template></button>
    </div>
    <p v-if="tieNote" class="lb-tie" :id="`lbTie_${unit}`">{{ tieNote }}</p>
    <p class="lb-thanks" :class="{ nudge: encourage }" :id="`lbThanks_${unit}`">{{ closing }}</p>
    </template>
  </div>
</template>
