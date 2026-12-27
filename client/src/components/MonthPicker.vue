<script setup>
// Open the tracker | refresh (an icon; fills while loading) | ‹ month › on the far right, so nothing moves while loading.
import MonthNav from './MonthNav.vue';
const ym = defineModel({ type: String });
defineProps({ months: Array, busy: Boolean, sheetUrl: String });
defineEmits(['refresh']);
</script>
<template>
  <div class="tr-month">
    <a v-if="sheetUrl" :href="sheetUrl" target="_blank" rel="noopener" class="btn ghost small">Open the tracker ↗</a>
    <button type="button" class="btn ghost small icon-btn tr-refresh" :class="{ spinning: busy }" :disabled="busy" :title="busy ? 'Loading…' : 'Refresh'" :aria-label="busy ? 'Loading' : 'Refresh'" @click="$emit('refresh')">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg></button>
    <MonthNav v-model="ym" />
  </div>
</template>
