<script setup>
import { TYPE_ICONS, UI_ICONS } from '../supportIcons.js';
const props = defineProps({ name: String, size: { type: [Number, String], default: 18 } });
</script>
<template>
  <svg class="sico" viewBox="0 0 24 24" :width="size" :height="size" aria-hidden="true"><path :d="TYPE_ICONS[props.name] || UI_ICONS[props.name] || ''" /></svg>
</template>
