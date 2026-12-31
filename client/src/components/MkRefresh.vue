<script setup>
// The Makara refresh button (round logo): it animates while `run` is working and shows a tick when it's done.
// `busy` can be passed instead when the page already tracks loading.
import { computed, ref } from 'vue';
const props = defineProps({ run: Function, busy: { type: Boolean, default: undefined }, title: { type: String, default: 'Refresh' }, size: { type: String, default: 'small' } });
const own = ref(false);
const loading = computed(() => (props.busy === undefined ? own.value : props.busy));
async function go() {
  if (loading.value || !props.run) return;
  own.value = true;
  try { await props.run(); } finally { own.value = false; }
}
</script>
<template>
  <makara-refresh icon class="mk-icon" :class="`mk-${size}`" :title="loading ? 'Loading…' : title" busy-label="Loading" :loading="loading" @click="go">{{ title }}</makara-refresh>
</template>
