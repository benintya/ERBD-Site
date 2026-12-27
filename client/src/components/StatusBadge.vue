<script setup>
// A status pill: green "done" (seal with a check), blue "pending" (refresh), red "failed" (×), orange "alert" (!).
defineProps({ tone: { type: String, default: 'info' }, label: String });
</script>
<template>
  <span class="sbadge st-badge" :class="`t-${tone}`">
    <svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true">
      <template v-if="tone === 'ok'"><polygon class="sb-shape" points="23.00,12.00 20.98,14.41 21.53,17.50 18.58,18.58 17.50,21.53 14.41,20.98 12.00,23.00 9.59,20.98 6.50,21.53 5.42,18.58 2.47,17.50 3.02,14.41 1.00,12.00 3.02,9.59 2.47,6.50 5.42,5.42 6.50,2.47 9.59,3.02 12.00,1.00 14.41,3.02 17.50,2.47 18.58,5.42 21.53,6.50 20.98,9.59" /><path class="sb-glyph" d="M8 12.3l2.7 2.7L16.2 9.4" /></template>
      <template v-else-if="tone === 'bad'"><circle class="sb-shape" cx="12" cy="12" r="10.5" /><path class="sb-glyph" d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" /></template>
      <template v-else-if="tone === 'warn'"><path class="sb-shape" d="M12 2.2 22.6 20.6a1.2 1.2 0 0 1-1 1.8H2.4a1.2 1.2 0 0 1-1-1.8z" /><path class="sb-glyph" d="M12 9v5.2M12 17.6v.2" /></template>
      <template v-else><circle class="sb-shape" cx="12" cy="12" r="10.5" /><path class="sb-glyph" d="M16.2 9.6A4.8 4.8 0 1 0 16.8 13M16.4 6.6v3.2h-3.2" /></template>
    </svg>
    <span class="sb-t"><slot>{{ label }}</slot></span>
  </span>
</template>
