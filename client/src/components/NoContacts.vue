<script setup>
// What Non-ERBD members see where contact details would be: a blurred box saying they don't have access.
defineProps({ small: Boolean });
</script>
<template>
  <div class="no-contacts" :class="{ small }" role="note"><span><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>You don’t have access to contact details</span></div>
</template>
