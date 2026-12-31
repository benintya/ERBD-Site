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
    <makara-refresh icon class="mk-icon tr-refresh" :loading="busy" busy-label="Loading" :title="busy ? 'Loading…' : 'Refresh'" @click="$emit('refresh')">Refresh</makara-refresh>
    <MonthNav v-model="ym" />
  </div>
</template>
