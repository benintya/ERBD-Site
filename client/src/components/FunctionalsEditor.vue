<script setup>
// Developers: the functional list people pick from. Edits wait in the floating panel.
import { ref, watch } from 'vue';
import { config } from '../store.js';
import { stage as queue, unstage, pendingOf, cancelTick } from '../devChanges.js';
import { DEFAULT_FUNCTIONALS } from '@shared/logic.js';
import { vAutogrow } from './listUtils.js';

const applied = () => config.functionals || DEFAULT_FUNCTIONALS;
const lines = (t) => [...new Set(t.split('\n').map((x) => x.trim()).filter(Boolean))];
const text = ref(applied().join('\n'));
watch(() => config.functionals, () => { if (!pendingOf('functionals')) text.value = applied().join('\n'); });
watch(cancelTick, () => { text.value = applied().join('\n'); });
watch(text, (t) => {
  const next = lines(t); const before = applied();
  const n = next.filter((x) => !before.includes(x)).length + before.filter((x) => !next.includes(x)).length
    + (n0(next, before) ? 1 : 0);
  if (next.length && n) queue({ key: 'functionals', kind: 'functionals', label: 'Functional list', count: n, payload: { functionals: next } });
  else unstage('functionals');
});
// order changed but same items: count it as one change
function n0(a, b) { return a.length === b.length && a.every((x) => b.includes(x)) && a.some((x, i) => x !== b[i]); }
</script>

<template>
  <div class="card" id="functionalsEditor">
    <h2>Functionals</h2>
    <p class="sub">The list people choose from in “For FGL’s letter number request”. One per line, in the order shown.</p>
    <textarea v-model="text" v-autogrow rows="8" id="functionalsText" class="mono-list"></textarea>
    <p v-if="!lines(text).length" class="hint err-hint">Keep at least one functional.</p>
  </div>
</template>
