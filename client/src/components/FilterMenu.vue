<script setup>
// One icon button ("Filter and sort") that opens a small panel with the list's sort order and filters.
// The panel closes when you click anywhere else. `count` = how many filters are on (shown on the button).
import { onBeforeUnmount, onMounted, ref } from 'vue';

defineProps({ id: { type: String, default: 'filterBtn' }, panelId: { type: String, default: 'filterPanel' }, count: { type: Number, default: 0 } });
const open = ref(false);
const box = ref(null);
const outside = (e) => { if (open.value && box.value && !box.value.contains(e.target)) open.value = false; };
const esc = (e) => { if (e.key === 'Escape') open.value = false; };
onMounted(() => { document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); });
</script>

<template>
  <div ref="box" class="filter-menu">
    <button type="button" class="btn ghost filter-btn" :class="{ on: open }" :id="id" title="Filter and sort" aria-label="Filter and sort" :aria-expanded="open" @click="open = !open">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
      <span v-if="count" class="count">{{ count }}</span>
    </button>
    <div v-if="open" class="filter-panel" :id="panelId" role="dialog" aria-label="Filter and sort"><slot /></div>
  </div>
</template>
